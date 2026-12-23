import express from "express";
import crypto from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { pool } from "./db.js";
import { sendMail } from "./mailer.js";

// ---------- Settings (change these numbers to fit your school) ----------
const FRONT = process.env.FRONTEND_ORIGIN || "http://localhost:5173";
const PROD = process.env.NODE_ENV === "production";
const IDLE_MINUTES = 30;      // sign out after 30 min of no activity
const ABSOLUTE_HOURS = 8;     // sign out after 8 hours no matter what
const MAX_FAILS = 5;          // wrong passwords before the account locks
const LOCK_MINUTES = 15;      // how long the lock lasts

// Argon2id with OWASP's minimum recommended settings (19 MiB memory, 2 passes)
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
const DUMMY_HASH = await hash("not-a-real-password-for-timing", ARGON);

// Session cookie: JavaScript can't read it (HttpOnly), only sent over HTTPS in
// production (Secure), and not sent from other websites' requests (SameSite)
const COOKIE = { httpOnly: true, secure: PROD, sameSite: process.env.COOKIE_SAMESITE || "lax", path: "/" };

// ---------- Helpers ----------
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const randomToken = () => crypto.randomBytes(32).toString("base64url");

export function passwordProblem(p = "", email = "") {
  if (p.length < 12) return "Password must be at least 12 characters.";
  if (p.length > 128) return "Password must be at most 128 characters.";
  if (!/[a-z]/.test(p)) return "Password needs a lowercase letter.";
  if (!/[A-Z]/.test(p)) return "Password needs an uppercase letter.";
  if (!/\d/.test(p)) return "Password needs a number.";
  if (!/[^A-Za-z0-9]/.test(p)) return "Password needs a special character.";
  const local = email.split("@")[0].toLowerCase();
  if (local.length >= 4 && p.toLowerCase().includes(local)) return "Password must not contain your email name.";
  return null;
}

async function makeToken(userId, purpose, minutes) {
  const token = randomToken();
  await pool.query("DELETE FROM auth_tokens WHERE user_id=$1 AND purpose=$2", [userId, purpose]);
  await pool.query(
    "INSERT INTO auth_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1,$2,$3, NOW() + ($4 || ' minutes')::interval)",
    [sha(token), userId, purpose, String(minutes)]
  );
  return token; // only the hash is stored, the token goes to the user's email
}

async function startSession(req, res, userId) {
  if (req.cookies.sid) await pool.query("DELETE FROM sessions WHERE id=$1", [sha(req.cookies.sid)]);
  const token = randomToken();
  await pool.query(
    "INSERT INTO sessions (id, user_id, expires_at, ip, user_agent) VALUES ($1,$2, NOW() + ($3 || ' hours')::interval, $4, $5)",
    [sha(token), userId, String(ABSOLUTE_HOURS), req.ip, (req.get("user-agent") || "").slice(0, 300)]
  );
  res.cookie("sid", token, { ...COOKIE, maxAge: ABSOLUTE_HOURS * 3600 * 1000 });
}

// ---------- Rate limiting ----------
const limiter = (limit, minutes, error, byEmail = false) =>
  rateLimit({
    windowMs: minutes * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error },
    keyGenerator: (req) => ipKeyGenerator(req.ip) + (byEmail ? "|" + String(req.body?.email || "").toLowerCase() : ""),
  });
const loginLimiter = limiter(10, 15, "Too many sign-in attempts. Try again in 15 minutes.", true);
const mailLimiter = limiter(5, 60, "Too many requests. Please try again later.");

// ---------- Middleware used by other routes ----------
export async function requireAuth(req, res, next) {
  const token = req.cookies.sid;
  if (!token) return res.status(401).json({ error: "Not signed in." });

  const { rows } = await pool.query(
    `SELECT s.id, s.last_seen_at, s.expires_at, u.id AS uid, u.name, u.email, u.role
     FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1`,
    [sha(token)]
  );
  const s = rows[0];
  const now = Date.now();
  if (!s || new Date(s.expires_at) < now || now - new Date(s.last_seen_at) > IDLE_MINUTES * 60 * 1000) {
    if (s) await pool.query("DELETE FROM sessions WHERE id=$1", [s.id]);
    res.clearCookie("sid", COOKIE);
    return res.status(401).json({ error: "Your session expired. Please sign in again." });
  }
  await pool.query("UPDATE sessions SET last_seen_at = NOW() WHERE id=$1", [s.id]);
  req.user = { id: s.uid, name: s.name, email: s.email, role: s.role };
  next();
}

