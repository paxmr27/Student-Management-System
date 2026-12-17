import express from "express";
import cors from "cors";
import Database from "better-sqlite3";
import "dotenv/config";

// 1. Create the server
const app = express();
app.use(cors());          // allow the frontend to connect
app.use(express.json());  // allow the server to read JSON sent by the frontend

// 2. Open the database (creates students.db automatically)
const db = new Database("students.db");

// 3. Create the students table if it doesn't exist yet
db.exec(`
  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    phone TEXT DEFAULT '',
    course TEXT NOT NULL,
    year TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Active',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  )
`);

// 4. Add sample students, only the first time (when the table is empty)
if (db.prepare("SELECT COUNT(*) AS n FROM students").get().n === 0) {
  const add = db.prepare(
    "INSERT INTO students (id, name, email, phone, course, year, status) VALUES (?,?,?,?,?,?,?)"
  );
  add.run(1001, "Aline Uwase", "aline.uwase@school.rw", "+250 788 123 456", "Computer Science", "Year 2", "Active");
  add.run(1002, "Jean Claude Habimana", "jc.habimana@school.rw", "+250 788 234 567", "Software Engineering", "Year 3", "Active");
  add.run(1003, "Grace Mukamana", "grace.m@school.rw", "+250 788 345 678", "Data Science", "Year 1", "Active");
  add.run(1004, "Eric Niyonzima", "eric.n@school.rw", "+250 788 456 789", "Information Systems", "Year 4", "Inactive");
  add.run(1005, "Sandra Ingabire", "sandra.i@school.rw", "+250 788 567 890", "Computer Science", "Year 1", "Active");
  add.run(1006, "David Mugisha", "david.m@school.rw", "+250 788 678 901", "Cybersecurity", "Year 3", "Active");
}

// 5. Helper: check that the data sent is valid
const validate = (b) => {
  if (!b.name?.trim()) return "Name is required";
  if (!/^\S+@\S+\.\S+$/.test(b.email || "")) return "Valid email is required";
  if (!b.course) return "Course is required";
  if (!b.year) return "Year is required";
  return null;
};
const getOne = (id) => db.prepare("SELECT * FROM students WHERE id = ?").get(id);

// ---------- ROUTES (the "menu" of things the backend can do) ----------

// READ all + SEARCH     GET /api/students?search=grace
app.get("/api/students", (req, res) => {
  const s = `%${(req.query.search || "").trim()}%`;
  const rows = db
    .prepare(
      `SELECT * FROM students
       WHERE name LIKE ? OR email LIKE ? OR course LIKE ? OR CAST(id AS TEXT) LIKE ?
       ORDER BY id`
    )
    .all(s, s, s, s);
  res.json(rows);
});

// VIEW one student      GET /api/students/1001
app.get("/api/students/:id", (req, res) => {
  const row = getOne(req.params.id);
  if (!row) return res.status(404).json({ error: "Student not found" });
  res.json(row);
});

// CREATE                POST /api/students
app.post("/api/students", (req, res) => {
  const err = validate(req.body);
  if (err) return res.status(400).json({ error: err });
  try {
    const { name, email, phone = "", course, year, status = "Active" } = req.body;
    const r = db
      .prepare("INSERT INTO students (name, email, phone, course, year, status) VALUES (?,?,?,?,?,?)")
      .run(name.trim(), email.trim(), phone, course, year, status);
    res.status(201).json(getOne(Number(r.lastInsertRowid)));
  } catch (e) {
    if (String(e.message).includes("UNIQUE"))
      return res.status(409).json({ error: "Email already exists" });
    res.status(500).json({ error: "Database error" });
  }
});

// UPDATE                PUT /api/students/1001
app.put("/api/students/:id", (req, res) => {
  const err = validate(req.body);
  if (err) return res.status(400).json({ error: err });
  try {
    const { name, email, phone = "", course, year, status = "Active" } = req.body;
    const r = db
      .prepare("UPDATE students SET name=?, email=?, phone=?, course=?, year=?, status=? WHERE id=?")
      .run(name.trim(), email.trim(), phone, course, year, status, req.params.id);
    if (!r.changes) return res.status(404).json({ error: "Student not found" });
    res.json(getOne(req.params.id));
  } catch (e) {
    if (String(e.message).includes("UNIQUE"))
      return res.status(409).json({ error: "Email already exists" });
    res.status(500).json({ error: "Database error" });
  }
});

// DELETE                DELETE /api/students/1001
app.delete("/api/students/:id", (req, res) => {
  const r = db.prepare("DELETE FROM students WHERE id = ?").run(req.params.id);
  if (!r.changes) return res.status(404).json({ error: "Student not found" });
  res.json({ message: "Student deleted" });
});

// 6. Start listening
const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`API running on http://localhost:${PORT}`));