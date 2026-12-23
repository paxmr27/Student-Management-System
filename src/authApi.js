// Where the backend lives:
//  - on your PC (npm run dev): http://localhost:5000
//  - on Vercel with the proxy in vercel.json: "" (same address as the website)
//  - or set VITE_API_URL if you host the API somewhere else
export const API = (
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:5000" : "")
).replace(/\/$/, "");

// Sends a request to the backend. "credentials: include" makes the browser
// send and store the secure session cookie.
export async function api(path, options = {}) {
  let res;
  try {
    res = await fetch(API + path, {
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      ...options,
    });
  } catch {
    throw new Error("Cannot reach the server. Is the backend running?");
  }
  const data = await res.json().catch(() => ({}));

  // Session expired while using the dashboard -> tell the app to show the login page
  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    window.dispatchEvent(new Event("sms-unauthorized"));
  }
  if (!res.ok) {
    const err = new Error(data.error || "Something went wrong");
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}
