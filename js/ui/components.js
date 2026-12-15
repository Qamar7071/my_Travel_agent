/* =========================================================
   Raahi UI components (return HTML strings)
   Sidebar · Topbar · Hero · StatusPill · LiveTile · AgentCard
   TripCard · TipsCard · DestinationCard
   Depends on: esc (chatbot.js), fmtPKR/findDest (planner.js),
   svgIcon (icons.js), UI_MOCK/UiData (mock/uiMock.js).
   ========================================================= */

/* ---------------- Small helpers ---------------- */
function userInitials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "R") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/* "2026-12-20", 5 → "20 – 24 Dec, 2026" (trip runs start … start + days - 1) */
function fmtDateRange(start, days) {
  const [y, m, d] = String(start || "").split("-").map(Number);
  if (!y || !m || !d) return "Dates not set";
  const a = new Date(y, m - 1, d), b = new Date(y, m - 1, d + Math.max(1, Number(days) || 1) - 1);
  const mon = (x) => x.toLocaleString("en-US", { month: "short" });
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} ${mon(a)} ${a.getFullYear()} – ${b.getDate()} ${mon(b)} ${b.getFullYear()}`;
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} ${mon(a)} – ${b.getDate()} ${mon(b)}, ${b.getFullYear()}`;
  if (a.getDate() === b.getDate()) return `${a.getDate()} ${mon(a)}, ${a.getFullYear()}`;
  return `${a.getDate()} – ${b.getDate()} ${mon(b)}, ${b.getFullYear()}`;
}

