import { useState, useEffect, useRef } from "react";
import "./App.css";
import { api } from "./authApi";
import Login from "./Login";
import AdminUsers from "./AdminUsers";

const COURSES = ["Computer Science", "Software Engineering", "Data Science", "Information Systems", "Cybersecurity"];
const YEARS = ["Year 1", "Year 2", "Year 3", "Year 4"];

const initials = (name) =>
  name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

function Modal({ children, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">{children}</div>
    </div>
  );
}

// lockEmail: Teachers can edit a student but not change the email
function StudentForm({ student, onSave, onClose, lockEmail }) {
  const [form, setForm] = useState(
    student || { name: "", email: "", phone: "", course: COURSES[0], year: YEARS[0], status: "Active" }
  );
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async () => {
    const err = {};
    if (!form.name.trim()) err.name = "Name is required";
    if (!/^\S+@\S+\.\S+$/.test(form.email)) err.email = "Enter a valid email";
    setErrors(err);
    if (Object.keys(err).length) return;
    setSaving(true);
    await onSave(form);
    setSaving(false);
  };

  const Input = ({ label, name, type = "text", readOnly = false }) => (
    <div className="field">
      <label>{label}{readOnly ? " (only an Admin can change this)" : ""}</label>
      <input type={type} value={form[name] ?? ""} onChange={set(name)} readOnly={readOnly} style={readOnly ? { opacity: 0.6 } : undefined} />
      {errors[name] && <div className="err">{errors[name]}</div>}
    </div>
  );

  const Select = ({ label, name, options }) => (
    <div className="field">
      <label>{label}</label>
      <select value={form[name]} onChange={set(name)}>
        {options.map((o) => <option key={o}>{o}</option>)}
      </select>
    </div>
  );

  return (
    <Modal onClose={onClose}>
      <h2>{student ? "Update Student" : "Add New Student"}</h2>
      {Input({ label: "Full name", name: "name" })}
      {Input({ label: "Email", name: "email", type: "email", readOnly: lockEmail && !!student })}
      {Input({ label: "Phone", name: "phone" })}
      <div className="row2">
        {Select({ label: "Course", name: "course", options: COURSES })}
        {Select({ label: "Year", name: "year", options: YEARS })}
      </div>
      {Select({ label: "Status", name: "status", options: ["Active", "Inactive"] })}
      <div className="mact">
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={submit} disabled={saving}>
          {saving ? "Saving…" : student ? "Save changes" : "Create student"}
        </button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------
// The dashboard (only shown after signing in)
// ------------------------------------------------------------------
function Dashboard({ user, onLogout, onUsers }) {
  // What each role may do (the server enforces the same rules)
  const isAdmin = user.role === "Admin";
  const isStudent = user.role === "Student";
  const canEdit = !isStudent;   // Admin and Teacher: create + update
  const canDelete = isAdmin;    // Admin only

  const [students, setStudents] = useState([]); // all students (for the stat cards)
  const [results, setResults] = useState([]);   // what the table shows
  const [input, setInput] = useState("");       // text in the search box
  const [query, setQuery] = useState("");       // search that was applied
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState(null);     // { msg, bad }
  const [loading, setLoading] = useState(true);
  const [serverError, setServerError] = useState("");

  const say = (msg, bad = false) => {
    setToast({ msg, bad });
    setTimeout(() => setToast(null), 2600);
  };
  const close = () => setModal(null);

  // READ + SEARCH
  const latest = useRef(0); // remembers which request is the newest

  const load = async (q = query) => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const all = await api("/api/students");
      const found = q ? await api(`/api/students?search=${encodeURIComponent(q)}`) : all;
      if (id !== latest.current) return; // a newer request exists, ignore this one
      setStudents(all);
      setResults(found);
      setServerError("");
    } catch (e) {
      if (id === latest.current) setServerError(e.message);
    }
    if (id === latest.current) setLoading(false);
  };

  // Live search: runs 300 ms after the user stops typing (also loads the list on first open)
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(input.trim());
      load(input.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [input]);

  const runSearch = () => {
    setQuery(input.trim());
    load(input.trim());
  };

  const readAll = async () => {
    setInput("");
    setQuery("");
    await load("");
    say("Records refreshed");
  };

  // VIEW one student
  const viewStudent = async (s) => {
    try {
      setModal({ type: "view", student: await api(`/api/students/${s.id}`) });
    } catch (e) { say(e.message, true); }
  };

  // CREATE
  const createStudent = async (data) => {
    try {
      await api("/api/students", { method: "POST", body: JSON.stringify(data) });
      close(); await load(); say("Student created");
    } catch (e) { say(e.message, true); }
  };

  // UPDATE
  const updateStudent = async (data) => {
    try {
      await api(`/api/students/${data.id}`, { method: "PUT", body: JSON.stringify(data) });
      close(); await load(); say("Student updated");
    } catch (e) { say(e.message, true); }
  };

  // DELETE
  const deleteStudent = async (id) => {
    try {
      await api(`/api/students/${id}`, { method: "DELETE" });
      close(); await load(); say("Student deleted");
    } catch (e) { say(e.message, true); }
  };

  const active = students.filter((x) => x.status === "Active").length;
  const stats = [
    ["Total students", students.length],
    ["Active", active],
    ["Inactive", students.length - active],
    ["Courses", new Set(students.map((x) => x.course)).size],
  ];

  return (
    <div>
      <header>
        <div className="wrap head">
          <img className="logo-img" src={import.meta.env.BASE_URL + "nr-logo.png"} alt="Logo" />
          <div>
            <h1>Student Management System</h1>
            <p>Manage student records in one place</p>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <span style={{ fontSize: 13 }}>{user.name} · {user.role}</span>
            {isStudent && <span className="badge Inactive">View only</span>}
            {isAdmin && (
              <button
                className="btn sm"
                style={{ background: "#fff", color: "#1d4ed8", border: "1px solid #fff" }}
                onClick={onUsers}
              >
                Manage users
              </button>
            )}
            <button
              className="btn sm"
              style={{ background: "transparent", color: "#fff", border: "1px solid #fff" }}
              onClick={onLogout}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main>
        <div className="wrap">
          {serverError && (
            <div className="banner">
              {serverError} <button className="btn sm ghost" onClick={() => load()}>Try again</button>
            </div>
          )}

          <div className="stats">
            {stats.map(([label, value]) => (
              <div className="stat" key={label}>
                <b>{value}</b>
                <span>{label}</span>
              </div>
            ))}
          </div>

          <div className="card">
            <div className="toolbar">
              <div className="search">
                <input
                  placeholder={isStudent ? "Search by name, course or ID…" : "Search by name, email, course or ID…"}
                  aria-label="Search students"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && runSearch()}
                />
                <button className="btn primary" onClick={runSearch}>Search</button>
              </div>
              <button className="btn ghost" onClick={readAll} disabled={loading}>
                {loading ? "Loading…" : "Read / Refresh"}
              </button>
              {canEdit && (
                <button className="btn primary" onClick={() => setModal({ type: "form" })}>
                  + Create Student
                </button>
              )}
            </div>

            <div className="tablebox">
              {results.length ? (
                <table>
                  <thead>
                    <tr>
                      {["ID", "Student", "Course", "Year", "Status", "Actions"].map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {results.map((s) => (
                      <tr key={s.id}>
                        <td>#{s.id}</td>
                        <td>
                          <div className="who">
                            <div className="av">{initials(s.name)}</div>
                            <div>{s.name}{s.email && <small>{s.email}</small>}</div>
                          </div>
                        </td>
                        <td>{s.course}</td>
                        <td>{s.year}</td>
                        <td><span className={`badge ${s.status}`}>{s.status}</span></td>
                        <td>
                          <div className="acts">
                            <button className="btn sm view" onClick={() => viewStudent(s)}>View</button>
                            {canEdit && (
                              <button className="btn sm edit" onClick={() => setModal({ type: "form", student: s })}>Update</button>
                            )}
                            {canDelete && (
                              <button className="btn sm del" onClick={() => setModal({ type: "delete", student: s })}>Delete</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="empty">
                  {loading ? "Loading students…" : serverError ? "No data to show." : "No students match your search."}
                </div>
              )}
            </div>
            <div className="foot">Showing {results.length} of {students.length} students</div>
          </div>
        </div>
      </main>

      {modal?.type === "form" && canEdit && (
        <StudentForm
          student={modal.student}
          onSave={modal.student ? updateStudent : createStudent}
          onClose={close}
          lockEmail={user.role === "Teacher"}
        />
      )}

      {modal?.type === "view" && (
        <Modal onClose={close}>
          <h2>Student Details</h2>
          <div className="who" style={{ marginBottom: 16 }}>
            <div className="av big">{initials(modal.student.name)}</div>
            <div>
              <b>{modal.student.name}</b>
              <small>ID #{modal.student.id}</small>
            </div>
          </div>
          <dl className="detail">
            {[
              ["Email", modal.student.email],
              ["Phone", modal.student.phone || "—"],
              ["Course", modal.student.course],
              ["Year", modal.student.year],
              ["Status", modal.student.status],
            ]
              .filter(([k]) => !(isStudent && (k === "Email" || k === "Phone")))
              .map(([k, v]) => (
                <div key={k} style={{ display: "contents" }}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
          </dl>
          <div className="mact">
            <button className="btn ghost" onClick={close}>Close</button>
            {canEdit && (
              <button className="btn primary" onClick={() => setModal({ type: "form", student: modal.student })}>Update</button>
            )}
          </div>
        </Modal>
      )}

      {modal?.type === "delete" && canDelete && (
        <Modal onClose={close}>
          <h2>Delete student?</h2>
          <p className="muted">This will permanently remove {modal.student.name} from the database.</p>
          <div className="mact">
            <button className="btn ghost" onClick={close}>Cancel</button>
            <button className="btn danger" onClick={() => deleteStudent(modal.student.id)}>Yes, delete</button>
          </div>
        </Modal>
      )}

      {toast && <div className={`toast ${toast.bad ? "bad" : ""}`} role="status">{toast.msg}</div>}
    </div>
  );
}

// ------------------------------------------------------------------
// The app: shows the login page until the backend confirms a session
// ------------------------------------------------------------------
export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [page, setPage] = useState("students");

  useEffect(() => {
    api("/api/auth/me")
      .then((d) => setUser(d.user))
      .catch(() => {})
      .finally(() => setChecking(false));

    const out = () => setUser(null); // the session expired while using the dashboard
    window.addEventListener("sms-unauthorized", out);
    return () => window.removeEventListener("sms-unauthorized", out);
  }, []);

  const logout = async () => {
    try { await api("/api/auth/logout", { method: "POST" }); } catch { /* ignore */ }
    setUser(null);
    setPage("students");
  };

  if (checking) return <div className="empty">Loading…</div>;
  if (!user) return <Login onLogin={setUser} />;
  if (page === "users" && user.role === "Admin") {
    return <AdminUsers user={user} onBack={() => setPage("students")} onLogout={logout} />;
  }
  return <Dashboard user={user} onLogout={logout} onUsers={() => setPage("users")} />;
}