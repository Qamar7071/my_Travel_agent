/* Login & registration page logic */
(async function () {
  await Backend.detect();
  // Coming from "Log out": stay here, and make sure the server session is really gone
  const loggedOut = new URLSearchParams(location.search).has("loggedout");
  if (loggedOut) {
    history.replaceState(null, "", location.pathname);
    Store.remove("tta_session");
    if (Backend.on) await fetch("/api/logout", { method: "POST", credentials: "same-origin" }).catch(() => { });
  } else if (Backend.on) {
    // Server session decides who is logged in
    try { const r = await Backend.api("GET", "/api/me"); Backend.mirrorUser(r.user); location.replace("dashboard.html"); return; }
    catch (e) { Store.remove("tta_session"); }
  } else if (Auth.currentUser()) { location.replace("dashboard.html"); return; }
  if (Backend.on) {
    const n = document.querySelector(".demo-note");
    if (n) n.innerHTML = `<i class="fa-solid fa-shield-halved me-1"></i> Connected to The Travel Agency server — your account and trips are stored securely.${Backend.ai ? " AI travel agent is online. 🤖" : ""}`;
  }

  window.toast = function (msg, type = "info") {
    const w = document.getElementById("toastWrap");
    const el = document.createElement("div");
    el.className = `tta-toast ${type}`;
    el.textContent = msg;
    w.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  };

  const switchTab = (name) => {
    document.querySelectorAll(".auth-tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
    document.getElementById("loginForm").classList.toggle("active", name === "login");
    document.getElementById("signupForm").classList.toggle("active", name === "signup");
  };
  document.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));
  document.querySelectorAll("[data-switch]").forEach(a => a.addEventListener("click", (e) => { e.preventDefault(); switchTab(a.dataset.switch); }));

  document.querySelectorAll(".toggle-pass").forEach(btn => btn.addEventListener("click", () => {
    const inp = btn.parentElement.querySelector("input");
    inp.type = inp.type === "password" ? "text" : "password";
    btn.innerHTML = `<i class="fa-regular ${inp.type === "password" ? "fa-eye" : "fa-eye-slash"}"></i>`;
  }));

  const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

  const go = (name) => {
    toast(`Welcome, ${name.split(" ")[0]}! Redirecting…`, "success");
    setTimeout(() => location.href = "dashboard.html", 700);
  };

  document.getElementById("loginForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = document.getElementById("loginEmail").value;
    const pass = document.getElementById("loginPass").value;
    const err = document.getElementById("loginError");
    err.textContent = "";
    if (!validEmail(email)) return err.textContent = "Please enter a valid email address.";
    if (!pass) return err.textContent = "Please enter your password.";
    const remember = document.getElementById("remember").checked;
    if (Backend.on) {
      Backend.api("POST", "/api/login", { email, password: pass, remember })
        .then(r => { Backend.mirrorUser(r.user, remember); go(r.user.name); })
        .catch(e => err.textContent = e.message);
      return;
    }
    const r = Auth.login(email, pass, remember);
    if (!r.ok) return err.textContent = r.msg;
    go(r.user.name);
  });

  document.getElementById("signupForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("suName").value.trim();
    const email = document.getElementById("suEmail").value;
    const p1 = document.getElementById("suPass").value;
    const p2 = document.getElementById("suPass2").value;
    const err = document.getElementById("signupError");
    err.textContent = "";
    if (name.length < 2) return err.textContent = "Please enter your full name.";
    if (!validEmail(email)) return err.textContent = "Please enter a valid email address.";
    if (p1.length < 6) return err.textContent = "Password must be at least 6 characters.";
    if (p1 !== p2) return err.textContent = "Passwords do not match.";
    if (!document.getElementById("terms").checked) return err.textContent = "Please accept the Terms to continue.";
    if (Backend.on) {
      Backend.api("POST", "/api/register", { name, email, password: p1 })
        .then(r => { Backend.mirrorUser(r.user); go(name); })
        .catch(e => err.textContent = e.message);
      return;
    }
    const r = Auth.register(name, email, p1);
    if (!r.ok) return err.textContent = r.msg;
    Auth.login(email, p1, true);
    go(name);
  });

  document.getElementById("demoLogin").addEventListener("click", async () => {
    const email = "demo@thetravelagency.pk";
    if (Backend.on) {
      try {
        let r;
        try { r = await Backend.api("POST", "/api/login", { email, password: "demo123", remember: true }); }
        catch (e) { r = await Backend.api("POST", "/api/register", { name: "Qamar", email, password: "demo123" }); }
        Backend.mirrorUser(r.user); go(r.user.name);
      } catch (e) { toast(e.message, "danger"); }
      return;
    }
    if (!Auth.users()[email]) Auth.register("Qamar", email, "demo123");
    Auth.login(email, "demo123", true);
    go("Qamar");
  });

  document.getElementById("forgotForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = document.getElementById("forgotEmail").value;
    const msg = document.getElementById("forgotMsg");
    if (!validEmail(email)) { msg.className = "small mt-2 text-danger"; msg.textContent = "Please enter a valid email."; return; }
    msg.className = "small mt-2 text-success-2";
    msg.textContent = "If an account exists for this email, a reset link has been sent. (Demo: email sending will work once the Flask backend is connected.)";
  });
})();
