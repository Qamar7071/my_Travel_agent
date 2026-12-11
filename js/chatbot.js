/* =========================================================
   AI Travel Assistant (rule-based conversational engine)
   ---------------------------------------------------------
   The engine collects trip details step by step, remembers
   answers, lets users change them, and builds a plan with
   Planner. To plug in a real AI API later, replace
   Chat.reply() with a fetch() to your Flask endpoint
   (e.g. POST /api/chat {history, answers}) — the UI stays.
   ========================================================= */

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* Tiny, safe markdown renderer for AI replies (escape first, then format) */
function mdToHtml(src) {
  const inline = (t) => t
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<i>$2</i>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  const out = [];
  let list = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of esc(src).split("\n")) {
    const line = raw.trimEnd();
    let m;
    if ((m = line.match(/^\s*[-*•]\s+(.*)$/))) { if (list !== "ul") { close(); out.push('<ul class="md-list">'); list = "ul"; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    if ((m = line.match(/^\s*\d+[.)]\s+(.*)$/))) { if (list !== "ol") { close(); out.push('<ol class="md-list">'); list = "ol"; } out.push(`<li>${inline(m[1])}</li>`); continue; }
    close();
    if ((m = line.match(/^#{1,6}\s+(.*)$/))) { out.push(`<div class="md-h">${inline(m[1])}</div>`); continue; }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { out.push('<hr class="md-hr">'); continue; }
    out.push(line ? `<div>${inline(line)}</div>` : '<div class="md-gap"></div>');
  }
  close();
  return out.join("");
}

const nowTime = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const WORD_NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, ek: 1, do: 2, teen: 3, char: 4, paanch: 5, panch: 5, chay: 6, saat: 7, aath: 8, nau: 9, das: 10 };

function parseNumber(text) {
  const t = text.toLowerCase().replace(/,/g, "");
  const m = t.match(/(\d+(\.\d+)?)\s*(k|thousand|hazar|hazaar|lakh|lac|lacs|lakhs)?/);
  if (m) {
    let n = parseFloat(m[1]);
    const unit = m[3];
    if (unit && /^(k|thousand|hazar|hazaar)$/.test(unit)) n *= 1000;
    if (unit && /^(lakh|lac|lacs|lakhs)$/.test(unit)) n *= 100000;
    return n;
  }
  for (const [w, n] of Object.entries(WORD_NUM)) if (new RegExp(`\\b${w}\\b`).test(t)) return n;
  return null;
}

const STEPS = ["destination", "people", "days", "startDate", "transport", "accommodation", "budgetPP", "activities", "health", "diet"];

const FIELD_WORDS = {
  destination: /destination|place|location|go to|visit|city|instead of/,
  people: /people|persons|person|travell?ers|members|pax|group|log|adults/,
  days: /days|day|nights|duration|week/,
  startDate: /date|start|when|leave on|departure/,
  transport: /transport|travel by|bus|car|plane|flight|airplane|aeroplane|vehicle/,
  accommodation: /accommodation|stay|hotel|hostel|camp|guest ?house|room/,
  budgetPP: /budget|money|cost|spend|pkr|rs/,
  activities: /activit|interest|enjoy|hobby|like to do/,
  health: /health|medical|medicine|special need|disease|condition/,
  diet: /diet|food preference|vegetarian|veg|allerg|spicy|gluten/
};

const Chat = {
  state: null,
  root: null,
  multi: new Set(),
  recognition: null,

  load() {
    this.state = Store.get(userKey("chat")) || { messages: [], answers: {}, step: 0, done: false, editing: null };
    return this.state;
  },
  save() { Store.set(userKey("chat"), this.state); },

  userName() {
    const u = Auth.currentUser();
    return u ? u.name.split(" ")[0] : "Traveller";
  },

  /* ------------------ Mounting & rendering ------------------ */
  mount(container, opts = {}) {
    this.load();
    this.root = container;
    container.innerHTML = `
      <div class="chat-box ${opts.compact ? "compact" : ""}">
        <div class="chat-messages" id="chatMessages" aria-live="polite"></div>
        <div class="chat-chips" id="chatChips"></div>
        <div class="chat-attach-preview d-none" id="chatPreview"></div>
        <form class="chat-input" id="chatForm" autocomplete="off">
          <button type="button" class="chat-icon-btn" id="chatReset" title="Start a new conversation"><i class="fa-solid fa-rotate-right"></i></button>
          <button type="button" class="chat-icon-btn ${Backend.ai && Backend.vision ? "" : "d-none"}" id="chatAttach" title="Attach a photo"><i class="fa-solid fa-paperclip"></i></button>
          <input type="file" id="chatFile" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
          <input type="text" id="chatText" placeholder="${Backend.ai ? "Ask anything — English, اردو or Roman Urdu..." : "Type your message..."}" aria-label="Message">
          <button type="button" class="chat-icon-btn" id="chatMic" title="Voice input"><i class="fa-solid fa-microphone"></i></button>
          <button type="submit" class="chat-send" title="Send"><i class="fa-solid fa-paper-plane"></i></button>
        </form>
      </div>`;
    this.msgsEl = container.querySelector("#chatMessages");
    this.chipsEl = container.querySelector("#chatChips");
    container.querySelector("#chatForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const inp = container.querySelector("#chatText");
      const v = inp.value.trim();
      if (!v && !this.pendingImage) return;
      if (this.busy) { toast("Please wait — I'm still answering.", "warning"); return; }
      inp.value = "";
      this.send(v);
    });
    container.querySelector("#chatAttach").addEventListener("click", () => container.querySelector("#chatFile").click());
    container.querySelector("#chatFile").addEventListener("change", (e) => { this.attach(e.target.files[0]); e.target.value = ""; });
    container.querySelector("#chatMic").addEventListener("click", () => this.voice());
    container.querySelector("#chatReset").addEventListener("click", () => {
      if (this.busy) return;
      if (confirm("Start a new trip conversation? Your saved trips will stay safe.")) this.reset();
    });
    container.addEventListener("click", (e) => this.onClick(e));

    if (!this.state.messages.length) this.greet();
    else { this.renderAll(); this.renderChips(); }
  },

  renderAll() {
    if (!this.msgsEl) return;
    this.msgsEl.innerHTML = this.state.messages.map(m => this.bubble(m)).join("");
    this.scroll();
  },

  bubble(m) {
    const avatar = m.from === "bot"
      ? `<div class="chat-avatar bot"><i class="fa-solid fa-robot"></i></div>`
      : `<div class="chat-avatar user"><i class="fa-solid fa-user"></i></div>`;
    const body = m.html || esc(m.text).replace(/\n/g, "<br>");
    return `<div class="msg ${m.from}">${m.from === "bot" ? avatar : ""}
      <div class="msg-bubble">${body}<span class="msg-time">${m.time || ""}${m.from === "user" ? ' <i class="fa-solid fa-check-double"></i>' : ""}</span></div>
      ${m.from === "user" ? avatar : ""}</div>`;
  },

  scroll() { if (this.msgsEl) this.msgsEl.scrollTop = this.msgsEl.scrollHeight; },

  push(msg) {
    msg.time = nowTime();
    this.state.messages.push(msg);
    if (this.state.messages.length > 200) this.state.messages = this.state.messages.slice(-200);
    this.save();
    if (this.msgsEl) {
      this.msgsEl.insertAdjacentHTML("beforeend", this.bubble(msg));
      this.scroll();
    }
  },

  bot(textOrHtml, { html = false, chips = null, multi = false, delay = 650 } = {}) {
    return new Promise((resolve) => {
      this.state.chips = null;
      this.renderChips();
      let typing;
      if (this.msgsEl) {
        this.msgsEl.insertAdjacentHTML("beforeend", `<div class="msg bot typing-row"><div class="chat-avatar bot"><i class="fa-solid fa-robot"></i></div><div class="msg-bubble typing"><span></span><span></span><span></span></div></div>`);
        typing = this.msgsEl.lastElementChild;
        this.scroll();
      }
      setTimeout(() => {
        typing && typing.remove();
        this.push(html ? { from: "bot", html: textOrHtml } : { from: "bot", text: textOrHtml });
        this.state.chips = chips ? { items: chips, multi } : null;
        this.save();
        this.renderChips();
        resolve();
      }, delay);
    });
  },

  renderChips() {
    if (!this.chipsEl) return;
    const c = this.state.chips;
    this.multi = new Set();
    if (!c) { this.chipsEl.innerHTML = ""; return; }
    this.chipsEl.innerHTML = c.items.map(ch =>
      `<button type="button" class="chip" data-chip="${esc(ch.value || ch.label)}" ${c.multi ? 'data-multi="1"' : ""}>
        ${ch.icon ? `<i class="fa-solid ${ch.icon}"></i>` : ""} ${esc(ch.label)}</button>`).join("") +
      (c.multi ? `<button type="button" class="chip chip-go" data-chip-done="1"><i class="fa-solid fa-check"></i> Continue</button>` : "");
  },

  onClick(e) {
    const chip = e.target.closest("[data-chip]");
    if (chip && this.chipsEl.contains(chip)) {
      if (chip.dataset.multi) {
        chip.classList.toggle("active");
        const v = chip.dataset.chip;
        this.multi.has(v) ? this.multi.delete(v) : this.multi.add(v);
      } else this.send(chip.dataset.chip);
      return;
    }
    if (e.target.closest("[data-chip-done]")) {
      if (!this.multi.size) { toast("Select at least one option, or type your answer.", "warning"); return; }
      this.send([...this.multi].join(", "));
      return;
    }
    const act = e.target.closest("[data-chat-action]");
    if (act) {
      const a = act.dataset.chatAction;
      if (a === "save") this.saveTrip();
      else if (a.startsWith("#")) location.hash = a;
      else this.send(a);
    }
  },

  /* ------------------ Voice input ------------------ */
  voice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast("Voice input isn't supported in this browser. Try Chrome or Edge.", "warning"); return; }
    const btn = this.root.querySelector("#chatMic");
    if (this.recognition) { this.recognition.stop(); return; }
    const r = new SR();
    r.lang = "en-US"; r.interimResults = false;
    r.onresult = (ev) => {
      const text = ev.results[0][0].transcript;
      this.root.querySelector("#chatText").value = text;
    };
    r.onend = () => { btn.classList.remove("listening"); this.recognition = null; };
    r.onerror = () => toast("Couldn't hear you — please allow microphone access.", "danger");
    btn.classList.add("listening");
    this.recognition = r;
    r.start();
  },

  /* ------------------ Conversation flow ------------------ */
  reset() {
    if (Backend.ai) Backend.push("POST", "/api/chat/reset");
    this.state = { messages: [], answers: {}, step: 0, done: false, editing: null };
    this.save();
    this.renderAll();
    this.greet();
  },

  greet() {
    const n = this.userName();
    if (Backend.ai) {
      return this.bot(`Hello ${n}! 👋 Welcome to Raahi. I'm your AI travel manager — tell me where you'd like to go, or ask me anything (English, اردو or Roman Urdu). I can plan your trip, compare stays and transport, check live weather and roads, and manage your whole itinerary.`, {
        chips: [{ label: "Plan a trip to Skardu", icon: "fa-mountain" }, { label: "Best place for a family trip?", icon: "fa-people-roof" }, { label: "Hunza ka mausam is hafte?", icon: "fa-cloud-sun" }, { label: "Cheap 3-day trip from Islamabad", icon: "fa-wallet" }], delay: 400
      });
    }
    this.bot(`Hello ${n}! 👋 Welcome to Raahi. I'm your personal travel manager. Where would you like to travel today?`, {
      chips: TTA_DATA.destinations.map(d => ({ label: d.name, icon: "fa-location-dot" })), delay: 400
    });
  },

  question(field) {
    const a = this.state.answers;
    const d = findDest(a.destination);
    switch (field) {
      case "destination":
        return this.bot("Where would you like to go?", { chips: TTA_DATA.destinations.map(x => ({ label: x.name, icon: "fa-location-dot" })) });
      case "people":
        return this.bot(`Excellent choice! ${d ? d.name + " — " + d.tagline.toLowerCase() + "." : ""} How many people are travelling?`, {
          chips: [{ label: "Just me", value: "1" }, { label: "2" }, { label: "3" }, { label: "4" }, { label: "5" }, { label: "6+", value: "6" }]
        });
      case "days":
        return this.bot(`Great! How many days do you want to spend in ${d ? d.name : "there"}?`, {
          chips: [{ label: "3 days", value: "3" }, { label: "4 days", value: "4" }, { label: "5 days", value: "5" }, { label: "7 days", value: "7" }]
        });
      case "startDate":
        return this.bot("When are you planning to start? You can type a date (e.g. 2026-12-15) or pick one:", {
          chips: [{ label: "This weekend" }, { label: "Next week" }, { label: "Next month" }, { label: "Not decided yet" }]
        });
      case "transport": {
        const chips = TTA_DATA.transportModes.filter(t => t.id !== "airplane" || (d && d.flight.available))
          .map(t => ({ label: t.label.replace(" (rental with driver)", ""), value: t.id, icon: t.icon }));
        return this.bot("Perfect! Which transportation do you prefer?" + (d && !d.flight.available ? ` (No regular flights to ${d.name}, so road options only.)` : ""), { chips });
      }
      case "accommodation":
        return this.bot("What type of accommodation do you prefer?", {
          chips: TTA_DATA.accommodationTypes.map(t => ({ label: t.label, value: t.id, icon: t.icon }))
        });
      case "budgetPP":
        return this.bot("What is your estimated budget per person (PKR)?", {
          chips: [{ label: "PKR 20,000", value: "20000" }, { label: "PKR 35,000", value: "35000" }, { label: "PKR 50,000", value: "50000" }, { label: "PKR 80,000+", value: "80000" }, { label: "Not sure", value: "not sure" }]
        });
      case "activities":
        return this.bot("What kind of activities do you enjoy? Select all that apply, then press Continue.", {
          chips: TTA_DATA.interests.map(i => ({ label: i.label, value: i.id, icon: i.icon })), multi: true
        });
      case "health":
        return this.bot("Does anyone travelling with you have any health requirements or special needs? (e.g. asthma, BP, diabetes, kids, elderly)", {
          chips: [{ label: "No, everyone is fine", value: "none" }, { label: "Asthma" }, { label: "Blood pressure" }, { label: "Diabetes" }, { label: "Travelling with kids" }, { label: "Elderly travellers" }]
        });
      case "diet":
        return this.bot("Last one! Any dietary preferences or food allergies?", {
          chips: [{ label: "No preference" }, { label: "Vegetarian" }, { label: "No spicy food" }, { label: "Nut allergy" }, { label: "Gluten-free" }]
        });
    }
  },

  /* Parse a value for a field. Returns {ok, value, msg} */
  parse(field, text) {
    const t = text.toLowerCase().trim();
    const a = this.state.answers;
    switch (field) {
      case "destination": {
        const d = findDest(t);
        return d ? { ok: true, value: d.id } : { ok: false, msg: `I currently plan trips to ${TTA_DATA.destinations.map(x => x.name).join(", ")}. Which one would you like?` };
      }
      case "people": {
        if (/just me|alone|solo|myself|only me|akela/.test(t)) return { ok: true, value: 1 };
        if (/couple|two of us|wife|husband/.test(t) && !/\d/.test(t)) return { ok: true, value: 2 };
        const n = parseNumber(t);
        if (n && n >= 1 && n <= 60) return { ok: true, value: Math.round(n) };
        return { ok: false, msg: "Please tell me the number of travellers (1–60)." };
      }
      case "days": {
        if (/weekend/.test(t)) return { ok: true, value: 2 };
        if (/\bweek\b/.test(t) && !/\d/.test(t)) return { ok: true, value: 7 };
        const n = parseNumber(t);
        if (n && n >= 1 && n <= 30) return { ok: true, value: Math.round(n) };
        return { ok: false, msg: "How many days? Please enter a number between 1 and 30." };
      }
      case "startDate": {
        const today = new Date();
        const iso = (dt) => dt.toISOString().slice(0, 10);
        if (/not|skip|later|decid|unsure|don't know/.test(t)) return { ok: true, value: "" };
        if (/weekend/.test(t)) { const d = new Date(today); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); return { ok: true, value: iso(d) }; }
        if (/next week/.test(t)) { const d = new Date(today); d.setDate(d.getDate() + 7); return { ok: true, value: iso(d) }; }
        if (/next month/.test(t)) { const d = new Date(today); d.setMonth(d.getMonth() + 1); return { ok: true, value: iso(d) }; }
        if (/tomorrow/.test(t)) { const d = new Date(today); d.setDate(d.getDate() + 1); return { ok: true, value: iso(d) }; }
        const dt = new Date(text);
        if (!isNaN(dt) && /\d/.test(t)) {
          if (dt < new Date(iso(today))) return { ok: false, msg: "That date is in the past. Please choose an upcoming date." };
          return { ok: true, value: iso(dt) };
        }
        return { ok: false, msg: "I couldn't read that date. Try a format like 2026-12-15, or say 'not decided yet'." };
      }
      case "transport": {
        let v = null;
        if (/plane|air|flight|fly|jahaz/.test(t)) v = "airplane";
        else if (/private|own|my car|personal/.test(t)) v = "private";
        else if (/bus|coach|daewoo/.test(t)) v = "bus";
        else if (/car|taxi|rent|gaadi|gari/.test(t)) v = "car";
        if (!v) return { ok: false, msg: "Please choose: Car, Bus, Airplane or Private Vehicle." };
        const d = findDest(a.destination);
        if (v === "airplane" && d && !d.flight.available) return { ok: false, msg: `Sorry, there are no regular flights to ${d.name}. Would you prefer Car, Bus or Private Vehicle?` };
        return { ok: true, value: v };
      }
      case "accommodation": {
        let v = null;
        if (/hostel|dorm/.test(t)) v = "hostel";
        else if (/camp|tent|glamp/.test(t)) v = "camping";
        else if (/guest|cottage|home ?stay/.test(t)) v = "guesthouse";
        else if (/hotel|resort/.test(t)) v = "hotel";
        return v ? { ok: true, value: v } : { ok: false, msg: "Please choose Hotel, Hostel, Camping or Guest House." };
      }
      case "budgetPP": {
        if (/not sure|no idea|skip|any|flexible/.test(t)) return { ok: true, value: 0 };
        const n = parseNumber(t);
        if (n && n >= 1000) return { ok: true, value: Math.round(n) };
        if (n && n < 1000) return { ok: true, value: Math.round(n * 1000) }; // "50" -> 50k
        return { ok: false, msg: "Please enter an amount in PKR, e.g. 40000 or 40k." };
      }
      case "activities": {
        if (/all|everything|sab/.test(t)) return { ok: true, value: TTA_DATA.interests.map(i => i.id) };
        const keys = { mountains: /mountain|peak|pahar/, lakes: /lake|jheel|river/, hiking: /hik|trek|walk/, photography: /photo|camera|picture/, adventure: /adventure|jeep|rafting|thrill|ski/, historical: /histor|fort|heritage|museum/, nature: /nature|forest|green|meadow/, peaceful: /peace|calm|quiet|relax/ };
        const v = Object.entries(keys).filter(([, re]) => re.test(t)).map(([k]) => k);
        return v.length ? { ok: true, value: v } : { ok: false, msg: "Pick one or more: Mountains, Lakes, Hiking, Photography, Adventure, Historical Places, Nature, Peaceful Places." };
      }
      case "health":
        return { ok: true, value: /^(no|none|nothing|nope|everyone is fine|no, everyone is fine|nahi)/.test(t) ? "" : text.trim().slice(0, 300) };
      case "diet":
        return { ok: true, value: /no pref|none|anything|no$/.test(t) ? "" : text.trim().slice(0, 120) };
    }
    return { ok: false };
  },

  label(field, v) {
    if (v === "" || v === 0 || v == null || (Array.isArray(v) && !v.length)) return "Not specified";
    switch (field) {
      case "destination": return findDest(v)?.name || v;
      case "transport": return TTA_DATA.transportModes.find(t => t.id === v)?.label || v;
      case "accommodation": return TTA_DATA.accommodationTypes.find(t => t.id === v)?.label || v;
      case "budgetPP": return fmtPKR(v) + " / person";
      case "activities": return v.map(x => TTA_DATA.interests.find(i => i.id === x)?.label || x).join(", ");
      case "days": return v + " days";
      case "people": return v + (v == 1 ? " person" : " people");
      default: return String(v);
    }
  },

  detectField(t) {
    for (const f of STEPS) if (FIELD_WORDS[f].test(t)) return f;
    if (findDest(t)) return "destination";
    return null;
  },

  /* ------------------ Main entry point ------------------ */
  async send(text) {
    text = (text || "").trim();
    if (this.busy) { toast("Please wait — I'm still answering.", "warning"); return; }
    if (Backend.ai) {
      const image = this.pendingImage;
      this.clearAttachment();
      this.push(image ? { from: "user", html: `<img class="chat-photo" src="${image.thumb}" alt="Attached photo">${text ? `<div>${esc(text)}</div>` : ""}` } : { from: "user", text });
      this.state.chips = null; this.renderChips();
      return this.aiReply(text, image);
    }
    if (!text) return;
    this.push({ from: "user", text });
    this.state.chips = null; this.renderChips();
    await this.reply(text);
  },

  /* ------------------ Photo attachment (AI mode) ------------------ */
  attach(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return toast("Please attach a JPG, PNG, WEBP or GIF image.", "warning");
    if (file.size > 15 * 1024 * 1024) return toast("That photo is too large (max 15 MB).", "warning");
    const reader = new FileReader();
    reader.onload = () => {
      const im = new Image();
      im.onload = () => {
        const scale = (max) => { const r = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement("canvas"); c.width = Math.round(im.width * r); c.height = Math.round(im.height * r); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); return c; };
        const full = scale(1568).toDataURL("image/jpeg", 0.85);
        this.pendingImage = { media_type: "image/jpeg", data: full.split(",")[1], thumb: scale(260).toDataURL("image/jpeg", 0.7) };
        const pv = this.root.querySelector("#chatPreview");
        pv.innerHTML = `<img src="${this.pendingImage.thumb}" alt=""><span class="small">Photo attached</span><button type="button" class="btn btn-glass btn-xs ms-auto" id="chatUnattach"><i class="fa-solid fa-xmark"></i></button>`;
        pv.classList.remove("d-none");
        pv.querySelector("#chatUnattach").onclick = () => this.clearAttachment();
        this.root.querySelector("#chatText").focus();
      };
      im.onerror = () => toast("Couldn't read that image.", "danger");
      im.src = reader.result;
    };
    reader.readAsDataURL(file);
  },
  clearAttachment() {
    this.pendingImage = null;
    const pv = this.root && this.root.querySelector("#chatPreview");
    if (pv) { pv.innerHTML = ""; pv.classList.add("d-none"); }
  },

  /* ------------------ Real AI agent (Flask + Claude) ------------------ */
  cacheTrip(trip, saved) {
    Trips.setDraft(trip);
    if (saved) {
      // Server already stored it: update the local cache only (no extra upload)
      const list = Trips.all().filter(t => t.id !== trip.id);
      list.unshift(trip);
      Store.set(userKey("trips"), list);
    }
    Trips.setCurrent(trip.id);
    document.dispatchEvent(new CustomEvent("trip:updated", { detail: trip }));
  },

  followUpChips() {
    const t = Trips.current();
    return t && t.budget
      ? [{ label: "Day-by-day plan", icon: "fa-route" }, { label: "Cheaper options", icon: "fa-wallet" }, { label: "Packing list", icon: "fa-suitcase" }, { label: `Weather in ${t.destName} now`, icon: "fa-cloud-sun" }, { label: "Save my trip", icon: "fa-floppy-disk" }]
      : [{ label: "Plan a trip to Hunza", icon: "fa-mountain" }, { label: "Where should I go in December?", icon: "fa-snowflake" }, { label: "Budget trip for students", icon: "fa-wallet" }];
  },

  async aiReply(text, image) {
    this.busy = true;
    const sendBtn = this.root && this.root.querySelector(".chat-send");
    if (sendBtn) sendBtn.disabled = true;
    let md = "", card = "", status = null;
    const id = "ai" + Date.now();
    if (this.msgsEl) {
      this.msgsEl.insertAdjacentHTML("beforeend", `<div class="msg bot" id="${id}"><div class="chat-avatar bot"><i class="fa-solid fa-robot"></i></div>
        <div class="msg-bubble ai"><div class="ai-body"><div class="typing"><span></span><span></span><span></span></div></div><div class="ai-card"></div><div class="ai-status d-none"></div><span class="msg-time"></span></div></div>`);
      this.scroll();
    }
    const el = () => document.getElementById(id);
    const paint = () => {
      const e = el(); if (!e) return;
      if (md) e.querySelector(".ai-body").innerHTML = mdToHtml(md);
      e.querySelector(".ai-card").innerHTML = card;
      const st = e.querySelector(".ai-status");
      st.classList.toggle("d-none", !status);
      st.innerHTML = status ? `<i class="fa-solid fa-circle-notch fa-spin me-1"></i>${esc(status)}…` : "";
      this.scroll();
    };
    const handle = (ev) => {
      if (ev.type === "text") { md += ev.text; status = null; }
      else if (ev.type === "tool") status = ev.label;
      else if (ev.type === "trip") { this.cacheTrip(ev.trip, ev.saved); card = this.planCard(ev.trip, false, ev.saved); }
      else if (ev.type === "error") { md += (md ? "\n\n" : "") + "⚠️ " + ev.message; status = null; }
      paint();
    };
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, credentials: "same-origin",
        body: JSON.stringify({ message: text, image: image ? { media_type: image.media_type, data: image.data } : null }) });
      if (!r.ok) {
        const d = await r.json().catch(() => ({}));
        if (r.status === 503 && d.ai === false) {        // AI switched off on the server: fall back to the offline assistant
          Backend.ai = false; el() && el().remove();
          this.busy = false; if (sendBtn) sendBtn.disabled = false;
          toast("AI agent is offline — using the demo assistant.", "warning");
          return this.reply(text || "hello");
        }
        if (r.status === 401) { toast("Session expired — please log in again.", "danger"); setTimeout(() => location.replace("index.html"), 1200); }
        throw new Error(d.msg || `Request failed (${r.status})`);
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
          for (const line of chunk.split("\n")) {
            if (!line.startsWith("data: ")) continue;
            try { handle(JSON.parse(line.slice(6))); } catch (e) { /* ignore malformed event */ }
          }
        }
      }
    } catch (e) {
      handle({ type: "error", message: e.message || "Connection lost. Please try again." });
    } finally {
      status = null;
      if (!md && !card) md = "⚠️ I didn't get a reply. Please try again.";
      paint();
      const time = nowTime();
      const e = el();
      if (e) e.querySelector(".msg-time").textContent = time;
      this.state.messages.push({ from: "bot", html: mdToHtml(md) + card, time });
      if (this.state.messages.length > 200) this.state.messages = this.state.messages.slice(-200);
      this.state.chips = { items: this.followUpChips(), multi: false };
      this.save();
      this.renderChips();
      this.busy = false;
      if (sendBtn) sendBtn.disabled = false;
    }
  },

  async reply(text) {
    const t = text.toLowerCase();
    const s = this.state;

    // Global commands
    if (/^(restart|reset|start over|new trip|plan another|plan new)/.test(t)) {
      s.answers = {}; s.step = 0; s.done = false; s.editing = null; this.save();
      return this.bot("Sure, let's plan a new trip! Where would you like to go?", { chips: TTA_DATA.destinations.map(x => ({ label: x.name, icon: "fa-location-dot" })) });
    }
    if (/^(hi|hello|hey|salam|assalam|aoa)\b/.test(t) && !s.done && s.step === 0 && !findDest(t)) {
      return this.bot(`Hello ${this.userName()}! 😊 Tell me where you'd like to go and I'll handle the rest.`, { chips: TTA_DATA.destinations.map(x => ({ label: x.name, icon: "fa-location-dot" })) });
    }

    // Change previous answers: "change days to 7", "make it 3 people", "actually Hunza"
    const wantsChange = /\b(change|update|modify|edit|actually|instead|make it|switch|replace)\b/.test(t);
    if (wantsChange) {
      const field = this.detectField(t.replace(/\b(change|update|modify|edit|actually|instead|make it|switch|replace)\b/g, ""));
      if (field) {
        const p = this.parse(field, text.split(/\b(?:to|into)\b/i).pop());
        if (p.ok && field !== "health" && field !== "diet") {
          s.answers[field] = p.value; this.save();
          await this.bot(`Done! I've updated ${field === "budgetPP" ? "your budget" : field} to <b>${esc(this.label(field, p.value))}</b>.`, { html: true, delay: 500 });
          return s.done ? this.finish(true) : this.question(STEPS[s.step]);
        }
        s.editing = field; this.save();
        return this.question(field);
      }
      if (s.done) return this.bot("What would you like to change?", { chips: [{ label: "Destination", value: "change destination" }, { label: "Travellers", value: "change people" }, { label: "Days", value: "change days" }, { label: "Transport", value: "change transport" }, { label: "Stay", value: "change accommodation" }, { label: "Budget", value: "change budget" }, { label: "Activities", value: "change activities" }] });
    }

    // Answering a field that was opened for editing
    if (s.editing) {
      const field = s.editing;
      const p = this.parse(field, text);
      if (!p.ok) return this.bot(p.msg);
      s.answers[field] = p.value; s.editing = null; this.save();
      await this.bot(`Updated ✅ ${this.label(field, p.value)}.`, { delay: 400 });
      return s.done ? this.finish(true) : this.question(STEPS[s.step]);
    }

    // Collecting answers step by step
    if (!s.done) {
      const field = STEPS[s.step];
      const p = this.parse(field, text);
      if (!p.ok) return this.bot(p.msg, { chips: s.chips?.items });
      s.answers[field] = p.value;

      // Smart extraction on the first message: "Skardu, 5 people for 4 days"
      if (field === "destination") {
        const pm = t.match(/(\d+)\s*(people|persons|person|members|log|travell?ers|adults|friends)/);
        const dm = t.match(/(\d+)\s*(days|day|din)/);
        if (pm) s.answers.people = +pm[1];
        if (dm) s.answers.days = +dm[1];
      }
      // Advance to next unanswered step
      s.step++;
      while (s.step < STEPS.length && s.answers[STEPS[s.step]] !== undefined) s.step++;
      this.save();

      if (field === "health" && p.value) {
        const adv = Planner.healthAdvice(p.value, s.answers.destination).slice(0, -1);
        await this.bot(`Thank you for sharing. I'll keep that in mind:<ul class="mb-0 mt-1">${adv.map(x => `<li>${esc(x)}</li>`).join("")}</ul><small class="text-muted-2">General guidance only — please consult a qualified doctor for medical advice.</small>`, { html: true });
      }
      if (s.step >= STEPS.length) return this.finish(false);
      return this.question(STEPS[s.step]);
    }

    // After the plan is ready: answer questions
    return this.answerQuestion(t);
  },

  async finish(updated) {
    const s = this.state;
    s.done = true;
    const existing = s.tripId ? Trips.get(s.tripId) : null;
    const trip = Planner.build({ ...s.answers, id: s.tripId || undefined, status: existing ? existing.status : "Planning" });
    s.tripId = trip.id;
    this.save();
    Trips.setDraft(trip);
    // If this trip was already saved, keep it in sync
    if (Trips.get(trip.id)) Trips.save({ ...Trips.get(trip.id), ...trip });
    Trips.setCurrent(trip.id);
    document.dispatchEvent(new CustomEvent("trip:updated", { detail: trip }));

    await this.bot(this.planCard(trip, updated), { html: true, delay: 1100 });
    return this.bot("You can ask me anything about your trip, or change details anytime — e.g. “change days to 7” or “make it 3 people”.", {
      chips: [{ label: "Day-by-day plan", value: "show itinerary" }, { label: "Recommend hotels", value: "recommend hotels" }, { label: "Local food", value: "what food should we try" }, { label: "Transport options", value: "transport options" }, { label: "Weather & health", value: "weather and health tips" }, { label: "Change something", value: "change" }, { label: "Save trip", value: "save trip" }],
      delay: 500
    });
  },

  planCard(trip, updated, saved) {
    const b = trip.budget;
    const d = findDest(trip.destination);
    if (!b || !d) return "";
    const sug = Planner.suggestions(d.id, trip.activities).slice(0, 3);
    return `
      <div class="plan-card">
        <div class="plan-card-head" style="background-image:url('${d.img}')">
          <span><i class="fa-solid fa-location-dot"></i> ${esc(d.name)}</span>
        </div>
        <div class="p-2">
          <div class="fw-semibold mb-1">${updated ? "Your updated travel plan 🔄" : "Your personalised travel plan is ready! 🎉"}</div>
          <div class="plan-grid">
            <div><i class="fa-solid fa-users"></i> ${trip.people} traveller(s)</div>
            <div><i class="fa-solid fa-calendar-days"></i> ${trip.days} days${trip.startDate ? " from " + trip.startDate : ""}</div>
            <div><i class="fa-solid ${b.transportUsed.icon}"></i> ${esc(b.transportUsed.label)}</div>
            <div><i class="fa-solid fa-hotel"></i> ${esc(b.accUsed.name)}</div>
          </div>
          <div class="plan-budget">Estimated total: <b>${fmtPKR(b.low)} – ${fmtPKR(b.high)}</b><br>
            <small>≈ ${fmtPKR(b.perPersonLow)} – ${fmtPKR(b.perPersonHigh)} per person · ${fmtPKR(b.daily)} / day</small></div>
          ${b.verdict ? `<div class="small ${b.verdict.ok ? "text-success-2" : "text-warning-2"}"><i class="fa-solid ${b.verdict.ok ? "fa-circle-check" : "fa-triangle-exclamation"}"></i> ${esc(b.verdict.text)}</div>` : ""}
          <div class="small mt-1"><b>Top picks for you:</b> ${sug.map(x => esc(x.name)).join(" · ")}</div>
          <div class="small text-muted-2 mt-1"><i class="fa-solid fa-circle-info"></i> All prices are estimates. Listings are samples, not verified availability.</div>
          <div class="d-flex flex-wrap gap-1 mt-2">
            <button class="btn btn-gold btn-xs" data-chat-action="#itinerary"><i class="fa-solid fa-route"></i> Itinerary</button>
            <button class="btn btn-glass btn-xs" data-chat-action="#hotels"><i class="fa-solid fa-hotel"></i> Hotels</button>
            <button class="btn btn-glass btn-xs" data-chat-action="#budget"><i class="fa-solid fa-chart-pie"></i> Budget</button>
            ${saved ? `<span class="badge bg-success align-self-center"><i class="fa-solid fa-check"></i> Saved</span>` : `<button class="btn btn-glass btn-xs" data-chat-action="save"><i class="fa-solid fa-floppy-disk"></i> Save Trip</button>`}
          </div>
        </div>
      </div>`;
  },

  saveTrip() {
    const draft = Trips.current();
    if (!draft) { toast("Plan a trip first!", "warning"); return; }
    draft.status = draft.status === "Planning" ? "Upcoming" : draft.status;
    Trips.save(draft);
    Trips.setCurrent(draft.id);
    toast(`Trip to ${draft.destName} saved to My Trips ✈️`, "success");
    document.dispatchEvent(new CustomEvent("trip:updated", { detail: draft }));
  },

  async answerQuestion(t) {
    const trip = Trips.current();
    const d = findDest(trip?.destination);
    const helpChips = [{ label: "Itinerary", value: "show itinerary" }, { label: "Hotels", value: "recommend hotels" }, { label: "Food", value: "local food" }, { label: "Budget", value: "show budget" }, { label: "New trip", value: "new trip" }];
    if (!trip || !d) return this.finish(false);

    if (/save/.test(t)) { this.saveTrip(); return this.bot("Saved! You can find it under My Trips. Anything else?", { chips: helpChips }); }
    if (/itinerar|day by day|day-by-day|schedule|plan\b/.test(t)) {
      const html = `<b>Your ${trip.days}-day plan for ${esc(d.name)}</b>` + trip.itinerary.map(x =>
        `<div class="mt-1"><span class="badge bg-gold-soft">Day ${x.day}${x.date ? " · " + x.date : ""}</span><ul class="mb-0">${x.items.map(i => `<li>${esc(i)}</li>`).join("")}</ul></div>`).join("") +
        `<button class="btn btn-gold btn-xs mt-2" data-chat-action="#itinerary">Open Trip Manager</button>`;
      return this.bot(html, { html: true, chips: helpChips });
    }
    if (/hotel|hostel|stay|accommodation|camp|guest/.test(t)) {
      const list = Planner.accommodations(d.id, trip.accommodation).sort((a, b) => b.rating - a.rating).slice(0, 3);
      const html = `Here are my top <b>${esc(this.label("accommodation", trip.accommodation))}</b> picks in ${esc(d.name)} <span class="badge bg-warning text-dark">Sample listings</span>` +
        list.map(h => `<div class="mini-hotel"><img src="${h.img}" alt="" onerror="this.style.display='none'"><div><b>${esc(h.name)}</b><br><small>⭐ ${h.rating} · ${fmtPKR(h.price)}/${h.perBed ? "bed" : "night"} · up to ${h.guests} guest(s)</small></div></div>`).join("") +
        `<button class="btn btn-gold btn-xs mt-2" data-chat-action="#hotels">Compare & select</button>`;
      return this.bot(html, { html: true, chips: helpChips });
    }
    if (/food|eat|restaurant|khana|dish|cuisine/.test(t)) {
      const foods = (TTA_DATA.foods[d.id] || TTA_DATA.foods.default);
      const diet = (trip.diet || "").toLowerCase();
      const filtered = foods.filter(f => !(diet.includes("veg") && f.tags.includes("meat")) && !(diet.includes("nut") && f.tags.includes("nuts")) && !(diet.includes("gluten") && f.tags.includes("gluten")));
      const html = `Must-try food in ${esc(d.name)}${diet ? ` (filtered for: ${esc(trip.diet)})` : ""}:<ul class="mb-1">${(filtered.length ? filtered : foods).map(f => `<li><b>${esc(f.name)}</b> — ${esc(f.desc)} <small>(~${fmtPKR(f.price)})</small></li>`).join("")}</ul>
        Places to try: ${(TTA_DATA.restaurants[d.id] || []).map(esc).join(", ")}.`;
      return this.bot(html, { html: true, chips: helpChips });
    }
    if (/budget|cost|price|expens|kharcha|total/.test(t)) {
      const b = trip.budget;
      const html = `<b>Estimated budget</b> for ${trip.people} traveller(s), ${trip.days} days:<ul class="mb-1">${b.breakdown.map(x => `<li>${x.key}: ${fmtPKR(x.value)}</li>`).join("")}</ul><b>Total: ${fmtPKR(b.low)} – ${fmtPKR(b.high)}</b> (≈ ${fmtPKR(b.perPerson)}/person). <br><small class="text-muted-2">Estimates only.</small><br><button class="btn btn-gold btn-xs mt-2" data-chat-action="#budget">Open Budget Calculator</button>`;
      return this.bot(html, { html: true, chips: helpChips });
    }
    if (/transport|bus|car|flight|plane|travel by|reach|route|distance/.test(t)) {
      const opts = Planner.transportOptions(d.id, trip.people);
      const html = `Ways to reach ${esc(d.name)} from Islamabad (~${d.distanceKm} km):<ul class="mb-0">${opts.map(o => `<li><i class="fa-solid ${o.icon}"></i> <b>${esc(o.label)}</b>: ${o.unavailable ? "not available" : fmtPKR(o.cost) + " round trip · " + o.duration}</li>`).join("")}</ul>`;
      return this.bot(html, { html: true, chips: helpChips });
    }
    if (/weather|health|hospital|doctor|medicine|emergency|altitude|sick/.test(t)) {
      const adv = Planner.healthAdvice(trip.health, d.id);
      const html = `<b>Weather:</b> ${esc(d.weather)} Best time: ${esc(d.bestTime)}.<br><b>Health tips:</b><ul class="mb-1">${adv.map(x => `<li>${esc(x)}</li>`).join("")}</ul><b>Nearby medical help:</b> ${d.hospitals.map(h => esc(h.name)).join(", ")}.<br><b>Emergency:</b> Rescue 1122 · Police 15`;
      return this.bot(html, { html: true, chips: helpChips });
    }
    if (/thank|shukriya|great|awesome|nice|perfect/.test(t)) return this.bot(`You're welcome, ${this.userName()}! Have an amazing trip to ${d.name}. 🏔️`, { chips: helpChips });
    if (findDest(t) && findDest(t).id !== d.id) {
      this.state.answers.destination = findDest(t).id; this.save();
      await this.bot(`Switching your destination to ${findDest(t).name}.`, { delay: 400 });
      return this.finish(true);
    }
    return this.bot("I can help with your itinerary, hotels, food, budget, transport, weather and health tips — or you can change any detail of your trip. What would you like?", { chips: helpChips });
  }
};
