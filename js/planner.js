/* =========================================================
   Planner engine: budget, accommodation, transport, itinerary
   Pure functions — easy to move to a Flask endpoint later
   (POST /api/plan with the trip preferences as JSON).
   ========================================================= */

const fmtPKR = (n) => "PKR " + Math.round(n).toLocaleString("en-PK");
const roundK = (n) => Math.round(n / 1000) * 1000;
const findDest = (q) => {
  if (!q) return null;
  q = String(q).toLowerCase();
  return TTA_DATA.destinations.find(d =>
    d.id === q || d.name.toLowerCase() === q ||
    q.includes(d.name.toLowerCase()) || q.includes(d.id) ||
    (d.id === "naran" && (q.includes("naran") || q.includes("kaghan"))) ||
    (d.id === "fairy" && q.includes("fairy")) ||
    (d.id === "neelum" && q.includes("neelum"))
  ) || null;
};

const Planner = {
  /* ---------- Accommodation ---------- */
  accommodations(destId, type = null) {
    const d = findDest(destId);
    if (!d) return [];
    // id uses the template's original index so it stays stable across filters
    return TTA_DATA.accommodationTemplates
      .map((t, i) => [t, i])
      .filter(([t]) => !type || t.type === type)
      .map(([t, i]) => ({
        id: `${d.id}-${i}`,
        destId: d.id,
        type: t.type,
        name: t.name.replace("{D}", d.name),
        location: `${d.name}, ${d.region}`,
        price: Math.round(t.base * d.priceMult / 100) * 100,
        perBed: !!t.perBed,
        rating: t.rating,
        facilities: t.facilities,
        guests: t.guests,
        img: t.img,
        sample: true
      }));
  },

  unitsNeeded(acc, people) {
    return Math.max(1, Math.ceil(people / (acc.perBed ? 1 : acc.guests)));
  },

  /* ---------- Transport ---------- */
  transportOptions(destId, people) {
    const d = findDest(destId);
    if (!d) return [];
    const km = d.distanceKm * 2; // round trip
    const opts = [];
    const cars = Math.ceil(people / 4);
    opts.push({
      id: "car", label: "Car (rental with driver)", icon: "fa-car",
      cost: roundK(km * 70 * cars + 4000 * cars * Math.max(1, Math.ceil(d.roadHours / 10))),
      duration: `${d.roadHours} h each way`,
      info: `${cars} car(s) for ${people} traveller(s). Driver stay & fuel included in estimate.`
    });
    opts.push({
      id: "bus", label: "Bus (AC coach)", icon: "fa-bus",
      cost: roundK(km * 9 * people),
      duration: `${Math.round(d.roadHours * 1.2)} h each way`,
      info: "Daewoo / NATCO / local coaches from Islamabad / Rawalpindi."
    });
    const vehicles = Math.ceil(people / 5);
    opts.push({
      id: "private", label: "Private Vehicle", icon: "fa-car-side",
      cost: roundK(km * 32 * vehicles),
      duration: `${d.roadHours} h each way`,
      info: `Fuel & tolls for ${vehicles} vehicle(s). Make sure your car suits mountain roads.`
    });
    if (d.flight.available) {
      opts.push({
        id: "airplane", label: "Airplane", icon: "fa-plane",
        cost: roundK(d.flight.oneWay * 2 * people),
        duration: `${d.flight.hours} h flight${d.flight.note ? " + road" : ""}`,
        info: (d.flight.note || "PIA / domestic flights from Islamabad.") + " Flights are weather-dependent and often cancelled — keep a buffer day."
      });
    } else {
      opts.push({
        id: "airplane", label: "Airplane", icon: "fa-plane", unavailable: true,
        cost: 0, duration: "—", info: `No regular flights to ${d.name}. Road travel recommended.`
      });
    }
    return opts;
  },

  recommendTransport(destId, people, budgetPP, pref) {
    const opts = this.transportOptions(destId, people).filter(o => !o.unavailable);
    if (pref) {
      const p = opts.find(o => o.id === pref);
      if (p) return p;
    }
    const perPerson = (o) => o.cost / people;
    if (budgetPP && budgetPP < 30000) return opts.find(o => o.id === "bus");
    if (people >= 4) return opts.find(o => o.id === "car");
    return opts.sort((a, b) => perPerson(a) - perPerson(b))[0];
  },

  /* ---------- Budget ---------- */
  budget(trip) {
    const d = findDest(trip.destination);
    if (!d) return null;
    const people = Math.max(1, +trip.people || 1);
    const days = Math.max(1, +trip.days || 1);
    const nights = Math.max(1, days - 1);
    const m = d.priceMult;

    // transport
    const tOpts = this.transportOptions(d.id, people);
    let t = tOpts.find(o => o.id === trip.transport && !o.unavailable) || this.recommendTransport(d.id, people, trip.budgetPP);
    const transport = t.cost;

    // accommodation
    let acc = trip.hotel ? this.accommodations(d.id).find(a => a.id === trip.hotel) : null;
    if (!acc) {
      const list = this.accommodations(d.id, trip.accommodation || "hotel");
      acc = list.sort((a, b) => a.price - b.price)[Math.min(1, list.length - 1)];
    }
    const units = this.unitsNeeded(acc, people);
    const hotel = acc.price * units * nights;

    // food
    const diet = (trip.diet || "").toLowerCase();
    const foodPP = 2500 * m * (acc.type === "camping" ? 0.9 : 1) * (diet.includes("veg") ? 0.85 : 1);
    const food = foodPP * people * days;

    // activities
    const acts = (TTA_DATA.attractions[d.id] || []).filter(a =>
      !trip.activities || !trip.activities.length || a.tags.some(tg => trip.activities.includes(tg)));
    const actAvg = acts.length ? acts.reduce((s, a) => s + a.cost, 0) / acts.length : 1000;
    const activities = Math.max(800, actAvg) * people * Math.max(1, days - 1);

    // local transport
    const jeeps = Math.ceil(people / 6);
    const local = (d.jeepRegion ? 9000 : 5000) * m * jeeps * Math.max(1, days - 1);

    const subtotal = transport + hotel + food + activities + local;
    const emergency = subtotal * 0.10;
    const other = subtotal * 0.05;
    const total = subtotal + emergency + other;

    const breakdown = [
      { key: "Transportation", value: transport, icon: "fa-bus", color: "#38bdf8" },
      { key: "Accommodation", value: hotel, icon: "fa-hotel", color: "#6366f1" },
      { key: "Food", value: food, icon: "fa-utensils", color: "#f59e0b" },
      { key: "Activities & Sightseeing", value: activities, icon: "fa-mountain-sun", color: "#22c55e" },
      { key: "Local Transport", value: local, icon: "fa-shuttle-van", color: "#ec4899" },
      { key: "Emergency Fund (10%)", value: emergency, icon: "fa-kit-medical", color: "#ef4444" },
      { key: "Other / Shopping (5%)", value: other, icon: "fa-bag-shopping", color: "#a78bfa" }
    ].map(b => ({ ...b, value: roundK(b.value) }));

    const low = roundK(total * 0.92), high = roundK(total * 1.12);
    const pp = total / people;
    let verdict = null;
    if (trip.budgetPP) {
      const diff = trip.budgetPP - pp;
      verdict = diff >= 0
        ? { ok: true, text: `Fits your budget of ${fmtPKR(trip.budgetPP)} per person (≈ ${fmtPKR(diff)} spare each).` }
        : { ok: false, text: `About ${fmtPKR(-diff)} per person over your budget of ${fmtPKR(trip.budgetPP)}. Try a guest house/hostel, bus travel or fewer days.` };
    }

    return {
      total: roundK(total), low, high,
      perPerson: roundK(pp), perPersonLow: roundK(low / people), perPersonHigh: roundK(high / people),
      daily: roundK(total / days), people, days, nights,
      breakdown, transportUsed: t, accUsed: acc, units, verdict
    };
  },

  /* ---------- Attractions by interest ---------- */
  suggestions(destId, interests = []) {
    const list = TTA_DATA.attractions[findDest(destId)?.id] || [];
    if (!interests.length) return list;
    return [...list].sort((a, b) =>
      b.tags.filter(t => interests.includes(t)).length - a.tags.filter(t => interests.includes(t)).length);
  },

  /* ---------- Itinerary ---------- */
  itinerary(trip) {
    const d = findDest(trip.destination);
    if (!d) return [];
    const days = Math.max(1, +trip.days || 1);
    const sugg = this.suggestions(d.id, trip.activities || []);
    const foods = TTA_DATA.foods[d.id] || TTA_DATA.foods.default;
    const start = trip.startDate ? new Date(trip.startDate) : null;
    const plan = [];
    let si = 0;
    for (let i = 1; i <= days; i++) {
      const date = start ? new Date(start.getTime() + (i - 1) * 86400000) : null;
      const items = [];
      if (i === 1) {
        items.push(`Depart & arrive in ${d.name} (${trip.transport === "airplane" && d.flight.available ? "flight" : "road trip"})`);
        items.push("Hotel check-in & rest (acclimatise if at high altitude)");
        items.push(`Evening walk in ${d.name} bazaar — try ${foods[0].name}`);
      } else if (i === days && days > 1) {
        items.push("Breakfast & souvenir shopping (dry fruits, local crafts)");
        items.push("Hotel check-out");
        items.push("Departure towards home");
      } else {
        const a1 = sugg[si++ % sugg.length], a2 = sugg[si++ % sugg.length];
        if (a1) items.push(`Visit ${a1.name}`);
        if (a2 && a2 !== a1) items.push(`Explore ${a2.name}`);
        items.push(`Dinner: ${foods[i % foods.length].name}`);
      }
      plan.push({ day: i, date: date ? date.toISOString().slice(0, 10) : null, items, done: false, notes: "" });
    }
    return plan;
  },

  /* ---------- Build full trip object ---------- */
  build(prefs) {
    const d = findDest(prefs.destination);
    const trip = {
      id: prefs.id || "trip_" + Date.now().toString(36),
      destination: d ? d.id : prefs.destination,
      destName: d ? d.name : prefs.destination,
      people: +prefs.people || 1,
      days: +prefs.days || 3,
      startDate: prefs.startDate || "",
      transport: prefs.transport || "",
      accommodation: prefs.accommodation || "hotel",
      hotel: prefs.hotel || "",
      budgetPP: +prefs.budgetPP || 0,
      activities: prefs.activities || [],
      health: prefs.health || "",
      diet: prefs.diet || "",
      status: prefs.status || "Planning",
      bookings: prefs.bookings || [],
      reminders: prefs.reminders || [],
      createdAt: prefs.createdAt || new Date().toISOString()
    };
    const b = this.budget(trip);
    if (b) {
      if (!trip.transport) trip.transport = b.transportUsed.id;
      trip.hotel = trip.hotel || b.accUsed.id;
      trip.budget = b;
    }
    trip.itinerary = prefs.itinerary && prefs.itinerary.length === trip.days ? prefs.itinerary : this.itinerary(trip);
    if (!trip.reminders.length) {
      trip.reminders = [
        { text: "Confirm hotel booking", done: false },
        { text: "Check weather & road status", done: false },
        { text: "Pack medicines & warm clothes", done: false },
        { text: "Keep CNIC copies for all travellers", done: false }
      ];
    }
    return trip;
  },

  healthAdvice(text, destId) {
    const d = findDest(destId);
    const t = (text || "").toLowerCase();
    const out = [];
    if (!t || /^(no|none|nothing|nahi|na)\b/.test(t)) {
      out.push("No special requirements noted. Still carry a basic first-aid kit.");
    }
    if (/asthma|breath|lung/.test(t)) out.push("Asthma: carry inhalers in hand luggage; high altitude and cold air can trigger symptoms. Ask your doctor before travelling above 2,500 m.");
    if (/heart|bp|blood pressure|hypertension|cardiac/.test(t)) out.push("Heart / blood pressure: altitude can raise BP. Consult your doctor before the trip and avoid strenuous hikes.");
    if (/diabet|sugar/.test(t)) out.push("Diabetes: carry extra medication & glucose snacks; insulin should be kept cool but not frozen.");
    if (/pregnan/.test(t)) out.push("Pregnancy: please consult your gynaecologist; avoid long bumpy jeep rides and very high altitude.");
    if (/allerg/.test(t)) out.push("Allergies: carry prescribed antihistamines / epinephrine and inform restaurants about allergens.");
    if (/child|kid|baby|infant/.test(t)) out.push("Children: plan shorter travel days, carry ORS and kids' medicines, and dress them in layers.");
    if (/elder|old|senior|knee|joint|wheelchair|disab/.test(t)) out.push("Mobility needs: choose ground-floor rooms and avoid long hikes; jeep tracks can be tough on joints.");
    if (/motion|vomit|car sick/.test(t)) out.push("Motion sickness: take tablets 30 min before mountain drives and sit in front seats.");
    if (d && parseInt(d.altitude) >= 2000) out.push(`${d.name} is at ${d.altitude}. Ascend gradually, rest on day 1 and watch for headache, nausea or breathlessness (signs of altitude sickness).`);
    out.push("This is general travel guidance, not a medical diagnosis. Please consult a qualified doctor for personal medical advice.");
    return out;
  }
};
