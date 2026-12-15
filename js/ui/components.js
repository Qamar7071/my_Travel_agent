/* =========================================================
   Raahi UI components (return HTML strings)
   Sidebar (mobile drawer) · Navbar · Hero · StatusPill · LiveTile · AgentCard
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

/* ---------------- Logo / Sidebar (drawer) / Navbar ---------------- */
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
        <button type="button" class="side-action" data-logout>${svgIcon("logout", { size: 18 })}<span>Log out</span></button>
      </div>
    </div>`;
}

/* Desktop top navigation: main pages as pills, the rest under "More".
   Below 1200px only the logo, actions and the menu button (opens the drawer) show. */
const NAV_PRIMARY = ["home", "plan", "assistant", "destinations", "hotels"];
const NAV_DOTS = { assistant: "green", roads: "blue" };

function Navbar() {
  const all = NAV_GROUPS.flatMap(g => g.items);
  const dot = (page) => NAV_DOTS[page] ? `<span class="nav-dot is-${NAV_DOTS[page]}" aria-hidden="true"></span>` : "";
  const pill = (i) => `<li><a class="nav-pill" href="${i.href}" data-page="${i.page}">${dot(i.page)}${i.label}</a></li>`;
  const more = NAV_GROUPS
    .map(g => ({ ...g, items: g.items.filter(i => !NAV_PRIMARY.includes(i.page)) }))
    .filter(g => g.items.length);
  return `
    <button type="button" class="icon-btn menu-toggle" id="menuToggle" aria-label="Open menu" aria-controls="sidebar" aria-expanded="false">${svgIcon("menu")}</button>
    <a href="#home" class="logo" aria-label="Raahi home">${Logo()}</a>
    <nav class="nav-pills" aria-label="Main navigation">
      <ul>
        ${NAV_PRIMARY.map(p => pill(all.find(i => i.page === p))).join("")}
        <li class="dropdown">
          <button type="button" class="nav-pill nav-more" data-bs-toggle="dropdown" aria-expanded="false">More${svgIcon("chevronDown", { size: 16 })}</button>
          <div class="dropdown-menu nav-menu">
            ${more.map(g => `<h2 class="dropdown-header">${g.label}</h2>
              ${g.items.map(i => `<a class="dropdown-item" href="${i.href}" data-page="${i.page}">${svgIcon(i.icon, { size: 18 })}<span>${i.label}</span>${dot(i.page)}${i.count ? `<span class="nav-count" data-trip-count></span>` : ""}</a>`).join("")}`).join("")}
          </div>
        </li>
      </ul>
    </nav>
    <div class="nav-actions">
      <a href="#destinations" class="icon-btn" aria-label="Search destinations">${svgIcon("search")}</a>
      <a href="#itinerary" class="icon-btn" data-bell-link aria-label="Trip reminders">${svgIcon("bell")}<span class="bell-count" data-bell-count hidden></span></a>
      <div class="dropdown">
        <button type="button" class="user-chip" data-bs-toggle="dropdown" aria-expanded="false"><span class="avatar" data-user-avatar aria-hidden="true"></span><span class="user-chip-name" data-user-first></span><span class="visually-hidden">, account menu</span>${svgIcon("chevronDown", { size: 16 })}</button>
        <div class="dropdown-menu dropdown-menu-end nav-menu">
          <div class="nav-menu-user"><b data-user-full></b><small data-user-place></small></div>
          <a class="dropdown-item" href="#profile" data-page="profile">${svgIcon("user", { size: 18 })}<span>Profile</span></a>
          <a class="dropdown-item" href="#trips" data-page="trips">${svgIcon("suitcase", { size: 18 })}<span>My trips</span><span class="nav-count" data-trip-count></span></a>
          <a class="dropdown-item" href="#settings" data-page="settings">${svgIcon("sliders", { size: 18 })}<span>Settings</span></a>
          <hr class="dropdown-divider">
          <button type="button" class="dropdown-item" data-logout>${svgIcon("logout", { size: 18 })}<span>Log out</span></button>
        </div>
      </div>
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
    if (title) title.innerHTML = live ? "Live roads &amp; <em>weather</em>" : "Roads &amp; <em>weather</em>";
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
// Decorative background photo (alt=""). A light haze at the top keeps the dark headline
// readable and a shade at the bottom carries the white trust row.
// If the photo fails to load, the solid --hero colour shows instead.
const HERO_PHOTO = `<img class="hero-photo" src="css/img/hero-valley.jpg"
      srcset="css/img/hero-valley-1200.jpg 1200w, css/img/hero-valley.jpg 1920w"
      sizes="(max-width: 1279.98px) 100vw, 1240px" width="1920" height="1280"
      alt="" fetchpriority="high" decoding="async" onerror="this.remove()">
    <div class="hero-haze" aria-hidden="true"></div>`;