export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json({ error: "You do not have permission to do this." });

export const purgeExpired = () =>
  Promise.all([
    pool.query("DELETE FROM sessions WHERE expires_at < NOW() OR last_seen_at < NOW() - ($1 || ' minutes')::interval", [String(IDLE_MINUTES)]),
    pool.query("DELETE FROM auth_tokens WHERE expires_at < NOW() OR used_at IS NOT NULL"),
  ]).catch(() => {});

// ---------- Routes ----------
export const auth = express.Router();

// REGISTER  -> creates an unverified account and emails a verification link
auth.post("/register", mailLimiter, async (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  if (!name) return res.status(400).json({ error: "Name is required." });
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "Enter a valid email." });
  const problem = passwordProblem(password, email);
  if (problem) return res.status(400).json({ error: problem });

  // Same answer whether or not the email exists, so nobody can probe for accounts
  const reply = { message: "Check your inbox for a verification link. It expires in 24 hours." };
  const exists = await pool.query("SELECT 1 FROM users WHERE email=$1", [email]);
  if (exists.rowCount) return res.json(reply);

  const passwordHash = await hash(password, ARGON);
  const { rows } = await pool.query(
    "INSERT INTO users (name, email, password_hash) VALUES ($1,$2,$3) RETURNING id",
    [name, email, passwordHash]
  );
  const token = await makeToken(rows[0].id, "verify", 24 * 60);
  await sendMail(email, "Verify your email address",
    `Hi ${name},\n\nConfirm your email to activate your account:\n${FRONT}/verify-email?token=${token}\n\nThis link expires in 24 hours. If you didn't create an account, ignore this email.`);
  res.json(reply);
});

// VERIFY EMAIL (called by the page the email link opens)
auth.post("/verify-email", async (req, res) => {
  const { rows } = await pool.query(
    "UPDATE auth_tokens SET used_at = NOW() WHERE token_hash=$1 AND purpose='verify' AND used_at IS NULL AND expires_at > NOW() RETURNING user_id",
    [sha(String(req.body.token || ""))]
  );
  if (!rows[0]) return res.status(400).json({ error: "This verification link is invalid or has expired." });
  await pool.query("UPDATE users SET email_verified = TRUE WHERE id=$1", [rows[0].user_id]);
  res.json({ message: "Email verified." });
});

auth.post("/resend-verification", mailLimiter, async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const { rows } = await pool.query("SELECT id, name FROM users WHERE email=$1 AND email_verified = FALSE", [email]);
  if (rows[0]) {
    const token = await makeToken(rows[0].id, "verify", 24 * 60);
    await sendMail(email, "Verify your email address", `Hi ${rows[0].name},\n\nConfirm your email:\n${FRONT}/verify-email?token=${token}\n\nThis link expires in 24 hours.`);
  }
  res.json({ message: "If that account needs verification, a new link was sent." });
});

