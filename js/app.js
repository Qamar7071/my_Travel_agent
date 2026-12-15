/* =========================================================
   The Travel Agency — Single-page dashboard app
   Hash routing: #home, #trips, #plan, #destinations, ...
   ========================================================= */

/* ---------------- Guard & globals ---------------- */
const USER = Auth.currentUser();
if (!USER) location.replace("index.html");

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
const img = (src, alt = "", cls = "") =>
  `<img src="${src}" alt="${esc(alt)}" class="${cls}" loading="lazy" onerror="this.onerror=null;this.alt='';this.src='${BLANK}';this.classList.add('img-fallback')">`;
const bg = (src) => `background-image:url('${src}');background-color:#1E5B61`;
const firstName = () => (Auth.currentUser()?.name || "Traveller").split(" ")[0];
let charts = [];

function toast(msg, type = "info") {
  const icons = { success: "fa-circle-check", danger: "fa-circle-xmark", warning: "fa-triangle-exclamation", info: "fa-circle-info" };
  const el = document.createElement("div");
  el.className = `tta-toast ${type}`;
  el.innerHTML = `<i class="fa-solid ${icons[type] || icons.info}"></i><span>${esc(msg)}</span>`;
  $("#toastWrap").appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

const modal = {
  el: null, inst: null,
  open(title, body, footer = "", size = "modal-lg") {
    this.el = this.el || $("#appModal");
    this.inst = this.inst || new bootstrap.Modal(this.el);
    $(".modal-dialog", this.el).className = `modal-dialog modal-dialog-centered modal-dialog-scrollable ${size}`;
    $("#appModalTitle").innerHTML = title;
    $("#appModalBody").innerHTML = body;
    $("#appModalFooter").innerHTML = footer || `<button class="btn btn-glass" data-bs-dismiss="modal">Close</button>`;
    this.inst.show();
  },
  close() { this.inst && this.inst.hide(); }
};

function currentTrip() { return Trips.current(); }

function persistTrip(trip) {
  // Saved trips update My Trips; drafts stay as the AI draft
  if (Trips.get(trip.id)) Trips.save(trip); else Trips.setDraft(trip);
  Trips.setCurrent(trip.id);
  refreshChrome();
}

function rebuild(trip, patch = {}) {
  const t = Planner.build({ ...trip, ...patch, itinerary: patch.days && patch.days !== trip.days ? null : (patch.itinerary || trip.itinerary) });
  t.expenses = trip.expenses || [];
  t.bookings = trip.bookings || [];
  t.reminders = trip.reminders || t.reminders;
  return t;
}

function emptyState(icon, title, text, btn = "") {
  return `<div class="glass empty-state"><i class="fa-solid ${icon}"></i><h5 class="fw-bold">${title}</h5><p class="text-muted-2">${text}</p>${btn}</div>`;
}

function destBudgetPP(d) {
  const b = Planner.budget({ destination: d.id, people: 2, days: 4, accommodation: "hotel", transport: "bus" });
  return b ? `${fmtPKR(b.perPersonLow)}+` : "";
}

/* ---------------- Chrome (sidebar/topbar) ---------------- */
/* Fills every user/trip/reminder slot in the sidebar, top bar and hero */
function refreshChrome() {
  const u = Auth.currentUser();
  if (!u) return;
  const first = u.name.split(" ")[0];
  $$("[data-user-first]").forEach(el => { el.textContent = first; });
  $$("[data-user-full]").forEach(el => { el.textContent = u.name; });
  $$("[data-user-initial]").forEach(el => { el.textContent = (first[0] || "R").toUpperCase(); });
  $$("[data-user-avatar]").forEach(el => { el.innerHTML = u.profile?.avatar ? `<img src="${u.profile.avatar}" alt="">` : esc(userInitials(u.name)); });
  $$("[data-user-place]").forEach(el => { el.textContent = u.profile?.city || UI_MOCK.profileLocation; });
  const n = Trips.all().filter(t => t.status !== "Cancelled").length;
  $$("[data-trip-count]").forEach(el => { el.textContent = n || ""; });
  const pending = (currentTrip()?.reminders || []).filter(r => !r.done).length;
  $$("[data-bell-count]").forEach(el => { el.textContent = pending > 9 ? "9+" : pending || ""; el.hidden = !pending; });
  $$("[data-bell-link]").forEach(el => el.setAttribute("aria-label", pending ? `Trip reminders, ${pending} pending` : "Trip reminders"));
}

function initChrome() {
  $("#year").textContent = new Date().getFullYear();
  $("#sidebar").innerHTML = Sidebar();
  $("#topbar").innerHTML = Topbar();
  const sb = $("#sidebar"), bd = $("#sidebarBackdrop"), toggle = $("#menuToggle");
  const open = () => {
    sb.classList.add("open"); bd.classList.add("show");
    toggle.setAttribute("aria-expanded", "true");
    setTimeout(() => $("#sideClose").focus(), 60);
  };
  const close = (restoreFocus) => {
    if (!sb.classList.contains("open")) return;
    sb.classList.remove("open"); bd.classList.remove("show");
    toggle.setAttribute("aria-expanded", "false");
    if (restoreFocus) toggle.focus();
  };
  // The skip link must not change the hash (the router would treat it as a page)
  $(".skip-link").addEventListener("click", (e) => { e.preventDefault(); $("#view").focus(); });
  toggle.addEventListener("click", open);
  $("#sideClose").addEventListener("click", () => close(true));
  bd.addEventListener("click", () => close(true));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(true); });
  sb.addEventListener("click", (e) => { if (e.target.closest("a")) close(false); });
  window.matchMedia("(min-width: 900px)").addEventListener("change", (e) => { if (e.matches) close(false); });
  $("#logoutLink").addEventListener("click", (e) => {
    e.preventDefault();
    modal.open("Log out", "<p class='mb-0'>Are you sure you want to log out? Your trips stay saved.</p>",
      `<button class="btn btn-glass" data-bs-dismiss="modal">Stay</button><button class="btn btn-gradient" id="confirmLogout">Log out</button>`, "");
    $("#confirmLogout").onclick = () => { Auth.logout(); location.replace("index.html"); };
  });
  $("#topSearch").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = $("input", e.target).value.trim();
    location.hash = "#destinations?q=" + encodeURIComponent(q);
  });
  document.addEventListener("trip:updated", () => {
    refreshChrome();
    Home.refreshTripAndTips();
  });
  mountHelpDock();
  document.addEventListener("raahi:team", () => Home.refreshTripAndTips());
  refreshChrome();
}