/* Whole days from today until a YYYY-MM-DD date (null when not set) */
function daysUntil(start) {
  const [y, m, d] = String(start || "").split("-").map(Number);
  if (!y || !m || !d) return null;
  const now = new Date();
  return Math.round((new Date(y, m - 1, d) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
}

function minutesAgo(iso) {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (!isFinite(m) || m < 1) return "just now";
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}

/* "May – October" → "Best May–Oct"; "All year (snow: Dec – Feb)" → "Best all year" */
function shortBest(text) {
  const s = String(text || "").replace(/\(.*?\)/g, "").trim();
  if (/all year/i.test(s)) return "Best all year";
  const m = s.match(/([A-Za-z]+)\s*[–-]\s*([A-Za-z]+)/);
  return m ? `Best ${m[1].slice(0, 3)}–${m[2].slice(0, 3)}` : `Best ${s}`;
}

const peopleLabel = (n) => `${n} ${Number(n) === 1 ? "person" : "people"}`;

/* Plain-text plan summary for sharing (built from the saved plan, never invented) */
function tripShareText(trip) {
  const b = trip.budget || {};
  const lines = [`Raahi trip plan: ${trip.days} days in ${trip.destName} for ${peopleLabel(trip.people)}${trip.startDate ? ` (${fmtDateRange(trip.startDate, trip.days)})` : ""}.`];
  if (b.total) lines.push(`Estimated cost: ${fmtPKR(b.total)} total, ${fmtPKR(b.perPerson)} per person.`);
  (trip.itinerary || []).slice(0, 7).forEach(d => lines.push(`Day ${d.day}: ${(d.items || []).slice(0, 2).join("; ")}`));
  lines.push("All prices are estimates.");
  return lines.join("\n");
}
const whatsappHref = (text) => "https://wa.me/?text=" + encodeURIComponent(text);

/* ---------------- Logo / Sidebar / Topbar ---------------- */
function Logo() {
  return `<span class="logo-mark">${svgIcon("mountain", { size: 22 })}</span><span class="logo-word">Raahi</span>`;
}

const NAV_GROUPS = [
  { id: "main", label: "Main", items: [
    { page: "home", href: "#home", label: "Home", icon: "home" },
    { page: "plan", href: "#plan", label: "Plan a trip", icon: "compass" },
    { page: "assistant", href: "#assistant", label: "Ask Raahi", icon: "message" },
    { page: "destinations", href: "#destinations", label: "Destinations", icon: "mapPin" },
    { page: "roads", href: "#guide?focus=roads", label: "Roads & weather", icon: "cloudSun" }
  ] },
  { id: "explore", label: "Explore", items: [
    { page: "hotels", href: "#hotels", label: "Hotels & stays", icon: "bed" },
    { page: "guide", href: "#guide", label: "Travel guide", icon: "book" },
    { page: "food", href: "#food", label: "Food guide", icon: "utensils" },
    { page: "health", href: "#health", label: "Health & safety", icon: "heartPulse" }
  ] },
  { id: "trips", label: "Your trips", items: [
    { page: "trips", href: "#trips", label: "My trips", icon: "suitcase", count: true },
    { page: "itinerary", href: "#itinerary", label: "Trip manager", icon: "route" },
    { page: "budget", href: "#budget", label: "Budget tracker", icon: "wallet" }
  ] }
];

function Sidebar() {
  return `
    <div class="side-head">
      <a href="#home" class="logo" aria-label="Raahi home">${Logo()}</a>
      <button type="button" class="icon-btn side-close" id="sideClose" aria-label="Close menu">${svgIcon("close")}</button>
    </div>
    <nav class="side-nav" aria-label="Main navigation">
      ${NAV_GROUPS.map(g => `
        <div class="nav-group">
          <p class="nav-group-label" id="ng-${g.id}">${g.label}</p>
          <ul aria-labelledby="ng-${g.id}">
            ${g.items.map(i => `<li><a class="side-link" href="${i.href}" data-page="${i.page}">${svgIcon(i.icon)}<span>${i.label}</span>${i.count ? `<span class="nav-count" data-trip-count></span>` : ""}</a></li>`).join("")}
          </ul>
        </div>`).join("")}
    </nav>
    <div class="side-profile">
      <a href="#profile" class="side-profile-link" data-page="profile">
        <span class="avatar" data-user-avatar aria-hidden="true"></span>
        <span class="side-profile-text"><b data-user-full></b><small data-user-place></small></span>
      </a>
      <div class="side-profile-actions">
        <a href="#settings" class="side-action" data-page="settings">${svgIcon("sliders", { size: 18 })}<span>Settings</span></a>
        <button type="button" class="side-action" id="logoutLink">${svgIcon("logout", { size: 18 })}<span>Log out</span></button>
      </div>
    </div>`;
}

function Topbar() {
  return `
    <button type="button" class="icon-btn menu-toggle" id="menuToggle" aria-label="Open menu" aria-controls="sidebar" aria-expanded="false">${svgIcon("menu")}</button>
    <a href="#home" class="logo topbar-logo" aria-label="Raahi home">${Logo()}</a>
    <form class="search-field" id="topSearch" role="search">
      <label class="visually-hidden" for="topSearchInput">Search destinations</label>
      ${svgIcon("search")}
      <input id="topSearchInput" type="search" placeholder="Search destinations, e.g. Hunza" autocomplete="off">
    </form>
    <div class="top-actions">
      <a href="#itinerary" class="icon-btn" data-bell-link aria-label="Trip reminders">${svgIcon("bell")}<span class="bell-count" data-bell-count hidden></span></a>
      <a href="#profile" class="user-chip"><span class="avatar" data-user-avatar aria-hidden="true"></span><span class="user-chip-name" data-user-first></span><span class="visually-hidden">, profile</span>${svgIcon("chevronDown", { size: 16 })}</a>
    </div>`;
}

/* ---------------- Status pill ---------------- */
const STATUS_LABELS = { open: "Open", slow: "Slow", closed: "Closed", freezing: "Freezing" };

function StatusPill(status, label) {
  if (!STATUS_LABELS[status]) return "";
  return `<span class="status-pill st-${status}">${esc(label || STATUS_LABELS[status])}</span>`;
}

/* ---------------- Live roads & weather ---------------- */
function LiveTile(t) {
  return `<article class="live-tile">
    <div class="live-tile-top"><h3 class="live-label">${esc(t.label)}</h3>${StatusPill(t.status)}</div>
    <p class="live-headline">${esc(t.headline)}</p>
    <p class="live-detail">${esc(t.detail)}</p>
  </article>`;
}

function LiveTileSkeleton() {
  return `<div class="live-tile is-loading" aria-hidden="true"><span class="sk sk-line w-50"></span><span class="sk sk-line w-75"></span><span class="sk sk-line w-100"></span></div>`;
}

/* Fill a tile grid from UiData; shows loading, empty and error states.
   The "Live" wording and "updated X min ago" appear only for real data (updatedAt set). */
function mountLiveConditions(grid, meta, title) {
  if (!grid) return;
  grid.setAttribute("aria-busy", "true");
  grid.innerHTML = Array.from({ length: 4 }, LiveTileSkeleton).join("");
  if (meta) meta.textContent = "Loading…";
  UiData.liveConditions().then(data => {
    if (!grid.isConnected) return;
    const tiles = data?.tiles || [];
    const live = !!data?.updatedAt;
    if (title) title.textContent = live ? "Live roads & weather" : "Roads & weather";
    if (meta) meta.innerHTML = live ? `<span class="live-updated">· updated ${esc(minutesAgo(data.updatedAt))}</span>` : `<span class="sample-tag">Sample data · not live</span>`;
    grid.innerHTML = tiles.length ? tiles.map(LiveTile).join("")
      : `<p class="live-empty">Road and weather updates aren't available right now. Check locally before you leave.</p>`;
  }).catch(() => {
    if (!grid.isConnected) return;
    if (meta) meta.textContent = "";
    grid.innerHTML = `<p class="live-empty">Couldn't load road and weather updates. Check locally before you leave.</p>`;
  }).finally(() => grid.removeAttribute("aria-busy"));
}

/* ---------------- Hero ---------------- */
// Rotating background photos (decorative, alt=""), with a scrim so hero text stays readable.
// Slide 1 is the bundled photo; the others are the destination photos, loaded only when shown.
// If a photo fails to load it leaves the rotation, and the solid --hero colour shows behind.
function heroSlides() {
  const local = { src: "css/img/hero-north.jpg", srcset: "css/img/hero-north-960.jpg 960w, css/img/hero-north.jpg 1672w", place: "Northern Pakistan", dest: "" };
  const dests = TTA_DATA.destinations.map(d => ({ src: d.img.replace(/w=\d+/, "w=1800"), place: `${d.name}, ${d.region}`, dest: d.id }));
  return [local, ...dests];
}
function HeroSlides() {
  const slides = heroSlides();
  return `<div class="hero-slides" aria-hidden="true">
      ${slides.map((s, i) => `<img class="hero-photo${i === 0 ? " is-active" : ""}" ${i === 0
        ? `src="${s.src}" srcset="${s.srcset}" sizes="(max-width: 899.98px) 100vw, 1120px" fetchpriority="high"`
        : `data-src="${esc(s.src)}"`} width="1672" height="941" alt="" decoding="async" data-slide="${i}" data-place="${esc(s.place)}" data-slide-dest="${s.dest}">`).join("")}
    </div>
    <div class="hero-scrim" aria-hidden="true"></div>`;
}
function HeroStrip() {
  const slides = heroSlides();
  return `<div class="hero-strip">
      <button type="button" class="place-pill" id="heroPlace" title="Open this place">${svgIcon("mapPin", { size: 16 })}<span data-place-text>${esc(slides[0].place)}</span></button>
      <div class="slide-ctrls">
        <div class="slide-dots" role="group" aria-label="Background photos">
          ${slides.map((s, i) => `<button type="button" class="slide-dot" data-goto="${i}" aria-label="Photo ${i + 1}: ${esc(s.place)}" aria-pressed="${i === 0}"><span></span></button>`).join("")}
        </div>
        <button type="button" class="slide-pause" id="heroPause" aria-label="Pause photos" aria-pressed="false">
          <svg class="ico ico-pause" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>
          <svg class="ico ico-play" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5v14l12-7z"/></svg>
        </button>
      </div>
    </div>`;
}

/* Quick trip bar: Where · Start date · Days · Travellers (like a booking search bar) */
function QuickTripBar() {
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return `<form class="quick-bar" id="heroQuick" novalidate aria-label="Quick trip planner">
      <label class="qb-field">
        <span class="qb-label">Where</span>
        <select name="dest" class="qb-input">
          ${TTA_DATA.destinations.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join("")}
        </select>
      </label>
      <label class="qb-field">
        <span class="qb-label">Start date</span>
        <input type="date" name="start" class="qb-input" min="${today}">
      </label>
      <label class="qb-field qb-narrow">
        <span class="qb-label">Days</span>
        <select name="days" class="qb-input">${[2, 3, 4, 5, 6, 7, 8, 10, 14].map(n => `<option${n === 5 ? " selected" : ""}>${n}</option>`).join("")}</select>
      </label>
      <label class="qb-field qb-narrow">
        <span class="qb-label">Travellers</span>
        <select name="people" class="qb-input">${Array.from({ length: 12 }, (_, i) => i + 1).map(n => `<option${n === 4 ? " selected" : ""}>${n}</option>`).join("")}</select>
      </label>
      <button type="submit" class="qb-go">${svgIcon("search", { size: 18 })}<span>Plan my trip</span></button>
    </form>`;
}

/* Floating help desk (bottom right), opens Ask Raahi */
function HelpDock() {
  return `<div class="help-dock" id="helpDock">
      <div class="help-bubble" id="helpBubble" role="note">
        <button type="button" class="help-x" id="helpClose" aria-label="Hide message">${svgIcon("close", { size: 14 })}</button>
        <b>Trip plan karna hai?</b>
        <p>Ask Raahi by voice or text, in Urdu or English. Answers in seconds.</p>
      </div>
      <a class="help-btn" href="#assistant">
        <span class="help-ico">${svgIcon("message", { size: 18 })}<i class="help-live" aria-hidden="true"></i></span>
        Ask Raahi
      </a>
    </div>`;
}

/* Region filter chips with counts (for Explore the north) */
function RegionChips(active = "all") {
  const counts = {};
  TTA_DATA.destinations.forEach(d => { counts[d.region] = (counts[d.region] || 0) + 1; });
  const chip = (id, label, n) => `<button type="button" class="r-chip" data-region="${esc(id)}" aria-pressed="${id === active}">${esc(label)}<span class="r-count">${n}</span></button>`;
  return `<div class="region-chips" role="group" aria-label="Filter by region">
      ${chip("all", "All places", TTA_DATA.destinations.length)}
      ${Object.entries(counts).map(([r, n]) => chip(r, r, n)).join("")}
    </div>`;
}

const HERO_TEXT = {
  en: {
    greet: (n) => `Assalam o Alaikum, ${n}`,
    title: "Welcome to Raahi",
    sub: "Your smart travel partner for Northern Pakistan. Say where, when and with whom, and Raahi plans the rest.",
    ph: "e.g. 5 days in Skardu, 4 friends, PKR 60,000",
    cta: "Start planning"
  },
  ur: {
    greet: (n) => `السلام علیکم، ${n}`,
    title: "راہی میں خوش آمدید",
    sub: "شمالی پاکستان کے لیے آپ کا سمارٹ سفری ساتھی۔ بتائیں کہاں، کب اور کس کے ساتھ جانا ہے، باقی راہی سنبھال لے گا۔",
    ph: "مثلاً: پانچ دن سکردو، چار دوست، ساٹھ ہزار روپے",
    cta: "پلان بنائیں"
  }
};

const TRAVELLER_TYPES = [
  { id: "friends", label: "Friends" },
  { id: "family", label: "Family" },
  { id: "couple", label: "Couple" },
  { id: "solo", label: "Solo" }
];

function Hero({ traveller }) {
  return `
  <section class="home-hero" aria-labelledby="heroTitle">
    ${HeroSlides()}
    <div class="hero-inner">
      <div class="hero-top">
        <form class="glass-field hero-search" id="heroSearch" role="search">
          <label class="visually-hidden" for="heroSearchInput">Search destinations</label>
          ${svgIcon("search")}
          <input id="heroSearchInput" type="search" placeholder="Search destinations, e.g. Hunza" autocomplete="off">
        </form>
        <div class="hero-actions">
          <div class="lang-toggle" role="group" aria-label="Language">
            <button type="button" data-lang="en" aria-pressed="true">EN</button>
            <button type="button" data-lang="ur" aria-pressed="false" lang="ur">اردو</button>
          </div>
          <a href="#itinerary" class="glass-btn" data-bell-link aria-label="Trip reminders">${svgIcon("bell")}<span class="bell-count" data-bell-count hidden></span></a>
          <a href="#profile" class="glass-chip"><span class="chip-initial" data-user-initial aria-hidden="true"></span><span class="chip-name" data-user-first></span><span class="visually-hidden">, profile</span>${svgIcon("chevronDown", { size: 16 })}</a>
        </div>
      </div>

      ${HeroStrip()}

      <div class="hero-body">
        <div class="hero-copy">
          <div class="hero-text" id="heroText">
            <p class="greet-pill" data-hero="greet"></p>
            <h1 id="heroTitle" data-hero="title"></h1>
            <p class="hero-sub" data-hero="sub"></p>
          </div>
          <form class="prompt-box" id="heroPrompt" novalidate>
            <label class="visually-hidden" for="heroPromptInput">Describe your trip: where, when, with whom and your budget</label>
            <button type="button" class="mic-btn" id="heroMic" aria-label="Speak your trip" aria-pressed="false" hidden>
              <svg class="ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>
            </button>
            <input id="heroPromptInput" name="q" type="text" maxlength="500" autocomplete="off" aria-describedby="heroPromptHint">
            <button type="submit" class="r-btn r-btn-primary r-btn-lg" data-hero="cta"></button>
          </form>
          <p class="visually-hidden" id="heroPromptHint">Raahi's planning team will build the plan below.</p>
          <div class="trav-row">
            <span class="trav-label" id="travLabel">Travelling as</span>
            <div class="trav-chips" role="group" aria-labelledby="travLabel">
              ${TRAVELLER_TYPES.map(t => `<button type="button" class="t-chip" data-trav="${t.id}" aria-pressed="${t.id === traveller}">${t.label}</button>`).join("")}
            </div>
          </div>
        </div>
        <p class="hero-tagline" aria-hidden="true"><span>Dream it…</span><span class="accent">Plan it…</span><span>Travel it…</span></p>
      </div>

      ${QuickTripBar()}

      <div class="hero-live">
        <div class="live-head"><h2 class="live-title" id="liveTitle">Roads & weather</h2><span id="liveMeta"></span></div>
        <div class="live-grid" id="liveGrid"></div>
      </div>
    </div>
  </section>`;
}

/* Swap hero copy between English and Urdu (RTL, Nastaliq) */
function applyHeroLang(lang, name) {
  const ur = lang === "ur";
  const t = HERO_TEXT[ur ? "ur" : "en"];
  const text = document.getElementById("heroText"), form = document.getElementById("heroPrompt");
  if (!text || !form) return;
  [text, form].forEach(el => {
    el.lang = ur ? "ur" : "en";
    el.dir = ur ? "rtl" : "ltr";
    el.classList.toggle("is-ur", ur);
  });
  text.querySelector('[data-hero="greet"]').innerHTML = t.greet(`<bdi>${esc(name)}</bdi>`);
  text.querySelector('[data-hero="title"]').textContent = t.title;
  text.querySelector('[data-hero="sub"]').textContent = t.sub;
  form.querySelector("input").placeholder = t.ph;
  form.querySelector('[data-hero="cta"]').textContent = t.cta;
  document.querySelectorAll("[data-lang]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lang === (ur ? "ur" : "en"))));
}

/* ---------------- Planning team ---------------- */
const AGENTS = [
  { id: "places", name: "Places", icon: "mapPin", role: "Picks spots by season, ratings and what your group likes" },
  { id: "roads", name: "Roads & weather", icon: "cloudSun", role: "Checks KKH, mountain passes and the forecast" },
  { id: "safety", name: "Safety & health", icon: "shield", role: "Altitude, cold, hospitals and emergency numbers" },
  { id: "food", name: "Food & activities", icon: "utensils", role: "Local food, things to do, do's and don'ts" },
  { id: "budget", name: "Budget", icon: "wallet", role: "Adds up flights, stays and jeeps, then splits it" }
];
const AGENT_STATE_LABEL = { ready: "Ready", waiting: "Waiting", working: "Working…", done: "Done" };

function AgentCard(agent, st = { state: "ready", result: null }) {
  const text = st.state === "done" && st.result ? st.result : agent.role;
  return `<article class="agent-card is-${st.state}" data-agent="${agent.id}">
    <div class="agent-top"><span class="agent-ico">${svgIcon(agent.icon)}</span><span class="agent-state"><span class="dot" aria-hidden="true"></span>${AGENT_STATE_LABEL[st.state]}</span></div>
    <h3 class="agent-name">${esc(agent.name)}</h3>
    <p class="agent-text">${esc(text)}</p>
  </article>`;
}

/* ---------------- Upcoming trip ---------------- */
const SHORT_COST_KEYS = { "Transportation": "Transport", "Accommodation": "Stay", "Activities & Sightseeing": "Activities", "Local Transport": "Local transport", "Emergency Fund (10%)": "Emergency fund", "Other / Shopping (5%)": "Other" };

function dayTileInfo(day, destName) {
  const items = day.items || [];
  const visit = items.find(i => /^(visit|explore)\s+/i.test(i));
  const place = visit ? visit.replace(/^(visit|explore)\s+/i, "") : destName;
  const note = items.find(i => i !== visit) || "";
  return { place, note };
}

function countdownBox(trip) {
  const n = daysUntil(trip.startDate);
  if (n === null) return `<div class="countdown is-muted"><b>–</b><span>Date not set</span></div>`;
  if (n > 0) return `<div class="countdown"><b>${n}</b><span>${n === 1 ? "day" : "days"} to go</span></div>`;
  const day = 1 - n;
  if (day <= trip.days) return `<div class="countdown"><b class="small-b">Day ${day}</b><span>of ${trip.days}</span></div>`;
  return `<div class="countdown is-muted"><b class="small-b">Done</b><span>Trip ended</span></div>`;
}

function TripCard(trip, { loading = false } = {}) {
  if (loading) {
    return `<section class="r-card upcoming-card" id="homeTrip" aria-labelledby="tripTitle" aria-busy="true">
      <p class="eyebrow">Upcoming trip</p><h2 class="card-h" id="tripTitle">Raahi is drafting your plan…</h2>
      <div class="day-tiles" aria-hidden="true">${Array.from({ length: 5 }, () => `<div class="day-tile"><span class="sk sk-line w-50"></span><span class="sk sk-line w-75"></span><span class="sk sk-line w-100"></span></div>`).join("")}</div>
      <span class="sk sk-line w-75" aria-hidden="true"></span><span class="sk sk-bar" aria-hidden="true"></span>
    </section>`;
  }
  if (!trip || !trip.budget) {
    return `<section class="r-card upcoming-card is-empty" id="homeTrip" aria-labelledby="tripTitle">
      <p class="eyebrow">Upcoming trip</p>
      <div class="up-empty">
        <span class="up-empty-ico">${svgIcon("route", { size: 26 })}</span>
        <h2 class="card-h" id="tripTitle">No trip planned yet</h2>
        <p class="muted mt-2 mb-0">Describe your trip in the box above and Raahi will draft it, or plan it yourself step by step. Your next trip will show up here.</p>
        <div class="up-actions"><a class="r-btn r-btn-outline" href="#plan">${svgIcon("compass", { size: 18 })}Plan step by step</a><a class="r-btn r-btn-outline" href="#trips">${svgIcon("suitcase", { size: 18 })}My trips</a></div>
      </div>
    </section>`;
  }
  const b = trip.budget;
  const days = (trip.itinerary || []).slice(0, 5);
  const more = Math.max(0, (trip.itinerary || []).length - days.length);
  const cap = trip.budgetPP ? trip.budgetPP * trip.people : 0;
  const pct = cap ? Math.min(100, Math.round(b.total / cap * 100)) : 0;
  const top = [...(b.breakdown || [])].sort((x, y) => y.value - x.value).slice(0, 3)
    .map(x => `${SHORT_COST_KEYS[x.key] || x.key} ${fmtPKR(x.value)}`).join(" · ");
  return `<section class="r-card upcoming-card" id="homeTrip" aria-labelledby="tripTitle">
    <div class="up-head">
      <div class="min-w-0">
        <p class="eyebrow">${trip.status === "Planning" ? "Draft plan" : "Upcoming trip"}</p>
        <h2 class="card-h" id="tripTitle">${esc(trip.destName)} trip</h2>
        <p class="up-meta"><span>${svgIcon("calendar", { size: 16 })}${esc(fmtDateRange(trip.startDate, trip.days))}</span><span>${svgIcon("users", { size: 16 })}${esc(peopleLabel(trip.people))}</span></p>
      </div>
      ${countdownBox(trip)}
    </div>
    <ol class="day-tiles" aria-label="First days of the plan">
      ${days.map(d => { const x = dayTileInfo(d, trip.destName); return `<li class="day-tile"><span class="day-n">DAY ${d.day}</span><span class="day-place">${esc(x.place)}</span><span class="day-note">${esc(x.note)}</span></li>`; }).join("")}
    </ol>
    ${more ? `<p class="up-more">+ ${more} more ${more === 1 ? "day" : "days"} in the full plan</p>` : ""}
    <div class="up-budget">
      <p class="budget-line">Estimated cost <b>${fmtPKR(b.total)}</b>${cap ? ` of ${fmtPKR(cap)} budget` : ""}</p>
      ${cap ? `<div class="meter ${b.total > cap ? "is-over" : ""}" role="progressbar" aria-label="Estimated cost as a share of your budget" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>`
        : `<p class="budget-none">No budget set for this trip. <a href="#budget">Set one in Budget tracker</a></p>`}
      <p class="budget-break">${top ? `${top} · ` : ""}<b>${fmtPKR(b.perPerson)}</b> per person</p>
    </div>
    <div class="up-actions">
      <a class="r-btn r-btn-primary" href="#itinerary" data-open-trip="${esc(trip.id)}">Open full plan</a>
      <a class="r-btn r-btn-outline" href="${whatsappHref(tripShareText(trip))}" target="_blank" rel="noopener noreferrer">${svgIcon("share", { size: 18 })}Share on WhatsApp<span class="visually-hidden"> (opens in a new tab)</span></a>
    </div>
  </section>`;
}

/* ---------------- Raahi noticed ---------------- */
function TipsCard(tips) {
  return `<section class="r-card tips-card" id="homeTips" aria-labelledby="tipsTitle">
    <h2 class="card-h" id="tipsTitle">Raahi noticed</h2>
    <ul class="tip-items">
      ${tips.map(t => `<li class="tip-item"><p>${esc(t.text)}</p><a class="tip-link" href="${t.href}">${esc(t.link)}${svgIcon("arrowRight", { size: 16 })}</a></li>`).join("")}
    </ul>
    <form class="followup" id="tipsAsk" autocomplete="off">
      <label class="visually-hidden" for="tipsAskInput">Ask Raahi a follow-up question</label>
      <input class="r-input" id="tipsAskInput" name="q" type="text" maxlength="500" placeholder="Ask a follow-up, e.g. cheaper stays?">
      <button type="submit" class="icon-btn-tint" aria-label="Send to Ask Raahi">${svgIcon("send", { size: 18 })}</button>
    </form>
  </section>`;
}

/* ---------------- Destination card ---------------- */
function DestinationCard(d) {
  const road = UiData.roadStatus(d.id);
  return `<article class="dest-tile">
    <div class="dest-img">${img(d.img, "")}</div>
    <div class="dest-body">
      <h3 class="dest-name"><button type="button" class="dest-open" data-dest="${d.id}">${esc(d.name)}</button></h3>
      <p class="dest-region">${esc(d.region)}</p>
      <div class="dest-pills"><span class="pill-accent">${esc(shortBest(d.bestTime))}</span>${road ? StatusPill(road, `Road ${STATUS_LABELS[road].toLowerCase()}`) : ""}</div>
    </div>
  </article>`;
}
