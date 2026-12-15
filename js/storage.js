/* =========================================================
   Storage & Auth helpers (localStorage demo backend)
   Swap these functions for fetch() calls to Flask later:
   e.g. Auth.login -> POST /api/login, Trips.save -> POST /api/trips
   ========================================================= */

const Store = {
  get(key, fallback = null) {
    try {
      const v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage blocked */ }
  },
  remove(key) {
    try { localStorage.removeItem(key); sessionStorage.removeItem(key); } catch (e) { }
  }
};

/* Very small non-cryptographic hash: demo only, NOT secure.
   Real password hashing must happen in Flask (e.g. werkzeug.security). */
function demoHash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return "h" + (h >>> 0).toString(16);
}

const Auth = {
  users() { return Store.get("tta_users", {}); },

  register(name, email, password) {
    email = email.trim().toLowerCase();
    const users = this.users();
    if (users[email]) return { ok: false, msg: "An account with this email already exists." };
    users[email] = {
      name: name.trim(), email, pass: demoHash(password),
      createdAt: new Date().toISOString(),
      profile: { phone: "", city: "", avatar: "", interests: [], favourites: [], diet: "", emergencyName: "", emergencyPhone: "", health: "" }
    };
    Store.set("tta_users", users);
    return { ok: true };
  },

  login(email, password, remember) {
    email = email.trim().toLowerCase();
    const u = this.users()[email];
    if (!u || u.pass !== demoHash(password)) return { ok: false, msg: "Incorrect email or password." };
    const session = JSON.stringify({ email, at: Date.now() });
    try {
      if (remember) localStorage.setItem("tta_session", session);
      else sessionStorage.setItem("tta_session", session);
    } catch (e) { }
    return { ok: true, user: u };
  },

  session() {
    try {
      const s = localStorage.getItem("tta_session") || sessionStorage.getItem("tta_session");
      return s ? JSON.parse(s) : null;
    } catch (e) { return null; }
  },

  currentUser() {
    const s = this.session();
    if (!s) return null;
    return this.users()[s.email] || null;
  },

  updateUser(patch) {
    const s = this.session();
    if (!s) return;
    const users = this.users();
    users[s.email] = { ...users[s.email], ...patch, profile: { ...users[s.email].profile, ...(patch.profile || {}) } };
    Store.set("tta_users", users);
    return users[s.email];
  },

  logout() { Store.remove("tta_session"); }
};

/* Per-user keys */
const userKey = (k) => {
  const s = Auth.session();
  return `tta_${k}_${s ? s.email : "guest"}`;
};

const Trips = {
  all() { return Store.get(userKey("trips"), []); },
  save(trip) {
    const list = this.all();
    const i = list.findIndex(t => t.id === trip.id);
    trip.updatedAt = new Date().toISOString();
    if (i >= 0) list[i] = trip; else list.unshift(trip);
    Store.set(userKey("trips"), list);
    return trip;
  },
  get(id) { return this.all().find(t => t.id === id); },
  remove(id) { Store.set(userKey("trips"), this.all().filter(t => t.id !== id)); },
  current() {
    const id = Store.get(userKey("currentTrip"));
    return (id && this.get(id)) || Store.get(userKey("draftTrip"));
  },
  setCurrent(id) { Store.set(userKey("currentTrip"), id); },
  setDraft(trip) { Store.set(userKey("draftTrip"), trip); }
};

const Settings = {
  get() { return Store.get(userKey("settings"), { currency: "PKR", notifications: true, voice: true, compact: false }); },
  set(v) { Store.set(userKey("settings"), v); }
};

/* =========================================================
   Backend connection (Flask). When the site is served by
   backend/app.py, accounts and trips are stored on the server
   and the AI agent is available. Opened as a plain file, the
   site keeps working in offline demo mode (localStorage only).
   localStorage stays as a fast local cache in both modes.
   ========================================================= */
const Backend = {
  on: false,      // Flask backend reachable
  ai: false,      // AI agent configured on the server (Claude or Groq)
  vision: true,   // the AI model can look at attached photos

  async detect() {
    if (location.protocol === "file:") return false;
    try {
      const r = await fetch("/api/status", { cache: "no-store" });
      if (!r.ok) return false;
      const s = await r.json();
      this.on = !!s.backend; this.ai = !!s.ai; this.vision = s.vision !== false;
    } catch (e) { this.on = false; this.ai = false; }
    return this.on;
  },

  async api(method, url, body) {
    const r = await fetch(url, {
      method, credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    let data = {};
    try { data = await r.json(); } catch (e) { }
    if (!r.ok) { const err = new Error(data.msg || `Request failed (${r.status})`); err.status = r.status; throw err; }
    return data;
  },

  /* Mirror a server user into the local cache so the rest of the app can read it synchronously */
  mirrorUser(user, remember = true) {
    const users = Store.get("tta_users", {});
    users[user.email] = { ...(users[user.email] || {}), ...user, pass: users[user.email]?.pass || "server",
      profile: { phone: "", city: "", avatar: "", interests: [], favourites: [], diet: "", emergencyName: "", emergencyPhone: "", health: "", ...(user.profile || {}) } };
    Store.set("tta_users", users);
    const session = JSON.stringify({ email: user.email, at: Date.now(), server: true });
    try { (remember ? localStorage : sessionStorage).setItem("tta_session", session); } catch (e) { }
  },

  /* Pull trips + AI draft from the server into the local cache */
  async syncTrips() {
    const d = await this.api("GET", "/api/trips");
    Store.set(userKey("trips"), d.trips || []);
    if (d.draft) Store.set(userKey("draftTrip"), d.draft);
  },

  push(method, url, body) {
    if (!this.on) return;
    this.api(method, url, body).catch(err => {
      if (typeof toast === "function") toast(err.status === 401 ? "Session expired — please log in again." : "Couldn't sync with the server: " + err.message, "danger");
    });
  }
};

/* Write-through: local changes are also sent to the server */
(function wireSync() {
  const save = Trips.save.bind(Trips), remove = Trips.remove.bind(Trips), update = Auth.updateUser.bind(Auth), logout = Auth.logout.bind(Auth);
  Trips.save = (trip) => { const t = save(trip); Backend.push("PUT", `/api/trips/${encodeURIComponent(t.id)}`, t); return t; };
  Trips.remove = (id) => { remove(id); Backend.push("DELETE", `/api/trips/${encodeURIComponent(id)}`); };
  Auth.updateUser = (patch) => {
    const u = update(patch);
    if (Backend.on && u) {
      const body = {};
      if (patch.name) body.name = patch.name;
      if (patch.profile) body.profile = patch.profile;
      if (Object.keys(body).length) Backend.push("PUT", "/api/me", body);
    }
    return u;
  };
  // Waits for the server to clear its session cookie. Navigating away first (fire-and-forget)
  // lets the login page still see the old session and send the user back to the dashboard.
  Auth.logout = async () => {
    logout();
    if (!Backend.on) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try { await fetch("/api/logout", { method: "POST", credentials: "same-origin", signal: ctrl.signal }); }
    catch (e) { /* offline or slow: the login page sends it again */ }
    finally { clearTimeout(timer); }
  };
})();