/* ---------------- Router ---------------- */
const routes = {};
function parseHash() {
  const h = location.hash.slice(1) || "home";
  const [page, qs] = h.split("?");
  return { page, params: Object.fromEntries(new URLSearchParams(qs || "")) };
}
function render() {
  const { page, params } = parseHash();
  const fn = routes[page] || routes.home;
  charts.forEach(c => c.destroy()); charts = [];
  HeroShow.stop();
  document.body.classList.toggle("is-home", fn === routes.home);
  document.body.classList.toggle("is-chat", page === "assistant");
  // "Roads & weather" opens the Travel guide at its roads section
  const navKey = !routes[page] ? "home" : (page === "guide" && params.focus === "roads" ? "roads" : page);
  $$("[data-page]").forEach(a => {
    const on = a.dataset.page === navKey;
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  const view = $("#view");
  view.innerHTML = `<div class="page">${fn.html(params)}</div>`;
  fn.init && fn.init(params);
  refreshChrome();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", render);

/* =========================================================
   HOME
   ========================================================= */
function destCard(d) {
  const favs = Auth.currentUser()?.profile?.favourites || [];
  const on = favs.includes(d.id);
  return `<div class="dest-card" data-dest="${d.id}">
    ${img(d.img, d.name)}
    <button class="fav-btn ${on ? "on" : ""}" data-fav="${d.id}" aria-pressed="${on}" aria-label="Favourite: ${esc(d.name)}"><i class="fa-solid fa-heart" aria-hidden="true"></i></button>
    <span class="price">from ${destBudgetPP(d)}</span>
    <div class="overlay">
      <h6><i class="fa-solid fa-location-dot text-gold me-1"></i>${esc(d.name)}</h6>
      <div class="meta">${esc(d.tagline)} · ${esc(d.region)}</div>
      <div class="d-flex justify-content-between align-items-center mt-2">
        <small class="text-muted-2">${esc(d.bestTime)}</small>
        <button class="btn btn-gradient btn-xs" data-explore="${d.id}">Explore<span class="visually-hidden"> ${esc(d.name)}</span> <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></button>
      </div>
    </div></div>`;
}

const HOME_LANG_KEY = "raahi_lang";

const Home = {
  traveller: "friends",
  region: "all",

  /* Destinations for the Explore grid: best rated first, filtered by region chip */
  places() {
    const all = [...TTA_DATA.destinations].sort((a, b) => (b.rating || 0) - (a.rating || 0));
    return Home.region === "all" ? all.slice(0, 4) : all.filter(d => d.region === Home.region);
  },

  /* Quick bar → a plain-language request for the planning team */
  quickPlan(form) {
    const d = findDest(form.elements.dest.value);
    const days = form.elements.days.value, people = Number(form.elements.people.value);
    const start = form.elements.start.value;
    const when = start ? ` from ${new Date(start + "T00:00").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}` : "";
    const input = $("#heroPromptInput");
    input.value = `${days} days in ${d ? d.name : form.elements.dest.value}${when}, ${people} ${people === 1 ? "person" : "people"}`;
    Home.start();
  },

  lang() {
    try { return localStorage.getItem(HOME_LANG_KEY) === "ur" ? "ur" : "en"; } catch (e) { return "en"; }
  },
  setLang(lang) {
    try { localStorage.setItem(HOME_LANG_KEY, lang); } catch (e) { /* storage blocked */ }
    applyHeroLang(lang, firstName());
  },

  /* The trip the home page shows: the current plan, else the next saved one */
  trip() {
    const cur = currentTrip();
    if (cur && cur.budget && !["Cancelled", "Completed"].includes(cur.status)) return cur;
    return Trips.all()
      .filter(t => t.budget && (t.status === "Upcoming" || t.status === "Active"))
      .sort((a, b) => (a.startDate || "9999").localeCompare(b.startDate || "9999"))[0] || null;
  },

  /* "Raahi noticed": built from the plan and the app's own data (not AI text) */
  tips(trip) {
    const T = TTA_DATA.travelTips;
    if (!trip) return [
      { text: T[4], link: "Roads & weather", href: "#guide?focus=roads" },
      { text: T[1], link: "Health & safety", href: "#health" },
      { text: T[3], link: "Travel guide", href: "#guide" }
    ];
    const d = findDest(trip.destination);
    const v = trip.budget?.verdict;
    const rem = (trip.reminders || []).find(r => !r.done);
    const altitude = d ? Planner.healthAdvice(trip.health, d.id).find(x => x.startsWith(d.name + " is at")) : null;
    return [
      v ? { text: v.text, link: v.ok ? "See the breakdown" : "Adjust budget", href: "#budget" }
        : { text: `No budget is set for your ${trip.destName} trip yet. Add one to check the plan fits.`, link: "Set a budget", href: "#budget" },
      d ? { text: `${d.name}: ${d.weather}`, link: "Roads & weather", href: "#guide?focus=roads" }
        : { text: T[4], link: "Roads & weather", href: "#guide?focus=roads" },
      rem ? { text: `Still to do: ${rem.text}.`, link: "Trip manager", href: "#itinerary" }
        : { text: altitude || T[1], link: "Health & safety", href: "#health" }
    ];
  },

  message(text) {
    const t = TRAVELLER_TYPES.find(x => x.id === Home.traveller) || TRAVELLER_TYPES[0];
    return `${text} (travelling as: ${t.label.toLowerCase()})`;
  },

  /* Hero "Start planning", and the team's "Watch them plan" / "Run again" */
  start({ fromTeam = false } = {}) {
    const input = $("#heroPromptInput");
    const text = input.value.trim();
    if (!text) {
      if (fromTeam && PlanningTeam.state?.lastPrompt) return PlanningTeam.run(PlanningTeam.state.lastPrompt);
      input.setAttribute("aria-invalid", "true");
      input.focus();
      toast("Tell Raahi where, when and with whom, e.g. 5 days in Skardu, 4 friends.", "info");
      return;
    }
    input.removeAttribute("aria-invalid");
    if (Backend.ai && !fromTeam) {
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      $("#teamCard")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    }
    PlanningTeam.run(Home.message(text));
  },

  refreshTripAndTips() {
    const tripEl = $("#homeTrip"), tipsEl = $("#homeTips");
    if (!tripEl || !tipsEl) return;
    const typed = $("#tipsAskInput")?.value || "";
    const focused = document.activeElement?.id === "tipsAskInput";
    const trip = Home.trip();
    tripEl.outerHTML = TripCard(trip, { loading: !trip && PlanningTeam.isBusy() });
    tipsEl.outerHTML = TipsCard(Home.tips(trip));
    if (typed) $("#tipsAskInput").value = typed;
    if (focused) $("#tipsAskInput").focus();
  }
};

routes.home = {
  html() {
    const trip = Home.trip();
    return `
    <div class="home">
      ${Hero({ traveller: Home.traveller })}
      ${PlanningTeam.html()}
      <div class="home-row">
        ${TripCard(trip, { loading: !trip && PlanningTeam.isBusy() })}
        ${TipsCard(Home.tips(trip))}
      </div>
      <section class="explore" aria-labelledby="exploreTitle">
        <div class="section-head">
          <div><span class="sec-eyebrow">A quick trip through the north</span><h2 class="card-h" id="exploreTitle">Explore the north</h2><p class="muted small mb-0">Road status is sample data until live feeds are connected.</p></div>
          <a class="link-teal" href="#destinations">See all places${svgIcon("arrowRight", { size: 16 })}</a>
        </div>
        ${RegionChips(Home.region)}
        <div class="dest-grid" id="homeDestGrid">${Home.places().map(DestinationCard).join("")}</div>
      </section>
    </div>`;
  },
  init() {
    const root = $(".home");
    applyHeroLang(Home.lang(), firstName());
    mountLiveConditions($("#liveGrid"), $("#liveMeta"), $("#liveTitle"));
    HeroShow.start(root);
    Voice.bind($("#heroMic"), $("#heroPromptInput"));
    root.addEventListener("submit", (e) => {
      const f = e.target;
      if (f.id === "heroQuick") {
        e.preventDefault();
        Home.quickPlan(f);
      } else if (f.id === "heroSearch") {
        e.preventDefault();
        const q = $("#heroSearchInput").value.trim();
        location.hash = "#destinations" + (q ? "?q=" + encodeURIComponent(q) : "");
      } else if (f.id === "heroPrompt") {
        e.preventDefault();
        Home.start();
      } else if (f.id === "tipsAsk") {
        e.preventDefault();
        const input = f.elements.q, q = input.value.trim();
        if (q) askAssistant(q); else input.focus();
      }
    });
    root.addEventListener("click", (e) => {
      const lang = e.target.closest("[data-lang]");
      if (lang) { Home.setLang(lang.dataset.lang); Voice.lang = lang.dataset.lang; return; }
      const region = e.target.closest("[data-region]");
      if (region) {
        Home.region = region.dataset.region;
        $$("[data-region]", root).forEach(b => b.setAttribute("aria-pressed", String(b === region)));
        $("#homeDestGrid").innerHTML = Home.places().map(DestinationCard).join("");
        return;
      }
      const trav = e.target.closest("[data-trav]");
      if (trav) {
        Home.traveller = trav.dataset.trav;
        $$("[data-trav]", root).forEach(b => b.setAttribute("aria-pressed", String(b === trav)));
        return;
      }
      const run = e.target.closest("#teamRun");
      if (run) { if (run.getAttribute("aria-disabled") !== "true") Home.start({ fromTeam: true }); return; }
      const open = e.target.closest("[data-open-trip]");
      if (open) { Trips.setCurrent(open.dataset.openTrip); return; }
      const dest = e.target.closest("[data-dest]");
      if (dest) openDestination(dest.dataset.dest);
    });
    $("#heroPromptInput").addEventListener("input", (e) => e.target.removeAttribute("aria-invalid"));
  }
};

/* ---------------- Hero photo slideshow ---------------- */
const HeroShow = {
  timer: null, i: 0, paused: false, root: null,
  DELAY: 7000,
  slides() { return this.root ? $$(".hero-photo", this.root) : []; },
  load(img) { if (img && img.dataset.src && !img.getAttribute("src")) img.src = img.dataset.src; },
  show(n) {
    const slides = this.slides();
    if (!slides.length) return;
    this.i = (n + slides.length) % slides.length;
    const cur = slides[this.i];
    this.load(cur);
    this.load(slides[(this.i + 1) % slides.length]);   // preload the next one
    slides.forEach(s => s.classList.toggle("is-active", s === cur));
    $$(".slide-dot", this.root).forEach(d => d.setAttribute("aria-pressed", String(Number(d.dataset.goto) === Number(cur.dataset.slide))));
    const place = $("[data-place-text]", this.root);
    if (place) place.textContent = cur.dataset.place;
    $("#heroPlace").dataset.dest = cur.dataset.slideDest || "";
  },
  next() { this.show(this.i + 1); },
  tick() {
    clearTimeout(this.timer);
    if (this.paused || document.hidden) return;
    this.timer = setTimeout(() => { this.next(); this.tick(); }, this.DELAY);
  },
  setPaused(p) {
    this.paused = p;
    const btn = $("#heroPause");
    if (btn) { btn.setAttribute("aria-pressed", String(p)); btn.setAttribute("aria-label", p ? "Play photos" : "Pause photos"); }
    this.root?.classList.toggle("is-paused", p);
    this.tick();
  },
  start(root) {
    this.root = $(".home-hero", root);
    if (!this.root) return;
    this.i = 0;
    // A photo that fails to load leaves the rotation (its dot goes too)
    this.slides().forEach(img => img.addEventListener("error", () => {
      const n = img.dataset.slide;
      $(`.slide-dot[data-goto="${n}"]`, this.root)?.remove();
      const wasActive = img.classList.contains("is-active");
      img.remove();
      const left = this.slides();
      if (wasActive) this.show(Math.min(this.i, left.length - 1));
      else this.i = left.findIndex(s => s.classList.contains("is-active"));
    }));
    $$(".slide-dot", this.root).forEach(d => d.addEventListener("click", () => {
      const idx = this.slides().findIndex(s => s.dataset.slide === d.dataset.goto);
      if (idx >= 0) { this.show(idx); this.tick(); }
    }));
    $("#heroPause").addEventListener("click", () => this.setPaused(!this.paused));
    $("#heroPlace").addEventListener("click", (e) => {
      const id = e.currentTarget.dataset.dest;
      if (id) openDestination(id); else location.hash = "#destinations";
    });
    this.onVis = () => this.tick();
    document.addEventListener("visibilitychange", this.onVis);
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.show(0);
    this.setPaused(reduce);
  },
  stop() {
    clearTimeout(this.timer);
    if (this.onVis) document.removeEventListener("visibilitychange", this.onVis);
    this.onVis = null; this.root = null;
  }
};

/* ---------------- Voice input (browser speech recognition) ---------------- */
const Voice = {
  lang: null, rec: null,
  bind(btn, input) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!btn || !input || !SR) return;            // button stays hidden where speech isn't supported
    btn.hidden = false;
    btn.addEventListener("click", () => {
      if (this.rec) { this.rec.stop(); return; }
      const rec = new SR();
      const ur = (this.lang || Home.lang()) === "ur";
      rec.lang = ur ? "ur-PK" : "en-PK";
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      const before = input.value;
      rec.onresult = (e) => {
        const said = [...e.results].map(r => r[0].transcript).join(" ");
        input.value = (before ? before + " " : "") + said;
        input.removeAttribute("aria-invalid");
      };
      rec.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") toast("Microphone access is blocked. Allow it in your browser to speak your trip.", "warning");
        else if (e.error !== "aborted" && e.error !== "no-speech") toast("Couldn't hear that. Please try again or type it.", "info");
      };
      rec.onend = () => { this.rec = null; btn.classList.remove("is-on"); btn.setAttribute("aria-pressed", "false"); btn.setAttribute("aria-label", "Speak your trip"); input.focus(); };
      this.rec = rec;
      btn.classList.add("is-on"); btn.setAttribute("aria-pressed", "true"); btn.setAttribute("aria-label", "Stop listening");
      try { rec.start(); } catch (err) { rec.onend(); }
    });
  }
};

/* ---------------- Floating help desk ---------------- */
function mountHelpDock() {
  if ($("#helpDock")) return;
  document.body.insertAdjacentHTML("beforeend", HelpDock());
  const bubble = $("#helpBubble");
  let hidden = false;
  try { hidden = sessionStorage.getItem("raahi_help_hidden") === "1"; } catch (e) { }
  if (hidden) bubble.remove();
  else setTimeout(() => bubble.classList.add("show"), 1800);
  $("#helpClose")?.addEventListener("click", () => {
    bubble.remove();
    try { sessionStorage.setItem("raahi_help_hidden", "1"); } catch (e) { }
  });
}

function bindDestCards(root = document) {
  $$("[data-fav]", root).forEach(b => b.addEventListener("click", (e) => {
    e.stopPropagation();
    const u = Auth.currentUser();
    let favs = u.profile.favourites || [];
    favs = favs.includes(b.dataset.fav) ? favs.filter(x => x !== b.dataset.fav) : [...favs, b.dataset.fav];
    Auth.updateUser({ profile: { favourites: favs } });
    b.classList.toggle("on");
    b.setAttribute("aria-pressed", String(b.classList.contains("on")));
    toast(b.classList.contains("on") ? "Added to favourites" : "Removed from favourites", "info");
  }));
  $$("[data-dest]", root).forEach(c => c.addEventListener("click", () => openDestination(c.dataset.dest)));
}

/* Destination detail modal */
function openDestination(id) {
  const d = findDest(id);
  if (!d) return;
  const b = Planner.budget({ destination: d.id, people: 2, days: 4, accommodation: "hotel", transport: "bus" });
  const attr = TTA_DATA.attractions[d.id] || [];
  const body = `
    <div class="trip-plan-img mb-3" style="height:200px;${bg(d.img)}"><span class="fs-4"><i class="fa-solid fa-location-dot text-gold"></i> ${esc(d.name)}, ${esc(d.region)}</span></div>
    <p>${esc(d.desc)}</p>
    <div class="row g-2 small mb-3">
      <div class="col-6 col-md-3"><div class="glass p-2 h-100"><span class="text-muted-2">Best time</span><br><b>${esc(d.bestTime)}</b></div></div>
      <div class="col-6 col-md-3"><div class="glass p-2 h-100"><span class="text-muted-2">Altitude</span><br><b>${esc(d.altitude)}</b></div></div>
      <div class="col-6 col-md-3"><div class="glass p-2 h-100"><span class="text-muted-2">From Islamabad</span><br><b>~${d.distanceKm} km · ${d.roadHours} h</b></div></div>
      <div class="col-6 col-md-3"><div class="glass p-2 h-100"><span class="text-muted-2">Est. per person*</span><br><b class="text-gold">${fmtPKR(b.perPersonLow)} – ${fmtPKR(b.perPersonHigh).replace("PKR ", "")}</b></div></div>
    </div>
    <h6 class="fw-bold">Top places</h6>
    <div class="row g-2">${attr.map(a => `<div class="col-md-6"><div class="mini-hotel">${img(a.img, a.name)}<div><b>${esc(a.name)}</b><br><small class="text-muted-2">${esc(a.desc)}</small></div></div></div>`).join("")}</div>
    <p class="estimate-note mt-3 mb-0">*Estimate for 2 people, 4 days, hotel stay, bus travel. Weather: ${esc(d.weather)}</p>`;
  modal.open(`<i class="fa-solid fa-map-location-dot text-gold me-2"></i>${esc(d.name)}`, body,
    `<button class="btn btn-glass" data-bs-dismiss="modal">Close</button>
     <button class="btn btn-glass" id="mdPlan"><i class="fa-solid fa-calendar-plus me-1"></i>Plan manually</button>
     <button class="btn btn-gold" id="mdAsk"><i class="fa-solid fa-robot me-1"></i>Plan with AI</button>`);
  $("#mdPlan").onclick = () => { modal.close(); location.hash = "#plan?dest=" + d.id; };
  $("#mdAsk").onclick = () => { modal.close(); askAI(d.name); };
}

function askAI(text) {
  Chat.load();
  location.hash = "#assistant";
  setTimeout(() => {
    if (Chat.state.done || Chat.state.step > 0) Chat.send(`change destination to ${text}`);
    else Chat.send(text);
  }, 900);
}

/* Open the full assistant and ask it a free-text question */
function askAssistant(text) {
  Chat.load();
  location.hash = "#assistant";
  setTimeout(() => Chat.send(text), 900);
}

/* =========================================================
   AI ASSISTANT (full page)
   ========================================================= */
