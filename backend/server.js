import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import "dotenv/config";
import { pool } from "./db.js";
import { auth, requireAuth, requireRole, purgeExpired } from "./auth.js";
import { admin } from "./admin.js";

const FRONT = process.env.FRONTEND_ORIGIN || "http://localhost:5173";
const app = express();

app.set("trust proxy", 1);                           // we run behind a host's proxy (Render)
app.use(helmet());                                   // safe security headers
app.use(cors({ origin: FRONT, credentials: true }));   // only YOUR frontend may call this API
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

// CSRF protection: browsers always send an Origin header on POST/PUT/DELETE.
// If it isn't your frontend, the request is refused.
app.use((req, res, next) => {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("origin");
  if (origin && origin !== FRONT) return res.status(403).json({ error: "Blocked request origin." });
  next();
});

// ---------- Auth routes (register, login, logout, reset, ...) ----------
app.use("/api/auth", auth);

// ---------- Admin routes: only Admins ----------
app.use("/api/admin", requireAuth, requireRole("Admin"), admin);

// ---------- Student routes: everyone must be signed in, and each route checks the role ----------
//
//  Action                 Admin        Teacher                  Student
//  View list / details    all fields   all fields               name, course, year, status only
//  Search                 everything   everything               name, course, ID only
//  Add student            yes          yes                      no
//  Edit student           all fields   all except the email     no
//  Delete student         yes          no                       no
//
app.use("/api/students", requireAuth);

const STAFF = requireRole("Admin", "Teacher");
const ADMIN_ONLY = requireRole("Admin");
const isStudent = (req) => req.user.role === "Student";
const forRole = (req, r) =>
  isStudent(req) ? { id: r.id, name: r.name, course: r.course, year: r.year, status: r.status } : r;

const validate = (b) => {
  if (!b.name?.trim()) return "Name is required";
  if (!/^\S+@\S+\.\S+$/.test(b.email || "")) return "Valid email is required";
  if (!b.course) return "Course is required";
  if (!b.year) return "Year is required";
  if (b.status && !["Active", "Inactive"].includes(b.status)) return "Invalid status";
  return null;
};
const validId = (id) => /^\d+$/.test(id);
const isDuplicate = (e) => e.code === "23505";
const fail = (res, e) => { console.error(e); res.status(500).json({ error: "Database error" }); };

// READ all + SEARCH
app.get("/api/students", async (req, res) => {
  try {
    const s = `%${String(req.query.search || "").trim()}%`;
    const where = isStudent(req)
      ? "name ILIKE $1 OR course ILIKE $1 OR CAST(id AS TEXT) ILIKE $1"
      : "name ILIKE $1 OR email ILIKE $1 OR course ILIKE $1 OR CAST(id AS TEXT) ILIKE $1";
    const { rows } = await pool.query(`SELECT * FROM students WHERE ${where} ORDER BY id`, [s]);
    res.json(rows.map((r) => forRole(req, r)));
  } catch (e) { fail(res, e); }
});

// VIEW one student
app.get("/api/students/:id", async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Student not found" });
  try {
    const { rows } = await pool.query("SELECT * FROM students WHERE id = $1", [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Student not found" });
    res.json(forRole(req, rows[0]));
  } catch (e) { fail(res, e); }
});

// CREATE (Admin, Teacher)
app.post("/api/students", STAFF, async (req, res) => {
  const err = validate(req.body);
  if (err) return res.status(400).json({ error: err });
  try {
    const { name, email, phone = "", course, year, status = "Active" } = req.body;
    const { rows } = await pool.query(
      `INSERT INTO students (name, email, phone, course, year, status)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [name.trim(), email.trim(), phone, course, year, status]);
    res.status(201).json(rows[0]);
  } catch (e) {
    if (isDuplicate(e)) return res.status(409).json({ error: "Email already exists" });
    fail(res, e);
  }
});

// UPDATE (Admin: everything, Teacher: everything except the email)
app.put("/api/students/:id", STAFF, async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Student not found" });
  const err = validate(req.body);
  if (err) return res.status(400).json({ error: err });
  try {
    const { name, email, phone = "", course, year, status = "Active" } = req.body;
    const teacher = req.user.role === "Teacher";
    const { rows } = teacher
      ? await pool.query(
          `UPDATE students SET name=$1, phone=$2, course=$3, year=$4, status=$5
           WHERE id=$6 RETURNING *`,
          [name.trim(), phone, course, year, status, req.params.id])
      : await pool.query(
          `UPDATE students SET name=$1, email=$2, phone=$3, course=$4, year=$5, status=$6
           WHERE id=$7 RETURNING *`,
          [name.trim(), email.trim(), phone, course, year, status, req.params.id]);
    if (!rows.length) return res.status(404).json({ error: "Student not found" });
    res.json(rows[0]);
  } catch (e) {
    if (isDuplicate(e)) return res.status(409).json({ error: "Email already exists" });
    fail(res, e);
  }
});

// DELETE (Admin only)
app.delete("/api/students/:id", ADMIN_ONLY, async (req, res) => {
  if (!validId(req.params.id)) return res.status(404).json({ error: "Student not found" });
  try {
    const r = await pool.query("DELETE FROM students WHERE id = $1", [req.params.id]);
    if (!r.rowCount) return res.status(404).json({ error: "Student not found" });
    res.json({ message: "Student deleted" });
  } catch (e) { fail(res, e); }
});

// Any unexpected error -> clean JSON instead of a stack trace
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Server error" });
});

// Remove expired sessions and used tokens every 10 minutes
setInterval(purgeExpired, 10 * 60 * 1000);

const PORT = process.env.PORT || 5000;
app.listen(PORT, "0.0.0.0", () => console.log(`API running on port ${PORT}`));