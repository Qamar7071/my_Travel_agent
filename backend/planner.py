"""Planner engine (Python port of js/planner.js).

Budget, accommodation, transport and itinerary calculations used by the
AI agent's tools. Keep the numbers in sync with js/planner.js so the
dashboard and the agent always agree.
All prices are ESTIMATES in PKR.
"""
from __future__ import annotations

import json
import math
import time
from datetime import date, timedelta
from pathlib import Path

DATA = json.loads((Path(__file__).parent / "data" / "travel_data.json").read_text(encoding="utf-8"))
DESTS = {d["id"]: d for d in DATA["destinations"]}
INTEREST_IDS = [i["id"] for i in DATA["interests"]]
TRANSPORT_IDS = [t["id"] for t in DATA["transportModes"]]
ACCOMMODATION_IDS = [a["id"] for a in DATA["accommodationTypes"]]


def round_k(n: float) -> int:
    # JS Math.round rounds .5 up; mirror that so both sides agree
    return int(math.floor(n / 1000 + 0.5)) * 1000


def find_dest(q: str | None):
    if not q:
        return None
    q = str(q).lower().strip()
    for d in DATA["destinations"]:
        name = d["name"].lower()
        if q in (d["id"], name) or name in q or d["id"] in q:
            return d
    if "naran" in q or "kaghan" in q:
        return DESTS["naran"]
    if "fairy" in q:
        return DESTS["fairy"]
    if "neelum" in q:
        return DESTS["neelum"]
    return None


# ---------------- Accommodation ----------------
def accommodations(dest_id: str, acc_type: str | None = None) -> list[dict]:
    d = find_dest(dest_id)
    if not d:
        return []
    out = []
    for i, t in enumerate(DATA["accommodationTemplates"]):
        if acc_type and t["type"] != acc_type:
            continue
        out.append({
            "id": f"{d['id']}-{i}",
            "destId": d["id"],
            "type": t["type"],
            "name": t["name"].replace("{D}", d["name"]),
            "location": f"{d['name']}, {d['region']}",
            "price": int(math.floor(t["base"] * d["priceMult"] / 100 + 0.5)) * 100,
            "perBed": bool(t.get("perBed")),
            "rating": t["rating"],
            "facilities": t["facilities"],
            "guests": t["guests"],
            "img": t["img"],
            "sample": True,
        })
    return out


def units_needed(acc: dict, people: int) -> int:
    return max(1, math.ceil(people / (1 if acc["perBed"] else acc["guests"])))


# ---------------- Transport ----------------
def transport_options(dest_id: str, people: int) -> list[dict]:
    d = find_dest(dest_id)
    if not d:
        return []
    km = d["distanceKm"] * 2
    cars = math.ceil(people / 4)
    vehicles = math.ceil(people / 5)
    opts = [
        {"id": "car", "label": "Car (rental with driver)", "icon": "fa-car",
         "cost": round_k(km * 70 * cars + 4000 * cars * max(1, math.ceil(d["roadHours"] / 10))),
         "duration": f"{d['roadHours']} h each way",
         "info": f"{cars} car(s) for {people} traveller(s). Driver stay & fuel included in estimate."},
        {"id": "bus", "label": "Bus (AC coach)", "icon": "fa-bus",
         "cost": round_k(km * 9 * people),
         "duration": f"{round(d['roadHours'] * 1.2)} h each way",
         "info": "Daewoo / NATCO / local coaches from Islamabad / Rawalpindi."},
        {"id": "private", "label": "Private Vehicle", "icon": "fa-car-side",
         "cost": round_k(km * 32 * vehicles),
         "duration": f"{d['roadHours']} h each way",
         "info": f"Fuel & tolls for {vehicles} vehicle(s). Make sure your car suits mountain roads."},
    ]
    f = d["flight"]
    if f.get("available"):
        opts.append({"id": "airplane", "label": "Airplane", "icon": "fa-plane",
                     "cost": round_k(f["oneWay"] * 2 * people),
                     "duration": f"{f['hours']} h flight" + (" + road" if f.get("note") else ""),
                     "info": (f.get("note") or "PIA / domestic flights from Islamabad.") +
                     " Flights are weather-dependent and often cancelled — keep a buffer day."})
    else:
        opts.append({"id": "airplane", "label": "Airplane", "icon": "fa-plane", "unavailable": True,
                     "cost": 0, "duration": "—", "info": f"No regular flights to {d['name']}. Road travel recommended."})
    return opts


