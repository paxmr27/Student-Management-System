import { useState, useMemo, useEffect } from "react";
import "./App.css";

// ---- Mock data (replace with FastAPI calls later) ----
const SEED = [
  { id: 1001, name: "Aline uwase", email: "aline.uwase@school.rw", course: "Computer Science", year: "Year 2", phone: "+250 788 123 456", status: "Active" },
  { id: 1002, name: "Jean Claude Habimana", email: "jc.habimana@school.rw", course: "Software Engineering", year: "Year 3", phone: "+250 788 234 567", status: "Active" },
  { id: 1003, name: "Grace Mukamana", email: "grace.m@school.rw", course: "Data Science", year: "Year 1", phone: "+250 788 345 678", status: "Active" },
  { id: 1004, name: "Eric Niyonzima", email: "eric.n@school.rw", course: "Information Systems", year: "Year 4", phone: "+250 788 456 789", status: "Inactive" },
  { id: 1005, name: "Sandra Ingabire", email: "sandra.i@school.rw", course: "Computer Science", year: "Year 1", phone: "+250 788 567 890", status: "Active" },
  { id: 1006, name: "David Mugisha", email: "david.m@school.rw", course: "Cybersecurity", year: "Year 3", phone: "+250 788 678 901", status: "Active" },
];
const COURSES = ["Computer Science", "Software Engineering", "Data Science", "Information Systems", "Cybersecurity"];
const YEARS = ["Year 1", "Year 2", "Year 3", "Year 4"];

const initials = (name) =>
  name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

// ---- Reusable modal ----
function Modal({ children, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        {children}
      </div>
    </div>
  );
}

// ---- Create / Update form ----
function StudentForm({ student, onSave, onClose }) {
  const [form, setForm] = useState(
    student || { name: "", email: "", phone: "", course: COURSES[0], year: YEARS[0], status: "Active" }
  );
  const [errors, setErrors] = useState({});
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = () => {
    const err = {};
    if (!form.name.trim()) err.name = "Name is required";
    if (!/^\S+@\S+\.\S+$/.test(form.email)) err.email = "Enter a valid email";
    setErrors(err);
    if (!Object.keys(err).length) onSave(form);
  };

  const Input = ({ label, name, type = "text" }) => (
    <div className="field">
      <label>{label}</label>
      <input type={type} value={form[name]} onChange={set(name)} />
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
      {Input({ label: "Email", name: "email", type: "email" })}
      {Input({ label: "Phone", name: "phone" })}
      <div className="row2">
        {Select({ label: "Course", name: "course", options: COURSES })}
        {Select({ label: "Year", name: "year", options: YEARS })}
      </div>
      {Select({ label: "Status", name: "status", options: ["Active", "Inactive"] })}
      <div className="mact">
        <button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" onClick={submit}>
          {student ? "Save changes" : "Create student"}
        </button>
      </div>
    </Modal>
  );
}

// ---- Main page ----
export default function App() {
  const [students, setStudents] = useState(SEED);
  const [input, setInput] = useState("");   // what the user is typing
  const [query, setQuery] = useState("");   // applied when Search is clicked
  const [modal, setModal] = useState(null); // { type: "form" | "view" | "delete", student? }
  const [toast, setToast] = useState("");
  const [loading, setLoading] = useState(false);

  const say = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(""), 2200);
  };
  const close = () => setModal(null);

  // SEARCH
  const visible = useMemo(() => {
    const s = query.trim().toLowerCase();
    if (!s) return students;
    return students.filter((x) =>
      [x.name, x.email, x.course, String(x.id)].some((v) => v.toLowerCase().includes(s))
    );
  }, [students, query]);

  // CREATE   -> later: POST /students
  const createStudent = (data) => {
    const id = Math.max(1000, ...students.map((x) => x.id)) + 1;
    setStudents([...students, { ...data, id }]);
    close();
    say("Student created");
  };

  // UPDATE   -> later: PUT /students/{id}
  const updateStudent = (data) => {
    setStudents(students.map((x) => (x.id === data.id ? data : x)));
    close();
    say("Student updated");
  };

  // DELETE   -> later: DELETE /students/{id}
  const deleteStudent = (id) => {
    setStudents(students.filter((x) => x.id !== id));
    close();
    say("Student deleted");
  };

  // READ     -> later: GET /students
  const readStudents = () => {
    setLoading(true);
    setTimeout(() => {
      setStudents((prev) => prev.slice());
      setLoading(false);
      say(`Loaded ${students.length} records`);
    }, 500);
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
          <img
  className="logo-img"
  src={import.meta.env.BASE_URL + "sms.png"}
  alt="Logo"
/>
          <div>
            <h1>Student Management System</h1>
            <p>Manage student records in one place</p>
          </div>
        </div>
      </header>

      <main>
        <div className="wrap">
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
                  placeholder="Search by name, email, course or ID…"
                  aria-label="Search students"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && setQuery(input)}
                />
                <button className="btn primary" onClick={() => setQuery(input)}>Search</button>
              </div>
              <button className="btn ghost" onClick={readStudents} disabled={loading}>
                {loading ? "Loading…" : "Read / Refresh"}
              </button>
              <button className="btn primary" onClick={() => setModal({ type: "form" })}>
                + Create Student
              </button>
            </div>

            <div className="tablebox">
              {visible.length ? (
                <table>
                  <thead>
                    <tr>
                      {["ID", "Student", "Course", "Year", "Status", "Actions"].map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((s) => (
                      <tr key={s.id}>
                        <td>#{s.id}</td>
                        <td>
                          <div className="who">
                            <div className="av">{initials(s.name)}</div>
                            <div>
                              {s.name}
                              <small>{s.email}</small>
                            </div>
                          </div>
                        </td>
                        <td>{s.course}</td>
                        <td>{s.year}</td>
                        <td><span className={`badge ${s.status}`}>{s.status}</span></td>
                        <td>
                          <div className="acts">
                            <button className="btn sm view" onClick={() => setModal({ type: "view", student: s })}>View</button>
                            <button className="btn sm edit" onClick={() => setModal({ type: "form", student: s })}>Update</button>
                            <button className="btn sm del" onClick={() => setModal({ type: "delete", student: s })}>Delete</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="empty">No students match your search.</div>
              )}
            </div>
            <div className="foot">Showing {visible.length} of {students.length} students</div>
          </div>
        </div>
      </main>

      {modal?.type === "form" && (
        <StudentForm
          student={modal.student}
          onSave={modal.student ? updateStudent : createStudent}
          onClose={close}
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
            ].map(([k, v]) => (
              <div key={k} style={{ display: "contents" }}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mact">
            <button className="btn ghost" onClick={close}>Close</button>
            <button className="btn primary" onClick={() => setModal({ type: "form", student: modal.student })}>Update</button>
          </div>
        </Modal>
      )}

      {modal?.type === "delete" && (
        <Modal onClose={close}>
          <h2>Delete student?</h2>
          <p className="muted">This will permanently remove {modal.student.name} from the records.</p>
          <div className="mact">
            <button className="btn ghost" onClick={close}>Cancel</button>
            <button className="btn danger" onClick={() => deleteStudent(modal.student.id)}>Yes, delete</button>
          </div>
        </Modal>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}