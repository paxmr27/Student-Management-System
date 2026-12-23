import { useState, useEffect } from "react";
import { api } from "./authApi";
import "./Login.css";
import "./AuthExtra.css";

// Password rules shown live while the user types
const RULES = [
  ["At least 12 characters", (p) => p.length >= 12],
  ["One uppercase letter", (p) => /[A-Z]/.test(p)],
  ["One lowercase letter", (p) => /[a-z]/.test(p)],
  ["One number", (p) => /\d/.test(p)],
  ["One special character", (p) => /[^A-Za-z0-9]/.test(p)],
];
const isStrong = (p) => RULES.every(([, test]) => test(p));

// Email links open /verify-email?token=... and /reset-password?token=...
const TOKEN = new URLSearchParams(window.location.search).get("token") || "";
const PATH = window.location.pathname;
const START =
  PATH === "/verify-email" ? "verify" :
  PATH === "/reset-password" ? "reset" :
  PATH === "/forgot-password" ? "forgot" : "login";

const ENDPOINT = { login: "login", register: "register", forgot: "forgot-password", reset: "reset-password" };
const goHome = () => window.history.replaceState(null, "", "/");

const TITLES = {
  login: ["Welcome back", "Sign in to continue to your dashboard."],
  register: ["Create your account", "Use your school email. We will send a verification link."],
  forgot: ["Reset your password", "Enter your email and we will send you a reset link."],
  reset: ["Choose a new password", "Use a strong password you do not use anywhere else."],
  verify: ["Verifying your email", "Please wait a moment…"],
};
const BUTTON = { login: "Sign in", register: "Create account", forgot: "Send reset link", reset: "Update password" };

let verifyStarted = false; // stops React's dev double-run from using the one-time link twice

function PasswordField({ id, value, onChange, autoComplete }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input
        id={id}
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder="Enter your password"
        value={value}
        onChange={onChange}
        maxLength={128}
      />
      <button type="button" className="show" onClick={() => setShow(!show)} aria-pressed={show}>
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}

export default function Login({ onLogin }) {
  const [view, setView] = useState(START);
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [unverified, setUnverified] = useState(false);
  const set = (k) => (e) => setF((prev) => ({ ...prev, [k]: e.target.value }));

  const go = (v) => { setView(v); setError(""); setNotice(""); setUnverified(false); };

  // Opened from the verification email
  useEffect(() => {
    if (START !== "verify" || verifyStarted) return;
    verifyStarted = true;
    api("/api/auth/verify-email", { method: "POST", body: JSON.stringify({ token: TOKEN }) })
      .then(() => setNotice("Email verified. You can sign in now."))
      .catch((e) => setError(e.message))
      .finally(() => { setView("login"); goHome(); });
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setError(""); setNotice(""); setUnverified(false);

    if (!f.email.trim() && view !== "reset") return setError("Enter your email.");
    if ((view === "register" || view === "reset") && !isStrong(f.password)) {
      return setError("Your password does not meet all the rules below.");
    }
    if (view === "login" && !f.password) return setError("Enter your password.");

    setBusy(true);
    try {
      const data = await api(`/api/auth/${ENDPOINT[view]}`, {
        method: "POST",
        body: JSON.stringify({ ...f, token: TOKEN }),
      });
      if (view === "login") return onLogin(data.user);
      setNotice(data.message || "Done.");
      setF((prev) => ({ ...prev, password: "" }));
      if (view === "reset") goHome();
      if (view === "reset" || view === "register") setView("login");
    } catch (err) {
      setError(err.message);
      if (err.data?.needsVerification) setUnverified(true);
      if (view === "login") setF((prev) => ({ ...prev, password: "" }));
    }
    setBusy(false);
  };

  const resend = async () => {
    try {
      const d = await api("/api/auth/resend-verification", { method: "POST", body: JSON.stringify({ email: f.email }) });
      setError(""); setUnverified(false); setNotice(d.message);
    } catch (err) { setError(err.message); }
  };

  const [title, sub] = TITLES[view];

  return (
    <div className="login-page">
      <aside className="login-brand">
        <div className="brand-top">
          <div className="logo-mark">
            <svg viewBox="0 0 48 48" width="28" height="28" fill="currentColor" aria-hidden="true">
              <path d="M24 8 44 18 24 28 4 18Z" />
              <path d="M12 25v7c0 3.3 5.4 6 12 6s12-2.7 12-6v-7l-12 6Z" />
              <rect x="41" y="18.5" width="3" height="13" rx="1.5" />
            </svg>
          </div>
          <span>Student Management System</span>
        </div>
        <div>
          <h1>Everything about your students, in one place.</h1>
          <ul>
            <li>Create, update and search student records in seconds</li>
            <li>Verified accounts and role-based access</li>
            <li>Protected sign-in with lockout and email alerts</li>
          </ul>
        </div>
        <small>© {new Date().getFullYear()} Student Management System</small>
      </aside>

      <main className="login-main">
        <form className="login-card" onSubmit={submit} noValidate>
          <h2>{title}</h2>
          <p className="sub">{sub}</p>

          {error && <div className="form-error" role="alert">{error}</div>}
          {notice && <div className="notice" role="status">{notice}</div>}
          {unverified && (
            <button type="button" className="link resend" onClick={resend}>Resend the verification email</button>
          )}

          {view !== "verify" && (
            <>
              {view === "register" && (
                <div className="lf">
                  <label htmlFor="name">Full name</label>
                  <input id="name" autoComplete="name" value={f.name} onChange={set("name")} />
                </div>
              )}

              {view !== "reset" && (
                <div className="lf">
                  <label htmlFor="email">Email</label>
                  <input id="email" type="email" autoComplete="username" placeholder="name@school.rw" value={f.email} onChange={set("email")} />
                </div>
              )}

              {view !== "forgot" && (
                <div className="lf">
                  <div className="lrow">
                    <label htmlFor="password">{view === "reset" ? "New password" : "Password"}</label>
                    {view === "login" && <button type="button" className="link" onClick={() => go("forgot")}>Forgot password?</button>}
                  </div>
                  <PasswordField
                    id="password"
                    value={f.password}
                    onChange={set("password")}
                    autoComplete={view === "login" ? "current-password" : "new-password"}
                  />
                </div>
              )}

              {(view === "register" || view === "reset") && (
                <ul className="rules">
                  {RULES.map(([label, test]) => (
                    <li key={label} className={test(f.password) ? "ok" : ""}>{label}</li>
                  ))}
                </ul>
              )}

              <button className="submit" disabled={busy}>
                {busy && <span className="spin" aria-hidden="true" />}
                {busy ? "Please wait…" : BUTTON[view]}
              </button>

              <p className="foot-note">
                {view === "login" ? (
                  <>New here? <button type="button" className="link" onClick={() => go("register")}>Create an account</button></>
                ) : (
                  <button type="button" className="link" onClick={() => { goHome(); go("login"); }}>Back to sign in</button>
                )}
              </p>
              {view === "register" && (
                <p className="demo">New accounts start as Student. An administrator can change roles.</p>
              )}
            </>
          )}
        </form>
      </main>
    </div>
  );
}