def recommend_transport(dest_id: str, people: int, budget_pp: int = 0, pref: str | None = None) -> dict:
    opts = [o for o in transport_options(dest_id, people) if not o.get("unavailable")]
    if pref:
        for o in opts:
            if o["id"] == pref:
                return o
    if budget_pp and budget_pp < 30000:
        return next(o for o in opts if o["id"] == "bus")
    if people >= 4:
        return next(o for o in opts if o["id"] == "car")
    return sorted(opts, key=lambda o: o["cost"] / people)[0]


# ---------------- Attractions ----------------
def suggestions(dest_id: str, interests: list[str] | None = None) -> list[dict]:
    d = find_dest(dest_id)
    lst = DATA["attractions"].get(d["id"], []) if d else []
    interests = interests or []
    if not interests:
        return list(lst)
    return sorted(lst, key=lambda a: -len([t for t in a["tags"] if t in interests]))


# ---------------- Budget ----------------
def budget(trip: dict) -> dict | None:
    d = find_dest(trip.get("destination"))
    if not d:
        return None
    people = max(1, int(trip.get("people") or 1))
    days = max(1, int(trip.get("days") or 1))
    nights = max(1, days - 1)
    m = d["priceMult"]
    budget_pp = int(trip.get("budgetPP") or 0)

    t_opts = transport_options(d["id"], people)
    t = next((o for o in t_opts if o["id"] == trip.get("transport") and not o.get("unavailable")), None) \
        or recommend_transport(d["id"], people, budget_pp)
    transport = t["cost"]

    acc = None
    if trip.get("hotel"):
        acc = next((a for a in accommodations(d["id"]) if a["id"] == trip["hotel"]), None)
    if not acc:
        lst = sorted(accommodations(d["id"], trip.get("accommodation") or "hotel"), key=lambda a: a["price"])
        acc = lst[min(1, len(lst) - 1)]
    units = units_needed(acc, people)
    hotel = acc["price"] * units * nights

    diet = (trip.get("diet") or "").lower()
    food_pp = 2500 * m * (0.9 if acc["type"] == "camping" else 1) * (0.85 if "veg" in diet else 1)
    food = food_pp * people * days

    acts = [a for a in DATA["attractions"].get(d["id"], [])
            if not trip.get("activities") or any(tg in trip["activities"] for tg in a["tags"])]
    act_avg = sum(a["cost"] for a in acts) / len(acts) if acts else 1000
    activities = max(800, act_avg) * people * max(1, days - 1)

    jeeps = math.ceil(people / 6)
    local = (9000 if d["jeepRegion"] else 5000) * m * jeeps * max(1, days - 1)

    subtotal = transport + hotel + food + activities + local
    emergency, other = subtotal * 0.10, subtotal * 0.05
    total = subtotal + emergency + other

    breakdown = [
        {"key": "Transportation", "value": transport, "icon": "fa-bus", "color": "#38bdf8"},
        {"key": "Accommodation", "value": hotel, "icon": "fa-hotel", "color": "#6366f1"},
        {"key": "Food", "value": food, "icon": "fa-utensils", "color": "#f59e0b"},
        {"key": "Activities & Sightseeing", "value": activities, "icon": "fa-mountain-sun", "color": "#22c55e"},
        {"key": "Local Transport", "value": local, "icon": "fa-shuttle-van", "color": "#ec4899"},
        {"key": "Emergency Fund (10%)", "value": emergency, "icon": "fa-kit-medical", "color": "#ef4444"},
        {"key": "Other / Shopping (5%)", "value": other, "icon": "fa-bag-shopping", "color": "#a78bfa"},
    ]
    for b in breakdown:
        b["value"] = round_k(b["value"])

    low, high = round_k(total * 0.92), round_k(total * 1.12)
    pp = total / people
    verdict = None
    if budget_pp:
        diff = budget_pp - pp
        verdict = ({"ok": True, "text": f"Fits the budget of PKR {budget_pp:,} per person (about PKR {round(diff):,} spare each)."}
                   if diff >= 0 else
                   {"ok": False, "text": f"About PKR {round(-diff):,} per person over the budget of PKR {budget_pp:,}."})
    return {
        "total": round_k(total), "low": low, "high": high,
        "perPerson": round_k(pp), "perPersonLow": round_k(low / people), "perPersonHigh": round_k(high / people),
        "daily": round_k(total / days), "people": people, "days": days, "nights": nights,
        "breakdown": breakdown, "transportUsed": t, "accUsed": acc, "units": units, "verdict": verdict,
    }


