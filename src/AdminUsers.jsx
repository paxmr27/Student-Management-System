import { useState, useEffect } from "react";
import { api } from "./authApi";

const ROLES = ["Student", "Teacher", "Admin"];
const when = (d) => new Date(d).toLocaleString();
const initials = (n) => n.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();
const whiteBtn = { background: "transparent", color: "#fff", border: "1px solid #fff" };

export default function AdminUsers({ user, onBack, onLogout }) {
  const [users, setUsers] = useState([]);
  const [filter, setFilter] = useState("all"); // all | locked | unverified
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(null);

  const load = async () => {
    try { setUsers(await api("/api/admin/users")); setError(""); }
    catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, []);

  const act = async (u, path, body, ask) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(u.id); setMsg(""); setError("");
    try {
      const d = await api(`/api/admin/users/${u.id}/${path}`, { method: "POST", body: JSON.stringify(body || {}) });
      setMsg(d.message);
      await load();
    } catch (e) { setError(e.message); }
    setBusy(null);
  };

  const locked = users.filter((u) => u.locked).length;
  const unverified = users.filter((u) => !u.email_verified).length;
  const shown = users.filter((u) => (filter === "locked" ? u.locked : filter === "unverified" ? !u.email_verified : true));

  return (
    <div>
      <header>
        <div className="wrap head">
          <img className="logo-img" src={import.meta.env.BASE_URL + "nr-logo.png"} alt="Logo" />
          <div>
            <h1>Manage users</h1>
            <p>Unlock accounts, send reset links and manage roles</p>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 12 }}>
            <button className="btn sm" style={whiteBtn} onClick={onBack}>← Students</button>
            <button className="btn sm" style={whiteBtn} onClick={onLogout}>Sign out</button>
          </div>
        </div>
      </header>

      <main>
        <div className="wrap">
          {error && <div className="banner">{error}</div>}
          {msg && <div className="notice">{msg}</div>}

          <div className="stats">
            {[["Total users", users.length], ["Locked now", locked], ["Email not verified", unverified]].map(([l, v]) => (
              <div className="stat" key={l}><b>{v}</b><span>{l}</span></div>
            ))}
          </div>

          <div className="card">
            <div className="toolbar">
              {[["all", "All"], ["locked", "Locked"], ["unverified", "Not verified"]].map(([k, label]) => (
                <button key={k} className={`btn sm ${filter === k ? "primary" : "ghost"}`} onClick={() => setFilter(k)}>{label}</button>
              ))}
              <button className="btn sm ghost" style={{ marginLeft: "auto" }} onClick={load}>Refresh</button>
            </div>

            <div className="tablebox">
              {shown.length ? (
                <table>
                  <thead>
                    <tr>{["User", "Role", "Status", "Failed tries", "Actions"].map((c) => <th key={c}>{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {shown.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <div className="who">
                            <div className="av">{initials(u.name)}</div>
                            <div>{u.name}<small>{u.email}</small></div>
                          </div>
                        </td>
                        <td>
                          <select
                            style={{ width: "auto" }}
                            value={u.role}
                            disabled={u.id === user.id || busy === u.id}
                            onChange={(e) => act(u, "role", { role: e.target.value }, `Change ${u.name} to ${e.target.value}?`)}
                          >
                            {ROLES.map((r) => <option key={r}>{r}</option>)}
                          </select>
                        </td>
                        <td>
                          {u.locked
                            ? <span className="badge Locked">Locked until {when(u.locked_until)}</span>
                            : <span className="badge Active">Not locked</span>}
                          <div style={{ marginTop: 4 }}>
                            <span className={`badge ${u.email_verified ? "Verified" : "Unverified"}`}>
                              {u.email_verified ? "Email verified" : "Email not verified"}
                            </span>
                          </div>
                        </td>
                        <td>{u.failed_attempts}</td>
                        <td>
                          <div className="acts acts-wrap">
                            {(u.locked || u.failed_attempts > 0) && (
                              <button className="btn sm edit" disabled={busy === u.id} onClick={() => act(u, "unlock")}>Unlock</button>
                            )}
                            <button className="btn sm view" disabled={busy === u.id}
                              onClick={() => act(u, "send-reset", {}, `Email a password reset link to ${u.email}?`)}>Send reset link</button>
                            {!u.email_verified && (
                              <button className="btn sm ghost" disabled={busy === u.id}
                                onClick={() => act(u, "verify-email", {}, `Mark ${u.email} as verified?`)}>Verify email</button>
                            )}
                            <button className="btn sm del" disabled={busy === u.id}
                              onClick={() => act(u, "sign-out", {}, `Sign ${u.name} out on all devices?`)}>Sign out everywhere</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="empty">No users in this view.</div>
              )}
            </div>
            <div className="foot">Showing {shown.length} of {users.length} users</div>
          </div>
        </div>
      </main>
    </div>
  );
}