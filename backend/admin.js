import express from "express";
import crypto from "node:crypto";
import { pool } from "./db.js";
import { sendMail } from "./mailer.js";

const FRONT = process.env.FRONTEND_ORIGIN || "http://localhost:5173";
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

// Record of every admin action (who did what to whom)
await pool.query(`
  CREATE TABLE IF NOT EXISTS admin_log (
    id SERIAL PRIMARY KEY,
    admin_id INT,
    action TEXT NOT NULL,
    target_user_id INT,
    created_at TIMESTAMPTZ DEFAULT NOW()
  )
`);

export const admin = express.Router();

const log = (req, action, targetId) =>
  pool.query("INSERT INTO admin_log (admin_id, action, target_user_id) VALUES ($1,$2,$3)", [req.user.id, action, targetId]);

admin.param("id", (req, res, next, id) => {
  if (!/^\d+$/.test(id)) return res.status(404).json({ error: "User not found." });
  next();
});

// List users (locked accounts first)
admin.get("/users", async (req, res) => {
  const { rows } = await pool.query(`
    SELECT id, name, email, role, email_verified, failed_attempts, locked_until,
           (locked_until IS NOT NULL AND locked_until > NOW()) AS locked, created_at
    FROM users ORDER BY locked DESC, created_at DESC`);
  res.json(rows);
});

// Unlock an account
admin.post("/users/:id/unlock", async (req, res) => {
  const r = await pool.query("UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = $1", [req.params.id]);
  if (!r.rowCount) return res.status(404).json({ error: "User not found." });
  await log(req, "unlock", req.params.id);
  res.json({ message: "Account unlocked." });
});

// Email the user a one-time reset link (the admin never sees it)
admin.post("/users/:id/send-reset", async (req, res) => {
  const { rows } = await pool.query("SELECT id, name, email FROM users WHERE id = $1", [req.params.id]);
  const u = rows[0];
  if (!u) return res.status(404).json({ error: "User not found." });
  const token = crypto.randomBytes(32).toString("base64url");
  await pool.query("DELETE FROM auth_tokens WHERE user_id = $1 AND purpose = 'reset'", [u.id]);
  await pool.query(
    "INSERT INTO auth_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1,$2,'reset', NOW() + INTERVAL '30 minutes')",
    [sha(token), u.id]
  );
  await sendMail(u.email, "Reset your password",
    `Hi ${u.name},\n\nAn administrator started a password reset for your account:\n${FRONT}/reset-password?token=${token}\n\nThis link works once and expires in 30 minutes.`);
  await log(req, "send-reset", u.id);
  res.json({ message: `Reset link sent to ${u.email}.` });
});

// Mark an email as verified (when a verification email never arrived)
admin.post("/users/:id/verify-email", async (req, res) => {
  const r = await pool.query("UPDATE users SET email_verified = TRUE WHERE id = $1", [req.params.id]);
  if (!r.rowCount) return res.status(404).json({ error: "User not found." });
  await log(req, "verify-email", req.params.id);
  res.json({ message: "Email marked as verified." });
});

// Sign the user out on every device
admin.post("/users/:id/sign-out", async (req, res) => {
  await pool.query("DELETE FROM sessions WHERE user_id = $1", [req.params.id]);
  await log(req, "sign-out-everywhere", req.params.id);
  res.json({ message: "User signed out on all devices." });
});

// Change a role (you cannot change your own, so you can't lock out every admin)
admin.post("/users/:id/role", async (req, res) => {
  const role = req.body.role;
  if (!["Student", "Teacher", "Admin"].includes(role)) return res.status(400).json({ error: "Invalid role." });
  if (Number(req.params.id) === req.user.id) return res.status(400).json({ error: "You cannot change your own role." });
  const r = await pool.query("UPDATE users SET role = $2 WHERE id = $1", [req.params.id, role]);
  if (!r.rowCount) return res.status(404).json({ error: "User not found." });
  await log(req, `role:${role}`, req.params.id);
  res.json({ message: `Role changed to ${role}.` });
});