# ---------------- Itinerary ----------------
def itinerary(trip: dict) -> list[dict]:
    d = find_dest(trip.get("destination"))
    if not d:
        return []
    days = max(1, int(trip.get("days") or 1))
    sugg = suggestions(d["id"], trip.get("activities") or [])
    foods = DATA["foods"].get(d["id"]) or DATA["foods"]["default"]
    start = None
    if trip.get("startDate"):
        try:
            start = date.fromisoformat(trip["startDate"])
        except ValueError:
            start = None
    plan, si = [], 0
    for i in range(1, days + 1):
        items = []
        if i == 1:
            road = "flight" if trip.get("transport") == "airplane" and d["flight"].get("available") else "road trip"
            items += [f"Depart & arrive in {d['name']} ({road})",
                      "Hotel check-in & rest (acclimatise if at high altitude)",
                      f"Evening walk in {d['name']} bazaar — try {foods[0]['name']}"]
        elif i == days and days > 1:
            items += ["Breakfast & souvenir shopping (dry fruits, local crafts)", "Hotel check-out", "Departure towards home"]
        else:
            if sugg:
                a1 = sugg[si % len(sugg)]; si += 1
                a2 = sugg[si % len(sugg)]; si += 1
                items.append(f"Visit {a1['name']}")
                if a2 is not a1:
                    items.append(f"Explore {a2['name']}")
            items.append(f"Dinner: {foods[i % len(foods)]['name']}")
        plan.append({"day": i, "date": (start + timedelta(days=i - 1)).isoformat() if start else None,
                     "items": items, "done": False, "notes": ""})
    return plan


def build(prefs: dict) -> dict:
    """Build a full trip object in the same shape the dashboard uses."""
    d = find_dest(prefs.get("destination"))
    trip = {
        "id": prefs.get("id") or "trip_" + format(int(time.time() * 1000), "x"),
        "destination": d["id"] if d else prefs.get("destination"),
        "destName": d["name"] if d else prefs.get("destination"),
        "people": int(prefs.get("people") or 1),
        "days": int(prefs.get("days") or 3),
        "startDate": prefs.get("startDate") or "",
        "transport": prefs.get("transport") or "",
        "accommodation": prefs.get("accommodation") or "hotel",
        "hotel": prefs.get("hotel") or "",
        "budgetPP": int(prefs.get("budgetPP") or 0),
        "activities": prefs.get("activities") or [],
        "health": prefs.get("health") or "",
        "diet": prefs.get("diet") or "",
        "status": prefs.get("status") or "Planning",
        "bookings": prefs.get("bookings") or [],
        "expenses": prefs.get("expenses") or [],
        "reminders": prefs.get("reminders") or [],
        "createdAt": prefs.get("createdAt") or date.today().isoformat(),
    }
    b = budget(trip)
    if b:
        trip["transport"] = trip["transport"] if any(
            o["id"] == trip["transport"] and not o.get("unavailable") for o in transport_options(trip["destination"], trip["people"])
        ) else b["transportUsed"]["id"]
        trip["hotel"] = trip["hotel"] or b["accUsed"]["id"]
        trip["budget"] = b
    given = prefs.get("itinerary")
    trip["itinerary"] = given if given and len(given) == trip["days"] else itinerary(trip)
    if not trip["reminders"]:
        trip["reminders"] = [{"text": t, "done": False} for t in (
            "Confirm hotel booking", "Check weather & road status",
            "Pack medicines & warm clothes", "Keep CNIC copies for all travellers")]
    return trip