// LOGIN
auth.post("/login", loginLimiter, async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const { rows } = await pool.query("SELECT * FROM users WHERE email=$1", [email]);
  const u = rows[0];

  if (u?.locked_until && new Date(u.locked_until) > new Date()) {
    return res.status(423).json({ error: "This account is temporarily locked after too many failed attempts. Try again later or reset your password." });
  }

  // Always do the slow hash check (even for unknown emails) so response time doesn't reveal which emails exist
  const valid = await verify(u?.password_hash || DUMMY_HASH, password).catch(() => false);
  if (!u || !valid) {
    if (u) {
      const fails = u.failed_attempts + 1;
      if (fails >= MAX_FAILS) {
        await pool.query("UPDATE users SET failed_attempts=0, locked_until = NOW() + ($2 || ' minutes')::interval WHERE id=$1", [u.id, String(LOCK_MINUTES)]);
      } else {
        await pool.query("UPDATE users SET failed_attempts=$2 WHERE id=$1", [u.id, fails]);
      }
    }
    return res.status(401).json({ error: "Incorrect email or password." });
  }

  if (!u.email_verified) {
    return res.status(403).json({ error: "Please verify your email address first.", needsVerification: true });
  }

  await pool.query("UPDATE users SET failed_attempts=0, locked_until=NULL WHERE id=$1", [u.id]);

  // New-device detection: a long-lived random "device id" cookie
  let device = req.cookies.did;
  if (!device) {
    device = randomToken();
    res.cookie("did", device, { ...COOKIE, maxAge: 365 * 24 * 3600 * 1000 });
  }
  const ins = await pool.query("INSERT INTO known_devices (user_id, device_hash) VALUES ($1,$2) ON CONFLICT DO NOTHING", [u.id, sha(device)]);
  const isNewDevice = ins.rowCount === 1;

  await startSession(req, res, u.id);

  sendMail(u.email, isNewDevice ? "New sign-in from a new device" : "New sign-in to your account",
    `Hi ${u.name},\n\nWe noticed a sign-in to your Student Management System account${isNewDevice ? " from a new device" : ""}.\n\nTime: ${new Date().toUTCString()}\nIP address: ${req.ip}\nBrowser: ${(req.get("user-agent") || "unknown").slice(0, 120)}\n\nIf this was you, no action is needed.\nIf it wasn't, reset your password now: ${FRONT}/forgot-password`);

  res.json({ user: { name: u.name, email: u.email, role: u.role } });
});

// WHO AM I (the frontend calls this on page load)
auth.get("/me", requireAuth, (req, res) => res.json({ user: req.user }));

// LOGOUT -> deletes the session on the server and clears the cookie
auth.post("/logout", async (req, res) => {
  if (req.cookies.sid) await pool.query("DELETE FROM sessions WHERE id=$1", [sha(req.cookies.sid)]);
  res.clearCookie("sid", COOKIE);
  res.json({ message: "Signed out." });
});

// FORGOT PASSWORD -> emails a link that works once for 30 minutes
auth.post("/forgot-password", mailLimiter, async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const { rows } = await pool.query("SELECT id, name FROM users WHERE email=$1", [email]);
  if (rows[0]) {
    const token = await makeToken(rows[0].id, "reset", 30);
    await sendMail(email, "Reset your password",
      `Hi ${rows[0].name},\n\nWe received a request to reset your password:\n${FRONT}/reset-password?token=${token}\n\nThis link works once and expires in 30 minutes. If you didn't ask for it, ignore this email: your password stays the same.`);
  }
  res.json({ message: "If an account exists for that email, a reset link has been sent." });
});

// RESET PASSWORD
auth.post("/reset-password", mailLimiter, async (req, res) => {
  const token = String(req.body.token || "");
  const password = String(req.body.password || "");
  const found = await pool.query(
    `SELECT t.user_id, u.email, u.name FROM auth_tokens t JOIN users u ON u.id = t.user_id
     WHERE t.token_hash=$1 AND t.purpose='reset' AND t.used_at IS NULL AND t.expires_at > NOW()`,
    [sha(token)]
  );
  const row = found.rows[0];
  if (!row) return res.status(400).json({ error: "This reset link is invalid or has expired." });

  const problem = passwordProblem(password, row.email);
  if (problem) return res.status(400).json({ error: problem }); // token is NOT used up yet

  const used = await pool.query("UPDATE auth_tokens SET used_at = NOW() WHERE token_hash=$1 AND used_at IS NULL RETURNING 1", [sha(token)]);
  if (!used.rowCount) return res.status(400).json({ error: "This reset link was already used." });

  const passwordHash = await hash(password, ARGON);
  await pool.query(
    "UPDATE users SET password_hash=$2, failed_attempts=0, locked_until=NULL, email_verified=TRUE WHERE id=$1",
    [row.user_id, passwordHash]
  );
  await pool.query("DELETE FROM sessions WHERE user_id=$1", [row.user_id]); // sign out everywhere
  await sendMail(row.email, "Your password was changed", `Hi ${row.name},\n\nYour password was just changed and all devices were signed out.\nIf this wasn't you, contact your administrator immediately.`);
  res.json({ message: "Password updated. Please sign in." });
});