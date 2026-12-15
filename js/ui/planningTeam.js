/* =========================================================
   "Raahi's planning team": UI state for the 5 agent cards.
   ---------------------------------------------------------
   Sends the request through the EXISTING chat function
   (Chat.send → POST /api/chat). The stream's per-tool events
   stay inside Chat.aiReply, so the cards use the fallback:
   agents switch to "Working…" one after another (~900 ms)
   while the request is pending, then each card is filled
   from the final trip (the "trip:updated" event chatbot.js
   already dispatches). A missing field keeps the role text.
   Nothing here invents results.
   ========================================================= */

const TEAM_STEP_MS = 900;

/* Card text from the finished plan. null → the card keeps its role text. */
function agentResults(trip) {
  const d = findDest(trip.destination);
  const items = (trip.itinerary || []).flatMap(x => x.items || []);
  const pick = (re) => [...new Set(items.map(i => (i.match(re) || [])[1]).filter(Boolean).map(s => s.trim()))].slice(0, 3);
  const places = pick(/^(?:visit|explore)\s+(.+)$/i);
  const dishes = pick(/(?:dinner:|\btry)\s+(.+)$/i);
  const b = trip.budget || {};
  const t = b.transportUsed;
  const hospital = (d?.hospitals || []).find(h => h.type === "Hospital");
  return {
    places: places.length ? `In your plan: ${places.join(", ")}.` : null,
    roads: t ? `${t.label}, ${t.duration}.${d?.weather ? " " + d.weather : ""}` : null,
    safety: d ? `${d.name} is at ${d.altitude}.${hospital ? ` Nearest hospital: ${hospital.name}.` : ""} Rescue 1122.` : null,
    food: dishes.length ? `Try ${dishes.join(", ")}.` : null,
    budget: b.total ? `${fmtPKR(b.total)} in total, ${fmtPKR(b.perPerson)} per person.` : null
  };
}