function aiTripPanel() {
  const t = currentTrip();
  const prompts = ["Plan a 5-day Skardu trip for 4 friends, budget 40k each", "Hunza mein is hafte mausam kaisa hai?", "Make a packing list for my trip", "Find cheaper stays for my trip", "Family trip with kids and grandparents — where should we go?"];
  return `<div id="answersPanel"><div class="glass p-3 mb-3">
    <div class="card-title-row"><h6><i class="fa-solid fa-suitcase text-gold me-2"></i>Current plan</h6>${t && t.budget ? `<a href="#itinerary" class="small">Open</a>` : ""}</div>
    ${t && t.budget ? `
      <div class="trip-plan-img" style="height:100px;${bg(findDest(t.destination)?.img)}"><span><i class="fa-solid fa-location-dot text-gold"></i> ${esc(t.destName)}</span></div>
      <ul class="trip-plan-list small">
        <li><i class="fa-solid fa-users"></i>${t.people} traveller(s) · ${t.days} days${t.startDate ? " · " + t.startDate : ""}</li>
        <li><i class="fa-solid ${t.budget.transportUsed.icon}"></i>${esc(t.budget.transportUsed.label)}</li>
        <li><i class="fa-solid fa-bed"></i>${esc(t.budget.accUsed.name)}</li>
        <li><i class="fa-solid fa-wallet"></i><span class="text-gold">${fmtPKR(t.budget.low)} – ${fmtPKR(t.budget.high).replace("PKR ", "")}</span></li>
      </ul>` : `<p class="small text-muted-2 mb-0">No plan yet — tell the assistant where you'd like to go. Your plan will appear here and on your dashboard instantly.</p>`}
  </div>
  <div class="glass p-3">
    <h6 class="fw-bold"><i class="fa-solid fa-lightbulb text-gold me-2"></i>Try asking</h6>
    ${prompts.map(p => `<button class="chip d-block w-100 text-start mb-2" data-ask="${esc(p)}">${esc(p)}</button>`).join("")}
    <p class="estimate-note mb-0 mt-2"><i class="fa-solid fa-camera me-1"></i>Tip: attach a photo of a place and ask “where is this?”</p>
  </div></div>`;
}

function answersPanel() {
  if (Backend.ai) return aiTripPanel();
  Chat.load();
  const a = Chat.state.answers;
  const rows = [["destination", "fa-location-dot", "Destination"], ["people", "fa-users", "Travellers"], ["days", "fa-calendar-days", "Days"], ["startDate", "fa-calendar-check", "Start date"], ["transport", "fa-bus", "Transport"], ["accommodation", "fa-hotel", "Stay"], ["budgetPP", "fa-wallet", "Budget"], ["activities", "fa-person-hiking", "Activities"], ["health", "fa-heart-pulse", "Health needs"], ["diet", "fa-utensils", "Diet"]];
  const filled = rows.filter(r => a[r[0]] !== undefined).length;
  return `<div class="glass p-3" id="answersPanel">
    <div class="card-title-row"><h6><i class="fa-solid fa-clipboard-list text-gold me-2"></i>What I know so far</h6><small class="text-muted-2">${filled}/${rows.length}</small></div>
    <div class="progress mb-3"><div class="progress-bar" style="width:${filled / rows.length * 100}%"></div></div>
    ${rows.map(([k, ic, lb]) => `
      <div class="d-flex align-items-center gap-2 py-2 border-bottom border-secondary-subtle small">
        <i class="fa-solid ${ic} text-sky" style="width:18px"></i><span class="text-muted-2" style="width:92px">${lb}</span>
        <span class="flex-grow-1 ${a[k] === undefined ? "text-muted-2" : ""}">${a[k] === undefined ? "—" : esc(Chat.label(k, a[k]))}</span>
        ${a[k] !== undefined ? `<button class="btn btn-glass btn-xs" data-change="${k}" title="Change"><i class="fa-solid fa-pen"></i></button>` : ""}
      </div>`).join("")}
    <p class="estimate-note mt-3 mb-0"><i class="fa-solid fa-circle-info me-1"></i>Tip: type “change days to 7”, or use the edit button next to any answer.</p>
  </div>`;
}

routes.assistant = {
  html() {
    return `
    <div class="d-flex align-items-center gap-3 mb-3">
      <span class="page-head-ico">${svgIcon("message", { size: 24 })}</span>
      <div><h3 class="fw-bold mb-0">Ask Raahi</h3><small class="text-muted-2"><span class="online-dot"></span>Your AI travel assistant, available 24/7</small>
        <div class="mt-1">${Backend.ai ? `<span class="badge bg-gold-soft"><i class="fa-solid fa-bolt me-1"></i>Real AI agent · live web search · Urdu / English</span>` : `<span class="badge bg-secondary" title="Run backend/app.py with an ANTHROPIC_API_KEY to enable the real AI agent">Offline demo assistant</span>`}</div></div>
    </div>
    <div class="row g-4">
      <div class="col-lg-8"><div class="glass p-2" id="fullChat" style="height:calc(100vh - 210px);min-height:480px"></div></div>
      <div class="col-lg-4">${answersPanel()}</div>
    </div>`;
  },
  init() {
    Chat.mount($("#fullChat"));
    $("#fullChat .chat-box").style.height = "100%";
    $("#fullChat .chat-messages").style.maxHeight = "none";
    const refresh = () => { const p = $("#answersPanel"); if (p) { p.outerHTML = answersPanel(); bindChange(); } };
    const bindChange = () => {
      $$("[data-change]").forEach(b => b.onclick = () => Chat.send(`change ${b.dataset.change === "budgetPP" ? "budget" : b.dataset.change}`));
      $$("[data-ask]").forEach(b => b.onclick = () => Chat.send(b.dataset.ask));
    };
    if (window._assistantRefresh) document.removeEventListener("trip:updated", window._assistantRefresh);
    window._assistantRefresh = refresh;
    document.addEventListener("trip:updated", refresh);
    bindChange();
    // Refresh the side panel whenever a message is added
    const obs = new MutationObserver(refresh);
    obs.observe($("#chatMessages"), { childList: true });
  }
};

/* =========================================================
   PLAN NEW TRIP (manual planner) — also used for editing
   ========================================================= */
routes.plan = {
  html(p) {
    const editing = p.id ? Trips.get(p.id) : null;
    const activities = (p.activities || "").split(",").filter(id => TTA_DATA.interests.some(i => i.id === id));
    const known = (list, id) => (list.some(x => x.id === id) ? id : "");
    const t = editing || { destination: p.dest || "", people: 2, days: Number(p.days) || 4, transport: known(TTA_DATA.transportModes, p.transport), accommodation: known(TTA_DATA.accommodationTypes, p.acc) || "hotel", budgetPP: Number(p.budget) || "", activities, health: "", diet: "", startDate: "" };
    const opt = (list, val) => list.map(x => `<option value="${x.id}" ${x.id === val ? "selected" : ""}>${esc(x.label || x.name)}</option>`).join("");
    return `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div><h3 class="fw-bold mb-0">${editing ? "Edit Trip" : "Plan New Trip"}</h3><small class="text-muted-2">${editing ? "Update your preferences — budget and itinerary recalculate automatically." : "Fill in your preferences or let the AI ask you step by step."}</small></div>
      ${editing ? "" : `<a href="#assistant" class="btn btn-glass"><i class="fa-solid fa-robot me-1"></i> Plan with AI instead</a>`}
    </div>
    <div class="row g-4">
      <div class="col-lg-7">
        <form class="glass p-4" id="planForm" novalidate>
          <input type="hidden" name="id" value="${editing ? editing.id : ""}">
          <div class="row g-3">
            <div class="col-md-6"><label class="form-label">Destination *</label>
              <select class="form-select" name="destination" required><option value="">Select destination</option>${opt(TTA_DATA.destinations, t.destination)}</select></div>
            <div class="col-md-6"><label class="form-label">Start date</label>
              <input type="date" class="form-control" name="startDate" value="${t.startDate || ""}" min="${new Date().toISOString().slice(0, 10)}"></div>
            <div class="col-6 col-md-3"><label class="form-label">Travellers *</label>
              <input type="number" class="form-control" name="people" min="1" max="60" value="${t.people}" required></div>
            <div class="col-6 col-md-3"><label class="form-label">Days *</label>
              <input type="number" class="form-control" name="days" min="1" max="30" value="${t.days}" required></div>
            <div class="col-md-6"><label class="form-label">Budget per person (PKR)</label>
              <input type="number" class="form-control" name="budgetPP" min="0" step="1000" value="${t.budgetPP || ""}" placeholder="e.g. 40000"></div>
            <div class="col-md-6"><label class="form-label">Transportation</label>
              <select class="form-select" name="transport"><option value="">Recommend for me</option>${opt(TTA_DATA.transportModes, t.transport)}</select></div>
            <div class="col-md-6"><label class="form-label">Accommodation</label>
              <select class="form-select" name="accommodation">${opt(TTA_DATA.accommodationTypes, t.accommodation)}</select></div>
            <div class="col-12"><label class="form-label">Activities you enjoy</label>
              <div class="check-grid">${TTA_DATA.interests.map(i => `<label class="check-pill"><input type="checkbox" name="activities" value="${i.id}" ${t.activities.includes(i.id) ? "checked" : ""}><span><i class="fa-solid ${i.icon}"></i>${i.label}</span></label>`).join("")}</div></div>
            <div class="col-md-6"><label class="form-label">Health requirements / special needs</label>
              <input class="form-control" name="health" value="${esc(t.health)}" placeholder="e.g. asthma, kids, elderly"></div>
            <div class="col-md-6"><label class="form-label">Dietary preferences / allergies</label>
              <input class="form-control" name="diet" value="${esc(t.diet)}" placeholder="e.g. vegetarian, nut allergy"></div>
          </div>
          <div class="invalid-msg mt-2" id="planErr"></div>
          <div class="d-flex gap-2 mt-3">
            <button class="btn btn-gold px-4" type="submit"><i class="fa-solid fa-wand-magic-sparkles me-1"></i>${editing ? "Save Changes" : "Generate My Plan"}</button>
            ${editing ? `<a href="#trips" class="btn btn-glass">Cancel</a>` : ""}
          </div>
        </form>
      </div>
      <div class="col-lg-5"><div id="planPreview"></div></div>
    </div>`;
  },
  init() {
    const f = $("#planForm");
    const read = () => {
      const fd = new FormData(f);
      return {
        id: fd.get("id") || undefined, destination: fd.get("destination"), startDate: fd.get("startDate"),
        people: +fd.get("people"), days: +fd.get("days"), budgetPP: +fd.get("budgetPP") || 0,
        transport: fd.get("transport"), accommodation: fd.get("accommodation"),
        activities: fd.getAll("activities"), health: fd.get("health").trim(), diet: fd.get("diet").trim()
      };
    };
    const preview = () => {
      const p = read();
      const box = $("#planPreview");
      if (!p.destination) { box.innerHTML = emptyState("fa-map-location-dot", "Choose a destination", "Your live budget estimate will appear here."); return; }
      const d = findDest(p.destination);
      if (p.transport === "airplane" && !d.flight.available) p.transport = "";
      const b = Planner.budget({ ...p, people: Math.max(1, p.people || 1), days: Math.max(1, p.days || 1) });
      box.innerHTML = `<div class="glass p-3">
        <div class="trip-plan-img" style="${bg(d.img)}"><span><i class="fa-solid fa-location-dot text-gold"></i> ${esc(d.name)}</span></div>
        <div class="total-banner mb-3"><small class="text-muted-2">Estimated Total Budget</small><div class="big">${fmtPKR(b.low)} – ${fmtPKR(b.high).replace("PKR ", "")}</div>
          <small>≈ ${fmtPKR(b.perPersonLow)} – ${fmtPKR(b.perPersonHigh)} per person · ${fmtPKR(b.daily)} / day</small></div>
        ${b.verdict ? `<p class="small ${b.verdict.ok ? "text-success-2" : "text-warning-2"}"><i class="fa-solid ${b.verdict.ok ? "fa-circle-check" : "fa-triangle-exclamation"} me-1"></i>${esc(b.verdict.text)}</p>` : ""}
        ${b.breakdown.map(x => `<div class="d-flex justify-content-between small py-1"><span><i class="fa-solid ${x.icon} me-2" style="color:${x.color}"></i>${x.key}</span><b>${fmtPKR(x.value)}</b></div>`).join("")}
        <p class="estimate-note mt-2 mb-0">${p.transport === "" ? `Recommended transport: <b>${esc(b.transportUsed.label)}</b>. ` : ""}All prices are estimates.</p></div>`;
    };
    f.addEventListener("input", preview);
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const p = read();
      const err = $("#planErr");
      if (!p.destination) return err.textContent = "Please select a destination.";
      if (!(p.people >= 1 && p.people <= 60)) return err.textContent = "Travellers must be between 1 and 60.";
      if (!(p.days >= 1 && p.days <= 30)) return err.textContent = "Days must be between 1 and 30.";
      const d = findDest(p.destination);
      if (p.transport === "airplane" && !d.flight.available) return err.textContent = `No regular flights to ${d.name}. Please choose road transport.`;
      const old = p.id ? Trips.get(p.id) : null;
      let trip;
      if (old) {
        trip = rebuild(old, { ...p, hotel: old.destination === p.destination && old.accommodation === p.accommodation ? old.hotel : "" });
        trip.status = old.status;
      } else trip = Planner.build({ ...p, status: "Upcoming" });
      Trips.save(trip);
      Trips.setCurrent(trip.id);
      refreshChrome();
      toast(old ? "Trip updated." : `Your ${d.name} plan is ready.`, "success");
      location.hash = "#itinerary";
    });
    preview();
  }
};

/* =========================================================
   DESTINATIONS + personalised suggestions
   ========================================================= */
routes.destinations = {
  html(p) {
    const q = (p.q || "").toLowerCase();
    const list = TTA_DATA.destinations.filter(d => !q || (d.name + d.region + d.desc + d.tagline).toLowerCase().includes(q));
    const t = currentTrip();
    const selDest = p.dest || t?.destination || "skardu";
    return `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div><h3 class="fw-bold mb-0">Destinations</h3><small class="text-muted-2">Discover Pakistan's most beautiful places</small></div>
      <form class="input-icon" id="destSearch" style="min-width:260px"><i class="fa-solid fa-magnifying-glass"></i><input class="form-control" type="search" value="${esc(p.q || "")}" placeholder="Search destinations"></form>
    </div>
    ${list.length ? `<div class="row g-3 mb-5">${list.map(d => `<div class="col-sm-6 col-xl-4">${destCard(d)}<p class="small text-muted-2 mt-2 mb-0 px-1">${esc(d.desc)}</p></div>`).join("")}</div>`
        : emptyState("fa-magnifying-glass-location", "No destinations found", `We couldn't find “${esc(p.q)}”. Try Skardu, Hunza or Swat.`, `<a href="#destinations" class="btn btn-gradient">Show all</a>`)}

    <h5 class="section-title"><i class="fa-solid fa-wand-magic-sparkles"></i> Personalised suggestions</h5>
    <div class="glass p-3 mb-3">
      <div class="row g-2 align-items-center">
        <div class="col-md-4"><select class="form-select" id="sugDest">${TTA_DATA.destinations.map(d => `<option value="${d.id}" ${d.id === selDest ? "selected" : ""}>${d.name}</option>`).join("")}</select></div>
        <div class="col-md-8"><div class="check-grid" id="sugInterests">${TTA_DATA.interests.map(i => `<label class="check-pill"><input type="checkbox" value="${i.id}" ${(t?.activities || Auth.currentUser().profile.interests || []).includes(i.id) ? "checked" : ""}><span><i class="fa-solid ${i.icon}"></i>${i.label}</span></label>`).join("")}</div></div>
      </div>
    </div>
    <div class="row g-3" id="sugList"></div>`;
  },
  init() {
    $("#destSearch").addEventListener("submit", (e) => { e.preventDefault(); location.hash = "#destinations?q=" + encodeURIComponent($("input", e.target).value.trim()); });
    bindDestCards();
    const draw = () => {
      const dest = $("#sugDest").value;
      const ints = $$("#sugInterests input:checked").map(i => i.value);
      const list = Planner.suggestions(dest, ints);
      $("#sugList").innerHTML = list.map(a => {
        const match = a.tags.filter(t => ints.includes(t)).length;
        return `<div class="col-sm-6 col-lg-4"><div class="glass item-card">
          <div class="thumb">${img(a.img, a.name)}${match ? `<span class="tag badge bg-success">${match} match${match > 1 ? "es" : ""}</span>` : ""}</div>
          <div class="body"><h6 class="fw-semibold mb-1">${esc(a.name)}</h6><p class="small text-muted-2 mb-2">${esc(a.desc)}</p>
          <div class="mb-2">${a.tags.map(t => `<span class="facility">${t}</span>`).join("")}</div>
          <div class="d-flex justify-content-between align-items-center mt-auto"><span class="text-gold small fw-semibold">${a.cost ? "≈ " + fmtPKR(a.cost) + "/person" : "Free"}</span>
          <small class="text-muted-2"><i class="fa-solid fa-location-dot"></i> ${esc(findDest(dest).name)}</small></div></div></div></div>`;
      }).join("");
    };
    $("#sugDest").addEventListener("change", draw);
    $("#sugInterests").addEventListener("change", draw);
    draw();
  }
};

/* =========================================================
   HOTELS & HOSTELS
   ========================================================= */
routes.hotels = {
  html(p) {
    const t = currentTrip();
    const dest = p.dest || t?.destination || "skardu";
    const type = p.type ?? (t && t.destination === dest ? t.accommodation : "");
    return `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div><h3 class="fw-bold mb-0">Hotels & Hostels</h3><small class="text-muted-2">Compare and select accommodation for your trip</small></div>
      <div class="d-flex gap-2">
        <select class="form-select" id="hDest">${TTA_DATA.destinations.map(d => `<option value="${d.id}" ${d.id === dest ? "selected" : ""}>${d.name}</option>`).join("")}</select>
        <select class="form-select" id="hSort"><option value="rating">Top rated</option><option value="low">Price: low → high</option><option value="high">Price: high → low</option></select>
      </div>
    </div>
    <div class="notice notice-warn small mb-3">
      <i class="fa-solid fa-triangle-exclamation me-1" aria-hidden="true"></i> <b>Sample listings.</b> These are demo accommodations with estimated prices — not verified availability. Real availability will come from booking partners via the backend.</div>
    <div class="filter-bar" id="hTypes">
      <button class="chip ${!type ? "active" : ""}" data-type="">All</button>
      ${TTA_DATA.accommodationTypes.map(a => `<button class="chip ${type === a.id ? "active" : ""}" data-type="${a.id}"><i class="fa-solid ${a.icon}"></i> ${a.label}</button>`).join("")}
      <button class="btn btn-gold btn-sm ms-auto" id="compareBtn" disabled><i class="fa-solid fa-code-compare me-1"></i>Compare (<span id="cmpN">0</span>)</button>
    </div>
    <div class="row g-3" id="hList"></div>`;
  },
  init(p) {
    let type = $("#hTypes .chip.active")?.dataset.type || "";
    const cmp = new Set();
    const draw = () => {
      const dest = $("#hDest").value;
      const t = currentTrip();
      const people = t && t.destination === dest ? t.people : 2;
      let list = Planner.accommodations(dest, type || null);
      const s = $("#hSort").value;
      list.sort((a, b) => s === "low" ? a.price - b.price : s === "high" ? b.price - a.price : b.rating - a.rating);
      $("#hList").innerHTML = list.map(h => {
        const units = Planner.unitsNeeded(h, people);
        const selected = t && t.hotel === h.id;
        return `<div class="col-md-6 col-xl-4"><div class="glass item-card ${selected ? "selected" : ""}">
          <div class="thumb">${img(h.img, h.name)}<span class="tag sample-badge">Sample listing</span>
            ${selected ? `<span class="badge bg-warning text-dark position-absolute" style="top:10px;right:10px"><i class="fa-solid fa-check"></i> Selected</span>` : ""}</div>
          <div class="body">
            <div class="d-flex justify-content-between"><h6 class="fw-semibold mb-0">${esc(h.name)}</h6><span class="rating"><i class="fa-solid fa-star"></i> ${h.rating}</span></div>
            <small class="text-muted-2 mb-2"><i class="fa-solid fa-location-dot"></i> ${esc(h.location)} · <span class="text-capitalize">${h.type === "guesthouse" ? "Guest House" : h.type}</span></small>
            <div class="mb-2">${h.facilities.map(f => `<span class="facility">${esc(f)}</span>`).join("")}</div>
            <div class="small text-muted-2 mb-2"><i class="fa-solid fa-user-group"></i> ${h.perBed ? "Per bed (1 guest)" : `Up to ${h.guests} guests / room`} · ${units} ${h.perBed ? "bed(s)" : "room(s)"} for ${people}</div>
            <div class="d-flex justify-content-between align-items-end mt-auto">
              <div><span class="text-gold fw-bold fs-5">${fmtPKR(h.price)}</span><small class="text-muted-2">/${h.perBed ? "bed" : "night"}</small><br><small class="estimate-note">Estimated price</small></div>
              <div class="form-check"><input class="form-check-input" type="checkbox" data-cmp="${h.id}" id="c${h.id}" ${cmp.has(h.id) ? "checked" : ""}><label class="form-check-label small" for="c${h.id}">Compare</label></div>
            </div>
            <div class="d-flex gap-2 mt-3">
              <button class="btn btn-glass btn-sm flex-fill" data-detail="${h.id}">View Details</button>
              <button class="btn btn-gold btn-sm flex-fill" data-book="${h.id}">Book Now</button>
            </div>
          </div></div></div>`;
      }).join("") || `<div class="col-12">${emptyState("fa-bed", "No listings", "Try another accommodation type.")}</div>`;
    };
    const find = (id) => Planner.accommodations($("#hDest").value).find(h => h.id === id);

    $("#hDest").addEventListener("change", () => { cmp.clear(); updCmp(); draw(); });
    $("#hSort").addEventListener("change", draw);
    $("#hTypes").addEventListener("click", (e) => {
      const c = e.target.closest("[data-type]"); if (!c) return;
      $$("#hTypes .chip").forEach(x => x.classList.remove("active")); c.classList.add("active");
      type = c.dataset.type; draw();
    });
    const updCmp = () => { $("#cmpN").textContent = cmp.size; $("#compareBtn").disabled = cmp.size < 2; };
    $("#hList").addEventListener("change", (e) => {
      const id = e.target.dataset.cmp; if (!id) return;
      if (e.target.checked) { if (cmp.size >= 3) { e.target.checked = false; toast("You can compare up to 3 listings.", "warning"); return; } cmp.add(id); } else cmp.delete(id);
      updCmp();
    });
    $("#hList").addEventListener("click", (e) => {
      const det = e.target.closest("[data-detail]"), bk = e.target.closest("[data-book]");
      if (det) showHotel(find(det.dataset.detail));
      if (bk) bookHotel(find(bk.dataset.book), draw);
    });
    $("#compareBtn").addEventListener("click", () => {
      const items = [...cmp].map(find);
      const row = (label, fn) => `<tr><th>${label}</th>${items.map(h => `<td>${fn(h)}</td>`).join("")}</tr>`;
      modal.open('<i class="fa-solid fa-code-compare text-gold me-2"></i>Compare accommodation', `
        <div class="table-responsive"><table class="table table-dark-glass align-middle">
        <thead><tr><th></th>${items.map(h => `<th class="text-ink">${esc(h.name)}</th>`).join("")}</tr></thead><tbody>
        ${row("Photo", h => `<div style="width:130px;height:80px">${img(h.img, h.name, "w-100 h-100 object-fit-cover rounded")}</div>`)}
        ${row("Type", h => h.type)}
        ${row("Price", h => `<b class="text-gold">${fmtPKR(h.price)}</b>/${h.perBed ? "bed" : "night"}`)}
        ${row("Rating", h => `${h.rating} / 5`)}
        ${row("Guests", h => h.perBed ? "1 per bed" : `Up to ${h.guests}/room`)}
        ${row("Facilities", h => h.facilities.join(", "))}
        ${row("", h => `<button class="btn btn-gold btn-sm" data-pick="${h.id}">Select</button>`)}
        </tbody></table></div><p class="estimate-note mb-0">Sample listings with estimated prices.</p>`);
      $$("[data-pick]").forEach(b => b.onclick = () => { modal.close(); bookHotel(find(b.dataset.pick), draw, true); });
    });
    draw();
  }
};

function showHotel(h) {
  modal.open(`<i class="fa-solid fa-hotel text-gold me-2"></i>${esc(h.name)}`, `
    <div class="trip-plan-img mb-3" style="height:220px;${bg(h.img)}"><span class="sample-badge">Sample listing</span></div>
    <div class="row g-3">
      <div class="col-md-7">
        <p class="mb-1"><i class="fa-solid fa-location-dot text-sky me-1"></i>${esc(h.location)}</p>
        <p class="rating mb-2"><i class="fa-solid fa-star"></i> ${h.rating} / 5 · <span class="text-capitalize text-ink">${h.type}</span></p>
        <h6 class="fw-bold mt-3">Facilities</h6>
        <div>${h.facilities.map(f => `<span class="facility">${esc(f)}</span>`).join("")}</div>
        <h6 class="fw-bold mt-3">Policies (typical)</h6>
        <ul class="small text-muted-2"><li>Check-in 2:00 PM · Check-out 12:00 PM</li><li>CNIC required for all guests</li><li>Advance payment may be required in peak season</li></ul>
      </div>
      <div class="col-md-5"><div class="glass p-3">
        <div class="text-gold fw-bold fs-4">${fmtPKR(h.price)}</div><small class="text-muted-2">per ${h.perBed ? "bed" : "night"} · estimate</small>
        <hr class="border-secondary"><small>${h.perBed ? "Dorm bed for 1 guest" : `Room fits up to ${h.guests} guests`}</small>
      </div></div>
    </div>
    <p class="estimate-note mt-3 mb-0">This is a demo listing. Availability and prices are not verified.</p>`,
    `<button class="btn btn-glass" data-bs-dismiss="modal">Close</button><button class="btn btn-gold" id="mdBook">Book Now</button>`);
  $("#mdBook").onclick = () => { modal.close(); bookHotel(h, () => render()); };
}

function bookHotel(h, after, silentModal) {
  let t = currentTrip();
  if (!t || t.destination !== h.destId) {
    // Create a quick trip for this destination if none matches
    t = Planner.build({ destination: h.destId, people: t?.people || 2, days: t?.days || 4, accommodation: h.type, hotel: h.id, status: "Upcoming" });
    toast(`Started a new ${findDest(h.destId).name} trip with this stay.`, "info");
  }
  t = rebuild(t, { hotel: h.id, accommodation: h.type });
  const nights = Math.max(1, t.days - 1);
  const units = Planner.unitsNeeded(h, t.people);
  t.bookings = (t.bookings || []).filter(b => b.kind !== "Accommodation");
  t.bookings.push({ kind: "Accommodation", name: h.name, detail: `${units} ${h.perBed ? "bed(s)" : "room(s)"} × ${nights} night(s)`, amount: h.price * units * nights, status: "Requested (demo)", at: new Date().toISOString() });
  if (t.status === "Planning") t.status = "Upcoming";
  Trips.save(t);
  Trips.setCurrent(t.id);
  refreshChrome();
  toast(`Booking request recorded for ${h.name} (demo — not confirmed).`, "success");
  after && after();
}

/* =========================================================
   TRAVEL GUIDE (transport + tips)
   ========================================================= */
routes.guide = {
  html(p) {
    const t = currentTrip();
    const dest = p.dest || t?.destination || "skardu";
    const d = findDest(dest);
    const people = t && t.destination === dest ? t.people : 2;
    const budgetPP = t && t.destination === dest ? t.budgetPP : 0;
    const opts = Planner.transportOptions(dest, people);
    const rec = Planner.recommendTransport(dest, people, budgetPP);
    return `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div><h3 class="fw-bold mb-0">Travel Guide</h3><small class="text-muted-2">Transport recommendations, tips and destination info</small></div>
      <label class="visually-hidden" for="gDest">Destination</label>
      <select class="form-select" style="max-width:220px" id="gDest">${TTA_DATA.destinations.map(x => `<option value="${x.id}" ${x.id === dest ? "selected" : ""}>${x.name}</option>`).join("")}</select>
    </div>
    <section class="r-card mb-4" id="roads" aria-labelledby="roadsTitle">
      <div class="card-head mb-3"><h2 class="card-h" id="roadsTitle">Roads & weather</h2><span id="roadsMeta"></span></div>
      <div class="live-grid on-light" id="roadsGrid"></div>
      <p class="estimate-note mt-3 mb-0">Mountain roads change fast. Confirm with local police or your hotel before you drive.</p>
    </section>
    <h5 class="section-title"><i class="fa-solid fa-bus"></i> Getting to ${esc(d.name)} <small class="text-muted-2 fw-normal fs-6">for ${people} traveller(s), round trip from Islamabad (~${d.distanceKm} km)</small></h5>
    <div class="row g-3 mb-4">${opts.map(o => `
      <div class="col-sm-6 col-xl-3"><div class="glass p-3 h-100 ${o.id === rec.id ? "item-card selected" : ""}" style="${o.unavailable ? "opacity:.55" : ""}">
        ${o.id === rec.id ? `<span class="badge bg-warning text-dark mb-2"><i class="fa-solid fa-star"></i> Recommended</span>` : ""}
        ${t && t.transport === o.id && t.destination === dest ? `<span class="badge bg-success mb-2 ms-1">In your trip</span>` : ""}
        <div class="d-flex align-items-center gap-2 mb-2"><i class="fa-solid ${o.icon} fs-4 text-sky"></i><h6 class="mb-0 fw-semibold">${esc(o.label)}</h6></div>
        <div class="text-gold fw-bold fs-5">${o.unavailable ? "Not available" : fmtPKR(o.cost)}</div>
        <small class="text-muted-2 d-block mb-2"><i class="fa-regular fa-clock"></i> ${o.duration}</small>
        <p class="small mb-2">${esc(o.info)}</p>
        ${!o.unavailable && t && t.destination === dest ? `<button class="btn btn-glass btn-xs" data-use-transport="${o.id}">Use for my trip</button>` : ""}
      </div></div>`).join("")}
    </div>
    <p class="estimate-note">Recommendation is based on your group size, budget and distance. Costs are estimates; check operators for current fares.</p>

    <div class="row g-4 mt-1">
      <div class="col-lg-6"><div class="glass p-3 h-100">
        <h6 class="fw-bold"><i class="fa-regular fa-lightbulb text-gold me-2"></i>Smart travel tips</h6>
        <ul class="tip-list">${TTA_DATA.travelTips.map(x => `<li><i class="fa-solid fa-circle-check"></i>${esc(x)}</li>`).join("")}</ul></div></div>
      <div class="col-lg-6"><div class="glass p-3 h-100">
        <h6 class="fw-bold"><i class="fa-solid fa-cloud-sun text-gold me-2"></i>Best time to visit</h6>
        <div class="table-responsive"><table class="table table-dark-glass table-sm small mb-0"><thead><tr><th>Destination</th><th>Best time</th><th>Altitude</th></tr></thead>
        <tbody>${TTA_DATA.destinations.map(x => `<tr><td>${x.name}</td><td>${x.bestTime}</td><td>${x.altitude}</td></tr>`).join("")}</tbody></table></div></div></div>
    </div>`;
  },
  init() {
    mountLiveConditions($("#roadsGrid"), $("#roadsMeta"));
    $("#gDest").addEventListener("change", (e) => location.hash = "#guide?dest=" + e.target.value);
    $$("[data-use-transport]").forEach(b => b.onclick = () => {
      const t = rebuild(currentTrip(), { transport: b.dataset.useTransport });
      persistTrip(t);
      toast("Transport updated — budget recalculated.", "success");
      render();
    });
  }
};

/* =========================================================
   FOOD GUIDE
   ========================================================= */
routes.food = {
  html(p) {
    const t = currentTrip();
    const dest = p.dest || t?.destination || "skardu";
    const diet = (t?.diet || Auth.currentUser().profile.diet || "").toLowerCase();
    const f = (k) => diet.includes(k) ? "checked" : "";
    return `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div><h3 class="fw-bold mb-0">Food Guide</h3><small class="text-muted-2">Local dishes and places to eat</small></div>
      <select class="form-select" style="max-width:220px" id="fDest">${TTA_DATA.destinations.map(x => `<option value="${x.id}" ${x.id === dest ? "selected" : ""}>${x.name}</option>`).join("")}</select>
    </div>
    <div class="glass p-3 mb-3 d-flex flex-wrap gap-3 align-items-center" id="dietFilters">
      <span class="small text-muted-2"><i class="fa-solid fa-filter me-1"></i>Dietary filters:</span>
      <label class="check-pill"><input type="checkbox" value="veg" ${f("veg")}><span><i class="fa-solid fa-leaf"></i>Vegetarian</span></label>
      <label class="check-pill"><input type="checkbox" value="nut" ${f("nut")}><span><i class="fa-solid fa-ban"></i>No nuts</span></label>
      <label class="check-pill"><input type="checkbox" value="gluten" ${f("gluten")}><span><i class="fa-solid fa-wheat-awn-circle-exclamation"></i>Gluten-free</span></label>
      <label class="check-pill"><input type="checkbox" value="fish" ${f("fish")}><span><i class="fa-solid fa-fish"></i>No fish</span></label>
    </div>
    <div class="row g-3 mb-4" id="foodList"></div>
    <div class="glass p-3"><h6 class="fw-bold"><i class="fa-solid fa-store text-gold me-2"></i>Recommended local food places</h6><ul class="mb-0" id="restList"></ul>
    <p class="estimate-note mt-2 mb-0">Prices are estimated per serving. Always tell restaurants about allergies — dishes may contain traces of allergens.</p></div>`;
  },
  init() {
    const draw = () => {
      const dest = $("#fDest").value;
      const fl = $$("#dietFilters input:checked").map(i => i.value);
      const all = TTA_DATA.foods[dest] || TTA_DATA.foods.default;
      const ok = (x) => !(fl.includes("veg") && (x.tags.includes("meat") || x.tags.includes("fish"))) && !(fl.includes("nut") && x.tags.includes("nuts")) && !(fl.includes("gluten") && x.tags.includes("gluten")) && !(fl.includes("fish") && x.tags.includes("fish"));
      const list = all.filter(ok);
      $("#foodList").innerHTML = list.length ? list.map(x => `
        <div class="col-sm-6 col-lg-4"><div class="glass item-card">
          <div class="thumb">${img(x.img, x.name)}</div>
          <div class="body"><div class="d-flex justify-content-between"><h6 class="fw-semibold">${esc(x.name)}</h6><span class="text-gold small fw-semibold">~${fmtPKR(x.price)}</span></div>
          <p class="small text-muted-2 mb-2">${esc(x.desc)}</p><div class="mt-auto">${x.tags.map(t => `<span class="facility">${t}</span>`).join("")}</div></div></div></div>`).join("")
        : `<div class="col-12">${emptyState("fa-bowl-food", "No dishes match these filters", "Try removing a filter — or ask restaurants for custom options.")}</div>`;
      $("#restList").innerHTML = (TTA_DATA.restaurants[dest] || []).map(r => `<li class="py-1">${esc(r)}</li>`).join("");
    };
    $("#fDest").addEventListener("change", draw);
    $("#dietFilters").addEventListener("change", draw);
    draw();
  }
};

/* =========================================================
   HEALTH SUPPORT
   ========================================================= */
routes.health = {
  html() {
    const t = currentTrip();
    const d = findDest(t?.destination || "skardu");
    const u = Auth.currentUser();
    const healthText = t?.health || u.profile.health || "";
    const checks = Store.get(userKey("healthChecks"), []);
    return `
    <div class="mb-3"><h3 class="fw-bold mb-0">Health Support</h3><small class="text-muted-2">Stay safe and healthy on your journey${t ? ` to ${esc(d.name)}` : ""}</small></div>
    <div class="disclaimer mb-4"><i class="fa-solid fa-user-doctor me-2"></i>The Travel Agency provides general travel-health guidance only — never a medical diagnosis. For any medical condition, please consult a qualified doctor. In an emergency call <b>1122</b>.</div>
    <div class="row g-4">
      <div class="col-lg-6">
        <div class="glass p-3 mb-4">
          <h6 class="fw-bold"><i class="fa-solid fa-notes-medical text-gold me-2"></i>Medical needs & allergies</h6>
          <textarea class="form-control mb-2" id="healthText" rows="3" placeholder="e.g. One traveller has asthma, one is allergic to nuts">${esc(healthText)}</textarea>
          <button class="btn btn-gradient btn-sm" id="healthSave"><i class="fa-solid fa-floppy-disk me-1"></i>Save & get precautions</button>
          <ul class="small mt-3 mb-0" id="healthAdvice">${Planner.healthAdvice(healthText, d.id).map(x => `<li class="mb-1">${esc(x)}</li>`).join("")}</ul>
        </div>
        <div class="glass p-3 mb-4">
          <h6 class="fw-bold"><i class="fa-solid fa-cloud-sun-rain text-gold me-2"></i>Weather-related precautions · ${esc(d.name)}</h6>
          <p class="small mb-2">${esc(d.weather)} Altitude: ${esc(d.altitude)}.</p>
          <ul class="small mb-0"><li>Dress in layers; nights can drop near freezing.</li><li>Use SPF 50 sunscreen and sunglasses — UV is stronger at altitude.</li><li>Drink 3–4 litres of water daily; avoid alcohol and smoking at altitude.</li><li>Avoid mountain roads during heavy rain (landslide risk).</li></ul>
        </div>
        <div class="glass p-3">
          <h6 class="fw-bold"><i class="fa-solid fa-pills text-gold me-2"></i>Medicine reminders</h6>
          <form class="row g-2 mb-2" id="medForm">
            <div class="col-6"><input class="form-control form-control-sm" name="name" placeholder="Medicine name" required></div>
            <div class="col-3"><input class="form-control form-control-sm" name="time" type="time" required></div>
            <div class="col-3"><button class="btn btn-gold btn-sm w-100">Add</button></div>
          </form>
          <div id="medList"></div>
        </div>
      </div>
      <div class="col-lg-6">
        <div class="glass p-3 mb-4">
          <div class="card-title-row"><h6><i class="fa-solid fa-list-check text-gold me-2"></i>Travel health checklist</h6><small class="text-muted-2" id="chkCount"></small></div>
          <div class="checklist">${TTA_DATA.healthChecklist.map((c, i) => `<label><input type="checkbox" class="form-check-input mt-1" data-chk="${i}" ${checks.includes(i) ? "checked" : ""}><span>${esc(c)}</span></label>`).join("")}</div>
        </div>
        <div class="glass p-3 mb-4">
          <h6 class="fw-bold"><i class="fa-solid fa-hospital text-gold me-2"></i>Hospitals & pharmacies near ${esc(d.name)}</h6>
          ${d.hospitals.map(h => `<div class="contact-row"><div><b class="small">${esc(h.name)}</b><br><small class="text-muted-2">${esc(h.note)}</small></div><span class="badge ${h.type === "Hospital" ? "bg-danger" : "bg-info text-dark"}">${h.type}</span></div>`).join("")}
          <p class="estimate-note mt-2 mb-0">Verify hours and services locally before travelling.</p>
        </div>
        <div class="glass p-3">
          <h6 class="fw-bold"><i class="fa-solid fa-phone-volume text-gold me-2"></i>Emergency contacts</h6>
          ${TTA_DATA.emergencyContacts.map(c => `<div class="contact-row"><span class="small">${esc(c.name)}</span><a class="btn btn-glass btn-xs" href="tel:${c.number}"><i class="fa-solid fa-phone me-1"></i>${c.number}</a></div>`).join("")}
          ${u.profile.emergencyName ? `<div class="contact-row"><span class="small"><b>Your contact:</b> ${esc(u.profile.emergencyName)}</span><a class="btn btn-gold btn-xs" href="tel:${esc(u.profile.emergencyPhone)}"><i class="fa-solid fa-phone me-1"></i>${esc(u.profile.emergencyPhone)}</a></div>` : `<p class="small text-muted-2 mt-2 mb-0">Add a personal emergency contact in your <a href="#profile">profile</a>.</p>`}
        </div>
      </div>
    </div>`;
  },
  init() {
    const t = currentTrip();
    const d = findDest(t?.destination || "skardu");
    $("#healthSave").onclick = () => {
      const v = $("#healthText").value.trim().slice(0, 500);
      Auth.updateUser({ profile: { health: v } });
      if (t) persistTrip({ ...t, health: v });
      $("#healthAdvice").innerHTML = Planner.healthAdvice(v, d.id).map(x => `<li class="mb-1">${esc(x)}</li>`).join("");
      toast("Health information saved.", "success");
    };
    const updCount = () => { const n = $$("[data-chk]:checked").length; $("#chkCount").textContent = `${n}/${TTA_DATA.healthChecklist.length} packed`; };
    $$("[data-chk]").forEach(c => c.addEventListener("change", () => { Store.set(userKey("healthChecks"), $$("[data-chk]:checked").map(x => +x.dataset.chk)); updCount(); }));
    updCount();
    const meds = () => Store.get(userKey("meds"), []);
    const drawMeds = () => {
      const m = meds();
      $("#medList").innerHTML = m.length ? m.map((x, i) => `<div class="contact-row"><span class="small"><i class="fa-regular fa-clock text-sky me-2"></i><b>${esc(x.time)}</b> · ${esc(x.name)}</span><button class="btn btn-glass btn-xs" data-med="${i}"><i class="fa-solid fa-trash"></i></button></div>`).join("")
        : `<p class="small text-muted-2 mb-0">No reminders yet.</p>`;
      $$("[data-med]").forEach(b => b.onclick = () => { const list = meds(); list.splice(+b.dataset.med, 1); Store.set(userKey("meds"), list); drawMeds(); });
    };
    $("#medForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const list = meds(); list.push({ name: fd.get("name").trim().slice(0, 60), time: fd.get("time") });
      list.sort((a, b) => a.time.localeCompare(b.time));
      Store.set(userKey("meds"), list); e.target.reset(); drawMeds();
      toast("Medicine reminder added.", "success");
    });
    drawMeds();
  }
};

/* =========================================================
   TRIP MANAGER (itinerary)
   ========================================================= */
routes.itinerary = {
  html() {
    const t = currentTrip();
    if (!t || !t.budget) return emptyState("fa-route", "No trip to manage yet", "Plan a trip with the AI assistant or the planner, and your complete trip manager will appear here.",
      `<a href="#assistant" class="btn btn-gold me-2"><i class="fa-solid fa-robot me-1"></i>Ask AI</a><a href="#plan" class="btn btn-gradient">Plan manually</a>`);
    const d = findDest(t.destination);
    const saved = !!Trips.get(t.id);
    const done = t.itinerary.filter(x => x.done).length;
    const spent = (t.expenses || []).reduce((s, e) => s + e.amount, 0);
    const b = t.budget;
    return `
    <div class="hero mb-4" style="${bg(d.img)};min-height:170px">
      <div>
        <span class="status-badge status-${t.status} mb-2 d-inline-block">${t.status === "Planning" ? "Draft (not saved)" : t.status}</span>
        <h1 style="font-size:2.2rem">${esc(d.name)} Trip</h1>
        <p class="tagline mb-0"><i class="fa-solid fa-users me-1"></i>${t.people} travellers · <i class="fa-regular fa-calendar me-1"></i>${t.days} days${t.startDate ? " · from " + t.startDate : ""} · <i class="fa-solid fa-wallet me-1"></i>${fmtPKR(b.low)} – ${fmtPKR(b.high).replace("PKR ", "")}</p>
      </div>
      <div class="d-flex flex-wrap gap-2 justify-content-end">
        ${saved ? "" : `<button class="btn btn-gold" id="saveTrip"><i class="fa-solid fa-floppy-disk me-1"></i>Save Trip</button>`}
        <a href="#plan?id=${t.id}" class="btn btn-glass ${saved ? "" : "d-none"}"><i class="fa-solid fa-pen me-1"></i>Edit Trip</a>
        <button class="btn btn-glass" id="printTrip"><i class="fa-solid fa-print me-1"></i>Print</button>
      </div>
    </div>

    <div class="row g-3 mb-4">
      <div class="col-6 col-lg-3"><div class="glass stat-tile"><div class="ico" style="background:rgba(56,189,248,.18);color:var(--sky)"><i class="fa-solid fa-flag-checkered"></i></div><div><div class="val">${done}/${t.days} days</div><div class="lbl">Trip progress</div></div></div></div>
      <div class="col-6 col-lg-3"><div class="glass stat-tile"><div class="ico" style="background:rgba(251,191,36,.18);color:var(--gold)"><i class="fa-solid fa-wallet"></i></div><div><div class="val">${fmtPKR(b.total)}</div><div class="lbl">Estimated budget</div></div></div></div>
      <div class="col-6 col-lg-3"><div class="glass stat-tile"><div class="ico" style="background:rgba(34,197,94,.18);color:var(--success)"><i class="fa-solid fa-receipt"></i></div><div><div class="val">${fmtPKR(spent)}</div><div class="lbl">Spent so far</div></div></div></div>
      <div class="col-6 col-lg-3"><div class="glass stat-tile"><div class="ico" style="background:rgba(239,68,68,.18);color:var(--danger)"><i class="fa-solid fa-bell"></i></div><div><div class="val">${(t.reminders || []).filter(r => !r.done).length}</div><div class="lbl">Pending reminders</div></div></div></div>
    </div>
    <div class="progress mb-4" title="Trip progress"><div class="progress-bar" style="width:${done / t.days * 100}%"></div></div>

    <div class="row g-4">
      <div class="col-lg-7">
        <div class="card-title-row"><h5 class="section-title mb-0"><i class="fa-solid fa-route"></i> Day-by-day itinerary</h5>
          <button class="btn btn-glass btn-xs" id="regenIt"><i class="fa-solid fa-rotate me-1"></i>Regenerate</button></div>
        <div class="timeline">${t.itinerary.map((day, di) => `
          <div class="glass tl-day ${day.done ? "done" : ""}">
            <div class="d-flex justify-content-between align-items-center">
              <div><span class="fw-bold">Day ${day.day}</span> ${day.date ? `<small class="text-muted-2 ms-1">${new Date(day.date).toDateString()}</small>` : ""}</div>
              <div class="form-check form-switch m-0"><input class="form-check-input" type="checkbox" data-day-done="${di}" ${day.done ? "checked" : ""} title="Mark as done"><label class="small text-muted-2">Done</label></div>
            </div>
            <ul class="tl-items">${day.items.map((it, ii) => `<li><i class="fa-solid fa-circle-dot"></i><span>${esc(it)}</span><button class="btn btn-link btn-sm text-danger del p-0" data-del="${di}-${ii}" title="Remove"><i class="fa-solid fa-xmark"></i></button></li>`).join("")}</ul>
            <form class="d-flex gap-2 mt-2" data-add="${di}"><input class="form-control form-control-sm" placeholder="Add activity…" maxlength="120"><button class="btn btn-glass btn-sm"><i class="fa-solid fa-plus"></i></button></form>
          </div>`).join("")}
        </div>
      </div>

      <div class="col-lg-5">
        <div class="glass p-3 mb-3">
          <h6 class="fw-bold"><i class="fa-solid fa-hotel text-gold me-2"></i>Accommodation</h6>
          <div class="mini-hotel">${img(b.accUsed.img, b.accUsed.name)}<div><b>${esc(b.accUsed.name)}</b> <span class="sample-badge">Sample</span><br><small class="text-muted-2">${b.units} ${b.accUsed.perBed ? "bed(s)" : "room(s)"} × ${b.nights} night(s) · ${fmtPKR(b.accUsed.price)}/${b.accUsed.perBed ? "bed" : "night"}</small></div></div>
          <a href="#hotels?dest=${t.destination}" class="btn btn-glass btn-xs mt-2">Change stay</a>
        </div>
        <div class="glass p-3 mb-3">
          <h6 class="fw-bold"><i class="fa-solid ${b.transportUsed.icon} text-gold me-2"></i>Transportation</h6>
          <p class="small mb-1"><b>${esc(b.transportUsed.label)}</b> · ${b.transportUsed.duration}</p>
          <p class="small text-muted-2 mb-1">${esc(b.transportUsed.info)}</p>
          <p class="small mb-2">Estimated: <b class="text-gold">${fmtPKR(b.transportUsed.cost)}</b> (round trip)</p>
          <a href="#guide?dest=${t.destination}" class="btn btn-glass btn-xs">Compare transport</a>
        </div>
        <div class="glass p-3 mb-3">
          <div class="card-title-row"><h6><i class="fa-solid fa-chart-pie text-gold me-2"></i>Budget tracking</h6><a href="#budget" class="small">Details</a></div>
          <div class="d-flex justify-content-between small"><span>Spent ${fmtPKR(spent)}</span><span>of ${fmtPKR(b.total)}</span></div>
          <div class="progress my-2"><div class="progress-bar ${spent > b.total ? "bg-danger" : ""}" style="width:${Math.min(100, spent / b.total * 100)}%"></div></div>
          <form class="row g-2" id="expForm">
            <div class="col-5"><input class="form-control form-control-sm" name="label" placeholder="Expense" required maxlength="50"></div>
            <div class="col-4"><input class="form-control form-control-sm" name="amount" type="number" min="1" placeholder="PKR" required></div>
            <div class="col-3"><button class="btn btn-gold btn-sm w-100">Add</button></div>
          </form>
          <div class="mt-2">${(t.expenses || []).slice(-5).reverse().map(e => `<div class="d-flex justify-content-between small py-1 border-bottom border-secondary-subtle"><span>${esc(e.label)}</span><b>${fmtPKR(e.amount)}</b></div>`).join("")}</div>
        </div>
        <div class="glass p-3 mb-3">
          <h6 class="fw-bold"><i class="fa-solid fa-bell text-gold me-2"></i>Travel reminders</h6>
          <div class="checklist">${(t.reminders || []).map((r, i) => `<label><input type="checkbox" class="form-check-input mt-1" data-rem="${i}" ${r.done ? "checked" : ""}><span>${esc(r.text)}</span></label>`).join("")}</div>
          <form class="d-flex gap-2 mt-2" id="remForm"><input class="form-control form-control-sm" placeholder="New reminder…" required maxlength="80"><button class="btn btn-glass btn-sm"><i class="fa-solid fa-plus"></i></button></form>
        </div>
        <div class="glass p-3 mb-3">
          <h6 class="fw-bold"><i class="fa-solid fa-file-invoice text-gold me-2"></i>Booking records</h6>
          ${(t.bookings || []).length ? t.bookings.map(bk => `<div class="contact-row"><div class="small"><b>${esc(bk.kind)}:</b> ${esc(bk.name)}<br><small class="text-muted-2">${esc(bk.detail)} · ${fmtPKR(bk.amount)}</small></div><span class="badge bg-warning text-dark">${esc(bk.status)}</span></div>`).join("")
        : `<p class="small text-muted-2 mb-0">No bookings yet. <a href="#hotels?dest=${t.destination}">Book accommodation</a></p>`}
        </div>
        <div class="glass p-3">
          <h6 class="fw-bold"><i class="fa-solid fa-kit-medical text-danger me-2"></i>Emergency information</h6>
          <p class="small mb-1">Rescue <b>1122</b> · Police <b>15</b> · Edhi <b>115</b></p>
          <p class="small text-muted-2 mb-1">Nearest: ${d.hospitals.filter(h => h.type === "Hospital").map(h => esc(h.name)).join(", ")}</p>
          ${t.health ? `<p class="small mb-0"><b>Health notes:</b> ${esc(t.health)}</p>` : ""}
          <a href="#health" class="btn btn-glass btn-xs mt-2">Health support</a>
        </div>
      </div>
    </div>`;
  },
  init() {
    let t = currentTrip();
    if (!t || !t.budget) return;
    const commit = (msg) => { persistTrip(t); if (msg) toast(msg, "success"); render(); };
    $("#saveTrip")?.addEventListener("click", () => {
      t.status = "Upcoming"; Trips.save(t); Trips.setCurrent(t.id); refreshChrome();
      toast("Trip saved to My Trips.", "success"); render();
    });
    $("#printTrip").onclick = () => window.print();
    $("#regenIt").onclick = () => { if (confirm("Regenerate the itinerary? Your edits to activities will be replaced.")) { t.itinerary = Planner.itinerary(t); commit("Itinerary regenerated."); } };
    $$("[data-day-done]").forEach(c => c.onchange = () => { t.itinerary[+c.dataset.dayDone].done = c.checked; commit(); });
    $$("[data-del]").forEach(b => b.onclick = () => { const [di, ii] = b.dataset.del.split("-").map(Number); t.itinerary[di].items.splice(ii, 1); commit(); });
    $$("[data-add]").forEach(f => f.onsubmit = (e) => { e.preventDefault(); const v = $("input", f).value.trim(); if (!v) return; t.itinerary[+f.dataset.add].items.push(v); commit("Activity added."); });
    $("#expForm").onsubmit = (e) => { e.preventDefault(); const fd = new FormData(e.target); t.expenses = [...(t.expenses || []), { label: fd.get("label").trim(), amount: +fd.get("amount"), at: Date.now() }]; commit("Expense added."); };
    $$("[data-rem]").forEach(c => c.onchange = () => { t.reminders[+c.dataset.rem].done = c.checked; persistTrip(t); });
    $("#remForm").onsubmit = (e) => { e.preventDefault(); const v = $("input", e.target).value.trim(); if (!v) return; t.reminders.push({ text: v, done: false }); commit("Reminder added."); };
  }
};

/* =========================================================
   BUDGET CALCULATOR
   ========================================================= */
routes.budget = {
  html() {
    const t = currentTrip() || { destination: "skardu", people: 2, days: 4, transport: "", accommodation: "hotel", budgetPP: 0, activities: [] };
    const opt = (list, val) => list.map(x => `<option value="${x.id}" ${x.id === val ? "selected" : ""}>${esc(x.label || x.name)}</option>`).join("");
    return `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div><h3 class="fw-bold mb-0">Smart Budget Calculator</h3><small class="text-muted-2">Adjust preferences — everything recalculates instantly</small></div>
      ${currentTrip() ? `<button class="btn btn-gold" id="applyBudget"><i class="fa-solid fa-check me-1"></i>Apply to my trip</button>` : ""}
    </div>
    <div class="row g-4">
      <div class="col-lg-4">
        <form class="glass p-3" id="bForm">
          <div class="mb-2"><label class="form-label">Destination</label><select class="form-select" name="destination">${opt(TTA_DATA.destinations, t.destination)}</select></div>
          <div class="row g-2 mb-2">
            <div class="col-6"><label class="form-label">Travellers: <b id="pVal">${t.people}</b></label><input type="range" class="form-range" name="people" min="1" max="20" value="${Math.min(20, t.people)}"></div>
            <div class="col-6"><label class="form-label">Days: <b id="dVal">${t.days}</b></label><input type="range" class="form-range" name="days" min="1" max="15" value="${Math.min(15, t.days)}"></div>
          </div>
          <div class="mb-2"><label class="form-label">Transport</label><select class="form-select" name="transport"><option value="">Recommended</option>${opt(TTA_DATA.transportModes, t.transport)}</select></div>
          <div class="mb-2"><label class="form-label">Accommodation</label><select class="form-select" name="accommodation">${opt(TTA_DATA.accommodationTypes, t.accommodation)}</select></div>
          <div class="mb-2"><label class="form-label">Your budget per person (PKR)</label><input type="number" class="form-control" name="budgetPP" step="1000" min="0" value="${t.budgetPP || ""}" placeholder="optional"></div>
          <label class="form-label">Activities</label>
          <div class="check-grid">${TTA_DATA.interests.map(i => `<label class="check-pill"><input type="checkbox" name="activities" value="${i.id}" ${(t.activities || []).includes(i.id) ? "checked" : ""}><span>${i.label}</span></label>`).join("")}</div>
        </form>
      </div>
      <div class="col-lg-8" id="bResult"></div>
    </div>`;
  },
  init() {
    const f = $("#bForm");
    let last = null;
    const read = () => { const fd = new FormData(f); return { destination: fd.get("destination"), people: +fd.get("people"), days: +fd.get("days"), transport: fd.get("transport"), accommodation: fd.get("accommodation"), budgetPP: +fd.get("budgetPP") || 0, activities: fd.getAll("activities") }; };
    const draw = () => {
      const p = read();
      $("#pVal").textContent = p.people; $("#dVal").textContent = p.days;
      const ct = currentTrip();
      if (ct && ct.destination === p.destination && ct.accommodation === p.accommodation) p.hotel = ct.hotel;
      if (ct) p.diet = ct.diet;
      const b = Planner.budget(p); last = p;
      const max = Math.max(...b.breakdown.map(x => x.value));
      $("#bResult").innerHTML = `
        <div class="total-banner mb-3 d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div><small class="text-muted-2">Estimated Total Budget</small><div class="big">${fmtPKR(b.low)} – ${fmtPKR(b.high).replace("PKR ", "")}</div>
          <small>for ${b.people} traveller(s) · ${b.days} days · ${esc(findDest(p.destination).name)}</small></div>
          <span class="badge bg-warning text-dark">Estimate</span>
        </div>
        ${b.verdict ? `<div class="glass p-2 px-3 mb-3 small ${b.verdict.ok ? "text-success-2" : "text-warning-2"}"><i class="fa-solid ${b.verdict.ok ? "fa-circle-check" : "fa-triangle-exclamation"} me-1"></i>${esc(b.verdict.text)}</div>` : ""}
        <div class="row g-3 mb-3">
          <div class="col-sm-4"><div class="glass stat-tile"><div class="ico" style="background:rgba(251,191,36,.18);color:var(--gold)"><i class="fa-solid fa-sack-dollar"></i></div><div><div class="val">${fmtPKR(b.total)}</div><div class="lbl">Total (all travellers)</div></div></div></div>
          <div class="col-sm-4"><div class="glass stat-tile"><div class="ico" style="background:rgba(56,189,248,.18);color:var(--sky)"><i class="fa-solid fa-user"></i></div><div><div class="val">${fmtPKR(b.perPerson)}</div><div class="lbl">Cost per person</div></div></div></div>
          <div class="col-sm-4"><div class="glass stat-tile"><div class="ico" style="background:rgba(34,197,94,.18);color:var(--success)"><i class="fa-solid fa-calendar-day"></i></div><div><div class="val">${fmtPKR(b.daily)}</div><div class="lbl">Daily estimate</div></div></div></div>
        </div>
        <div class="row g-3">
          <div class="col-md-5"><div class="glass p-3 h-100"><h6 class="fw-bold">Expense breakdown</h6><div class="chart-box"><canvas id="bChart" aria-label="Expense breakdown chart"></canvas></div></div></div>
          <div class="col-md-7"><div class="glass p-3 h-100">
            ${b.breakdown.map(x => `<div class="breakdown-row"><div class="sw" style="background:${x.color}"><i class="fa-solid ${x.icon}"></i></div>
              <div class="flex-grow-1"><div class="d-flex justify-content-between"><span>${x.key}</span><b>${fmtPKR(x.value)}</b></div>
              <div class="bar"><span style="width:${x.value / max * 100}%;background:${x.color}"></span></div></div></div>`).join("")}
            <p class="estimate-note mt-2 mb-0">Based on ${esc(b.transportUsed.label)} and ${esc(b.accUsed.name)} (sample). All prices are estimates, not verified quotes.</p>
          </div></div>
        </div>`;
      if (window.Chart) {
        charts.forEach(c => c.destroy());
        charts = [new Chart($("#bChart"), {
          type: "doughnut",
          data: { labels: b.breakdown.map(x => x.key), datasets: [{ data: b.breakdown.map(x => x.value), backgroundColor: b.breakdown.map(x => x.color), borderColor: "#FFFFFF", borderWidth: 2 }] },
          options: { maintainAspectRatio: false, cutout: "62%", plugins: { legend: { position: "bottom", labels: { color: "#3A4558", boxWidth: 10, font: { size: 11, family: "Inter" } } }, tooltip: { callbacks: { label: (c) => `${c.label}: ${fmtPKR(c.raw)}` } } } }
        })];
      }
    };
    f.addEventListener("input", draw);
    $("#applyBudget")?.addEventListener("click", () => {
      const t = currentTrip();
      const p = { ...last };
      const dest = findDest(p.destination);
      if (p.transport === "airplane" && !dest.flight.available) p.transport = "";
      const nt = rebuild(t, { ...p, hotel: t.destination === p.destination && t.accommodation === p.accommodation ? t.hotel : "" });
      persistTrip(nt);
      toast("Your trip has been updated with these preferences.", "success");
    });
    draw();
  }
};

/* =========================================================
   MY TRIPS
   ========================================================= */
routes.trips = {
  html(p) {
    const filter = p.f || "All";
    const all = Trips.all();
    const list = all.filter(t => filter === "All" || t.status === filter);
    const tabs = ["All", "Upcoming", "Active", "Completed", "Cancelled"];
    return `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
      <div><h3 class="fw-bold mb-0">My Trips</h3><small class="text-muted-2">${all.length} trip(s) saved</small></div>
      <a href="#plan" class="btn btn-gold"><i class="fa-solid fa-plus me-1"></i>Plan New Trip</a>
    </div>
    <div class="filter-bar">${tabs.map(x => `<a href="#trips?f=${x}" class="chip ${x === filter ? "active" : ""}">${x} (${x === "All" ? all.length : all.filter(t => t.status === x).length})</a>`).join("")}</div>
    ${list.length ? `<div class="row g-3">${list.map(t => {
      const d = findDest(t.destination);
      return `<div class="col-md-6 col-xl-4"><div class="glass item-card trip-card">
        <div class="thumb">${img(d?.img, t.destName)}<span class="tag status-badge status-${t.status}">${t.status}</span></div>
        <div class="body">
          <h5 class="fw-bold mb-1"><i class="fa-solid fa-location-dot text-gold me-1"></i>${esc(t.destName)}</h5>
          <ul class="trip-plan-list small mb-2">
            <li><i class="fa-regular fa-calendar"></i>${t.startDate ? `${t.startDate} → ${new Date(new Date(t.startDate).getTime() + (t.days - 1) * 864e5).toISOString().slice(0, 10)}` : "Dates not set"} (${t.days} days)</li>
            <li><i class="fa-solid fa-users"></i>${t.people} traveller(s)</li>
            <li><i class="fa-solid fa-bed"></i>${esc(t.budget?.accUsed?.name || "-")}</li>
            <li><i class="fa-solid fa-wallet"></i><span class="text-gold fw-semibold">${t.budget ? fmtPKR(t.budget.low) + " – " + fmtPKR(t.budget.high).replace("PKR ", "") : "-"}</span></li>
          </ul>
          <div class="d-flex flex-wrap gap-2 mt-auto">
            <button class="btn btn-gradient btn-sm" data-view="${t.id}"><i class="fa-solid fa-route me-1"></i>View Itinerary</button>
            <a class="btn btn-glass btn-sm" href="#plan?id=${t.id}"><i class="fa-solid fa-pen"></i> Edit</a>
            ${t.status !== "Cancelled" ? `<button class="btn btn-outline-danger btn-sm" data-cancel="${t.id}">Cancel</button>` : `<button class="btn btn-glass btn-sm" data-restore="${t.id}">Restore</button><button class="btn btn-outline-danger btn-sm" data-delete="${t.id}"><i class="fa-solid fa-trash"></i></button>`}
          </div>
        </div></div></div>`;
    }).join("")}</div>`
        : emptyState("fa-suitcase-rolling", filter === "All" ? "No trips yet" : `No ${filter.toLowerCase()} trips`, "Your saved trips will appear here. Let our AI plan your first adventure!",
          `<a href="#assistant" class="btn btn-gold me-2"><i class="fa-solid fa-robot me-1"></i>Plan with AI</a><a href="#plan" class="btn btn-gradient">Plan manually</a>`)}`;
  },
  init() {
    $$("[data-view]").forEach(b => b.onclick = () => { Trips.setCurrent(b.dataset.view); location.hash = "#itinerary"; });
    $$("[data-cancel]").forEach(b => b.onclick = () => {
      const t = Trips.get(b.dataset.cancel);
      modal.open('<i class="fa-solid fa-ban text-danger me-2"></i>Cancel trip', `<p class="mb-0">Cancel your trip to <b>${esc(t.destName)}</b>? You can restore it later.</p>`,
        `<button class="btn btn-glass" data-bs-dismiss="modal">Keep trip</button><button class="btn btn-danger" id="doCancel">Cancel trip</button>`, "");
      $("#doCancel").onclick = () => { t.status = "Cancelled"; Trips.save(t); modal.close(); refreshChrome(); toast("Trip cancelled.", "warning"); render(); };
    });
    $$("[data-restore]").forEach(b => b.onclick = () => { const t = Trips.get(b.dataset.restore); t.status = "Upcoming"; Trips.save(t); refreshChrome(); toast("Trip restored.", "success"); render(); });
    $$("[data-delete]").forEach(b => b.onclick = () => { if (confirm("Delete this trip permanently?")) { Trips.remove(b.dataset.delete); refreshChrome(); toast("Trip deleted.", "info"); render(); } });
  }
};

/* =========================================================
   PROFILE
   ========================================================= */
routes.profile = {
  html() {
    const u = Auth.currentUser();
    const p = u.profile;
    return `
    <div class="glass mb-4">
      <div class="profile-cover" style="${bg(TTA_DATA.heroImage)}"></div>
      <div class="px-4 pb-4 d-flex flex-wrap align-items-end gap-3">
        <div class="profile-avatar" id="pAvatar">${p.avatar ? `<img src="${p.avatar}" alt="Profile picture">` : esc(u.name[0].toUpperCase())}</div>
        <div class="flex-grow-1"><h4 class="fw-bold mb-0">${esc(u.name)}</h4><small class="text-muted-2">${esc(u.email)} · Member since ${new Date(u.createdAt).toLocaleDateString()}</small></div>
        <label class="btn btn-glass btn-sm mb-0"><i class="fa-solid fa-camera me-1"></i>Change photo<input type="file" accept="image/*" id="avatarInput" hidden></label>
      </div>
    </div>
    <form class="row g-4" id="profileForm">
      <div class="col-lg-6"><div class="glass p-3 h-100">
        <h6 class="fw-bold mb-3"><i class="fa-solid fa-id-card text-gold me-2"></i>Personal information</h6>
        <div class="mb-2"><label class="form-label">Full name</label><input class="form-control" name="name" value="${esc(u.name)}" required maxlength="60"></div>
        <div class="mb-2"><label class="form-label">Email</label><input class="form-control" value="${esc(u.email)}" disabled></div>
        <div class="row g-2 mb-2"><div class="col-6"><label class="form-label">Phone</label><input class="form-control" name="phone" value="${esc(p.phone)}" placeholder="03xx xxxxxxx"></div>
        <div class="col-6"><label class="form-label">City</label><input class="form-control" name="city" value="${esc(p.city)}" placeholder="Lahore"></div></div>
        <h6 class="fw-bold mt-3 mb-2"><i class="fa-solid fa-phone-volume text-gold me-2"></i>Emergency contact</h6>
        <div class="row g-2"><div class="col-6"><input class="form-control" name="emergencyName" value="${esc(p.emergencyName)}" placeholder="Name"></div>
        <div class="col-6"><input class="form-control" name="emergencyPhone" value="${esc(p.emergencyPhone)}" placeholder="Phone"></div></div>
      </div></div>
      <div class="col-lg-6"><div class="glass p-3 h-100">
        <h6 class="fw-bold mb-2"><i class="fa-solid fa-heart text-gold me-2"></i>Travel preferences</h6>
        <div class="check-grid mb-3">${TTA_DATA.interests.map(i => `<label class="check-pill"><input type="checkbox" name="interests" value="${i.id}" ${p.interests?.includes(i.id) ? "checked" : ""}><span><i class="fa-solid ${i.icon}"></i>${i.label}</span></label>`).join("")}</div>
        <h6 class="fw-bold mb-2"><i class="fa-solid fa-star text-gold me-2"></i>Favourite destinations</h6>
        <div class="check-grid mb-3">${TTA_DATA.destinations.map(d => `<label class="check-pill"><input type="checkbox" name="favourites" value="${d.id}" ${p.favourites?.includes(d.id) ? "checked" : ""}><span>${d.name}</span></label>`).join("")}</div>
        <div class="mb-2"><label class="form-label">Dietary preferences</label><input class="form-control" name="diet" value="${esc(p.diet)}" placeholder="e.g. vegetarian, nut allergy"></div>
        <div class="mb-2"><label class="form-label">Health requirements</label><textarea class="form-control" name="health" rows="2" placeholder="Any medical needs we should consider">${esc(p.health)}</textarea></div>
      </div></div>
      <div class="col-12"><button class="btn btn-gold px-4"><i class="fa-solid fa-floppy-disk me-1"></i>Save Profile</button></div>
    </form>`;
  },
  init() {
    $("#avatarInput").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (!file.type.startsWith("image/")) return toast("Please choose an image file.", "danger");
      const reader = new FileReader();
      reader.onload = () => {
        // Downscale to keep localStorage small
        const im = new Image();
        im.onload = () => {
          const c = document.createElement("canvas"); const s = 220;
          const r = Math.max(s / im.width, s / im.height);
          c.width = s; c.height = s;
          c.getContext("2d").drawImage(im, (s - im.width * r) / 2, (s - im.height * r) / 2, im.width * r, im.height * r);
          const data = c.toDataURL("image/jpeg", .82);
          Auth.updateUser({ profile: { avatar: data } });
          $("#pAvatar").innerHTML = `<img src="${data}" alt="Profile picture">`;
          refreshChrome(); toast("Profile photo updated.", "success");
        };
        im.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
    $("#profileForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const name = fd.get("name").trim();
      if (name.length < 2) return toast("Please enter your full name.", "danger");
      Auth.updateUser({
        name, profile: {
          phone: fd.get("phone").trim(), city: fd.get("city").trim(), emergencyName: fd.get("emergencyName").trim(), emergencyPhone: fd.get("emergencyPhone").trim(),
          interests: fd.getAll("interests"), favourites: fd.getAll("favourites"), diet: fd.get("diet").trim(), health: fd.get("health").trim()
        }
      });
      refreshChrome(); toast("Profile saved.", "success"); render();
    });
  }
};

/* =========================================================
   SETTINGS
   ========================================================= */
routes.settings = {
  html() {
    const s = Settings.get();
    const sw = (k, label, sub) => `<div class="d-flex justify-content-between align-items-center py-3 border-bottom border-secondary-subtle"><div><div class="fw-semibold">${label}</div><small class="text-muted-2">${sub}</small></div><div class="form-check form-switch m-0"><input class="form-check-input" type="checkbox" data-set="${k}" ${s[k] ? "checked" : ""} style="width:2.6em;height:1.4em"></div></div>`;
    return `
    <div class="mb-3"><h3 class="fw-bold mb-0">Settings</h3><small class="text-muted-2">Manage your account and app preferences</small></div>
    <div class="row g-4">
      <div class="col-lg-6"><div class="glass p-3 h-100">
        <h6 class="fw-bold"><i class="fa-solid fa-sliders text-gold me-2"></i>Preferences</h6>
        ${sw("notifications", "Trip reminders", "Show reminder count for pending trip tasks")}
        ${sw("voice", "Voice input", "Show the microphone button in chat")}
        <div class="py-3"><label class="form-label">Currency</label><select class="form-select" data-set-sel="currency"><option ${s.currency === "PKR" ? "selected" : ""}>PKR</option></select><small class="text-muted-2">More currencies coming with the backend.</small></div>
      </div></div>
      <div class="col-lg-6"><div class="glass p-3 mb-4">
        <h6 class="fw-bold"><i class="fa-solid fa-key text-gold me-2"></i>Change password</h6>
        <form id="pwForm" class="row g-2">
          <div class="col-12"><input type="password" class="form-control" name="old" placeholder="Current password" required></div>
          <div class="col-6"><input type="password" class="form-control" name="n1" placeholder="New password" required minlength="6"></div>
          <div class="col-6"><input type="password" class="form-control" name="n2" placeholder="Confirm" required></div>
          <div class="col-12"><button class="btn btn-gradient btn-sm">Update password</button></div>
        </form></div>
        <div class="glass p-3">
          <h6 class="fw-bold"><i class="fa-solid fa-database text-gold me-2"></i>Data</h6>
          <div class="d-flex flex-wrap gap-2">
            <button class="btn btn-glass btn-sm" id="clearChat"><i class="fa-solid fa-comment-slash me-1"></i>Clear chat history</button>
            <button class="btn btn-outline-danger btn-sm" id="clearTrips"><i class="fa-solid fa-trash me-1"></i>Delete all trips</button>
          </div>
          <p class="estimate-note mt-2 mb-0">Demo data lives in this browser's localStorage.</p>
        </div>
      </div>
    </div>`;
  },
  init() {
    $$("[data-set]").forEach(c => c.onchange = () => { const s = Settings.get(); s[c.dataset.set] = c.checked; Settings.set(s); applySettings(); toast("Setting saved.", "success"); });
    $("#pwForm").onsubmit = (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const u = Auth.currentUser();
      if (fd.get("n1").length < 6) return toast("New password must be at least 6 characters.", "danger");
      if (fd.get("n1") !== fd.get("n2")) return toast("Passwords do not match.", "danger");
      if (Backend.on) {
        Backend.api("POST", "/api/password", { old: fd.get("old"), new: fd.get("n1") })
          .then(() => { e.target.reset(); toast("Password updated.", "success"); })
          .catch(err => toast(err.message, "danger"));
        return;
      }
      if (demoHash(fd.get("old")) !== u.pass) return toast("Current password is incorrect.", "danger");
      Auth.updateUser({ pass: demoHash(fd.get("n1")) }); e.target.reset(); toast("Password updated.", "success");
    };
    $("#clearChat").onclick = () => { if (confirm("Clear your AI chat history?")) { Store.remove(userKey("chat")); if (Backend.on) Backend.push("POST", "/api/chat/reset"); toast("Chat history cleared.", "info"); } };
    $("#clearTrips").onclick = () => { if (confirm("Delete ALL saved trips? This cannot be undone.")) { Trips.all().forEach(t => Trips.remove(t.id)); Store.remove(userKey("trips")); Store.remove(userKey("draftTrip")); Store.remove(userKey("currentTrip")); refreshChrome(); toast("All trips deleted.", "warning"); } };
  }
};

function applySettings() {
  const s = Settings.get();
  let st = $("#settingsStyle");
  if (!st) { st = document.createElement("style"); st.id = "settingsStyle"; document.head.appendChild(st); }
  st.textContent = `${s.voice ? "" : "#chatMic{display:none!important}"} ${s.notifications ? "" : ".bell-count{display:none!important}"}`;
}

/* ---------------- Boot ---------------- */
async function boot() {
  await Backend.detect();
  if (Backend.on) {
    try {
      const r = await Backend.api("GET", "/api/me");
      let remember = true;
      try { remember = !!localStorage.getItem("tta_session"); } catch (e) { }
      Backend.mirrorUser(r.user, remember);
      await Backend.syncTrips();
    } catch (e) {
      if (e.status === 401) { Store.remove("tta_session"); location.replace("index.html"); return; }
      setTimeout(() => toast("Server unreachable — showing data saved on this device.", "warning"), 300);
    }
  }
  initChrome();
  applySettings();
  render();
  $("#pageLoader").classList.add("hide");
}
if (USER) {
  boot();
  setTimeout(() => $("#pageLoader").classList.add("hide"), 4000);
}