// Copy is fixed text: title is the only HTML (for the serif accent), the name is escaped by the caller.
const HERO_TEXT = {
  en: {
    title: "Explore more. <em>Travel smart.</em><br>Discover better.",
    sub: (n) => `Assalam o Alaikum, ${n}. Tell Raahi where, when and with whom, and it plans the route, stays, food and budget for Northern Pakistan.`,
    trip: "Your trip",
    who: "Travelling as",
    ph: "e.g. 5 days in Skardu, 4 friends, PKR 60,000",
    cta: "Start planning"
  },
  ur: {
    title: "راہی میں خوش آمدید",
    sub: (n) => `السلام علیکم، ${n}۔ شمالی پاکستان کے لیے آپ کا سمارٹ سفری ساتھی۔ بتائیں کہاں، کب اور کس کے ساتھ جانا ہے، باقی راہی سنبھال لے گا۔`,
    trip: "آپ کا سفر",
    who: "کس کے ساتھ",
    ph: "مثلاً: پانچ دن سکردو، چار دوست، ساٹھ ہزار روپے",
    cta: "پلان بنائیں"
  }
};

const HERO_TRUST = ["24/7 AI travel assistant", "Budgets in PKR", "Roads & weather checks"];

const TRAVELLER_TYPES = [
  { id: "friends", label: "Friends" },
  { id: "family", label: "Family" },
  { id: "couple", label: "Couple" },
  { id: "solo", label: "Solo" }
];

function Hero({ traveller }) {
  return `
  <section class="home-hero" aria-labelledby="heroTitle">
    ${HERO_PHOTO}
    <div class="hero-inner">
      <div class="hero-text" id="heroText">
        <p class="hero-badge" lang="en" dir="ltr">${svgIcon("compass", { size: 16 })}<span>AI trip planner for Northern Pakistan</span></p>
        <h1 class="hero-title" id="heroTitle" data-hero="title"></h1>
        <p class="hero-sub" data-hero="sub"></p>
      </div>

      <div class="planner">
        <div class="planner-bar">
          <span class="planner-dots" aria-hidden="true"><i></i><i></i><i></i></span>
          <span class="planner-name">raahi · trip planner</span>
          <div class="lang-toggle" role="group" aria-label="Language">
            <button type="button" data-lang="en" aria-pressed="true">EN</button>
            <button type="button" data-lang="ur" aria-pressed="false" lang="ur">اردو</button>
          </div>
        </div>
        <div class="planner-card">
          <form class="planner-form" id="heroPrompt" novalidate>
            <div class="pf-field pf-trip">
              <label for="heroPromptInput" data-hero="trip"></label>
              <div class="pf-input">${svgIcon("mapPin", { size: 18 })}<input id="heroPromptInput" name="q" type="text" maxlength="500" autocomplete="off" aria-describedby="heroPromptHint"></div>
            </div>
            <div class="pf-field pf-who">
              <label for="heroTrav" data-hero="who"></label>
              <div class="pf-input">${svgIcon("users", { size: 18 })}
                <select id="heroTrav" name="trav">${TRAVELLER_TYPES.map(t => `<option value="${t.id}"${t.id === traveller ? " selected" : ""}>${t.label}</option>`).join("")}</select>
                ${svgIcon("chevronDown", { size: 16, cls: "pf-caret" })}
              </div>
            </div>
            <button type="submit" class="pf-go">${svgIcon("search", { size: 18 })}<span data-hero="cta"></span></button>
          </form>
          <p class="visually-hidden" id="heroPromptHint">Describe where, when, with whom and your budget. Raahi's planning team will build the plan below.</p>
          <p class="planner-foot">Not sure where to go? <a href="#destinations">Browse destinations${svgIcon("arrowRight", { size: 16 })}</a></p>
        </div>
      </div>

      <ul class="hero-trust">${HERO_TRUST.map(t => `<li>${svgIcon("check", { size: 16 })}${esc(t)}</li>`).join("")}</ul>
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
  text.querySelector('[data-hero="title"]').innerHTML = t.title;
  text.querySelector('[data-hero="sub"]').innerHTML = t.sub(`<bdi>${esc(name)}</bdi>`);
  form.querySelector('[data-hero="trip"]').textContent = t.trip;
  form.querySelector('[data-hero="who"]').textContent = t.who;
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
    <h2 class="card-h" id="tipsTitle">Raahi <em>noticed</em></h2>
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