const PlanningTeam = {
  state: null,
  timers: [],

  fresh(phase = "idle") {
    const agents = {};
    AGENTS.forEach(a => { agents[a.id] = { state: phase === "running" ? "waiting" : "ready", result: null }; });
    return { phase, agents, started: 0, done: 0, trip: null, lastPrompt: this.state?.lastPrompt || "" };
  },

  isBusy() { return !!this.state && (this.state.phase === "running" || this.state.phase === "finishing"); },

  clearTimers() { this.timers.forEach(clearTimeout); this.timers = []; },

  statusText() {
    const s = this.state;
    if (s.phase === "running") return `Planning… ${Math.max(1, s.started)} of ${AGENTS.length}`;
    if (s.phase === "finishing") return `Planning… ${AGENTS.length} of ${AGENTS.length}`;
    if (s.phase === "done") return "Plan ready";
    return "Ready";
  },

  progress() {
    const s = this.state, n = AGENTS.length;
    if (s.phase === "running") return Math.round(s.started / n * 85);
    if (s.phase === "finishing") return 85 + Math.round(s.done / n * 15);
    return s.phase === "done" ? 100 : 0;
  },

  resultHtml() {
    const s = this.state;
    if (s.phase === "done" && s.trip) {
      const t = s.trip, b = t.budget || {};
      const money = b.total ? ` ${fmtPKR(b.total)} for ${peopleLabel(t.people)}, ${fmtPKR(b.perPerson)} each.` : "";
      return `<div class="plan-banner">
        <span class="banner-ico">${svgIcon("check", { size: 18 })}</span>
        <p>Your ${t.days}-day ${esc(t.destName)} plan is ready.${esc(money)}</p>
        <div class="banner-actions">
          <a class="r-btn r-btn-outline" href="#itinerary" data-open-trip="${esc(t.id)}">Open plan</a>
          <a class="r-btn r-btn-outline" href="${whatsappHref(tripShareText(t))}" target="_blank" rel="noopener noreferrer">${svgIcon("share", { size: 18 })}Share on WhatsApp<span class="visually-hidden"> (opens in a new tab)</span></a>
        </div>
      </div>`;
    }
    if (s.phase === "noplan") {
      return `<div class="team-note">${svgIcon("info")}<p>Raahi answered in the chat but hasn't built a plan yet. It may need a few more details.</p><a class="link-teal" href="#assistant">Continue in Ask Raahi${svgIcon("arrowRight", { size: 16 })}</a></div>`;
    }
    return "";
  },

  html() {
    if (!this.state) this.state = this.fresh();
    const s = this.state;
    const busy = this.isBusy();
    return `<section class="r-card team-card" id="teamCard" aria-labelledby="teamTitle">
      <div class="card-head">
        <h2 class="card-h" id="teamTitle">Raahi's <em>planning team</em></h2>
        <span class="team-status ${busy ? "is-running" : s.phase === "done" ? "is-done" : ""}" id="teamStatus" role="status" aria-live="polite">${this.statusText()}</span>
        <button type="button" class="r-btn r-btn-outline team-run" id="teamRun" ${busy ? 'aria-disabled="true"' : ""}>${s.phase === "done" ? `${svgIcon("route", { size: 18 })}Run again` : `${svgIcon("users", { size: 18 })}Watch them plan`}</button>
      </div>
      <div class="agent-grid" id="agentGrid">${AGENTS.map(a => AgentCard(a, s.agents[a.id])).join("")}</div>
      <div class="team-progress" role="progressbar" aria-label="Planning progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${this.progress()}"><span style="width:${this.progress()}%"></span></div>
      <div id="teamResult">${this.resultHtml()}</div>
    </section>`;
  },

  /* Update the card in place (keeps focus on the button) */
  paint() {
    const card = document.getElementById("teamCard");
    if (!card) return;
    const s = this.state, busy = this.isBusy();
    const status = card.querySelector("#teamStatus");
    const text = this.statusText();
    if (status.textContent !== text) status.textContent = text;
    status.className = `team-status ${busy ? "is-running" : s.phase === "done" ? "is-done" : ""}`;
    const btn = card.querySelector("#teamRun");
    btn.innerHTML = s.phase === "done" ? `${svgIcon("route", { size: 18 })}Run again` : `${svgIcon("users", { size: 18 })}Watch them plan`;
    busy ? btn.setAttribute("aria-disabled", "true") : btn.removeAttribute("aria-disabled");
    card.querySelector("#agentGrid").innerHTML = AGENTS.map(a => AgentCard(a, s.agents[a.id])).join("");
    const bar = card.querySelector(".team-progress");
    bar.setAttribute("aria-valuenow", this.progress());
    bar.firstElementChild.style.width = this.progress() + "%";
    card.querySelector("#teamResult").innerHTML = this.resultHtml();
  },

  setPhase(phase) {
    this.state.phase = phase;
    document.dispatchEvent(new CustomEvent("raahi:team", { detail: { phase } }));
  },

  /* message: the full text sent to the assistant (prompt + traveller type) */
  async run(message) {
    if (!message) return;
    if (this.isBusy() || Chat.busy) { toast("Raahi is still working on your last request.", "warning"); return; }
    // Without the AI agent the offline assistant asks step by step, so continue there.
    if (!Backend.ai) { askAssistant(message); return; }

    this.clearTimers();
    this.state = this.fresh("running");
    this.state.lastPrompt = message;
    this.setPhase("running");
    this.paint();
    const s = this.state;
    AGENTS.forEach((a, i) => this.timers.push(setTimeout(() => {
      if (s !== this.state || s.phase !== "running") return;
      s.agents[a.id].state = "working";
      s.started = i + 1;
      this.paint();
    }, i * TEAM_STEP_MS)));

    let trip = null;
    const onTrip = (e) => { if (e.detail) trip = e.detail; };
    document.addEventListener("trip:updated", onTrip);
    try {
      if (!Chat.state) Chat.load();
      await Chat.send(message);           // existing function: streams POST /api/chat
    } catch (e) {
      /* Chat shows its own error message in the conversation */
    } finally {
      document.removeEventListener("trip:updated", onTrip);
    }
    if (s !== this.state) return;
    this.clearTimers();
    if (trip && trip.budget) this.finish(trip); else this.noPlan();
  },

  finish(trip) {
    const s = this.state;
    s.trip = trip;
    s.started = AGENTS.length;
    this.setPhase("finishing");
    const results = agentResults(trip);
    AGENTS.forEach((a, i) => this.timers.push(setTimeout(() => {
      if (s !== this.state) return;
      s.agents[a.id] = { state: "done", result: results[a.id] || null };
      s.done = i + 1;
      if (s.done === AGENTS.length) this.setPhase("done");
      this.paint();
    }, (i + 1) * 180)));
    this.paint();
  },

  noPlan() {
    const s = this.state;
    AGENTS.forEach(a => { s.agents[a.id] = { state: "ready", result: null }; });
    this.setPhase("noplan");
    this.paint();
  }
};
