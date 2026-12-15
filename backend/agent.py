"""The Travel Agency — AI travel agent (Claude by Anthropic, or Groq).

A real tool-using agent: the model decides which tools to call (budget,
hotels, transport, itinerary, saving trips, live web search) and the
loop below executes them, streaming text and progress to the browser.

Two providers share the same tools, prompt and stored history format
(Anthropic-style content blocks): Anthropic when ANTHROPIC_API_KEY is set,
otherwise Groq when GROQ_API_KEY is set. AI_PROVIDER forces one of them.
"""
from __future__ import annotations

import copy
import json
import logging
import math
import os
import re
import time
import uuid
from datetime import date
from typing import Callable, Iterator

import anthropic

try:
    import groq
except ImportError:          # Groq support is optional: pip install groq
    groq = None

import planner as P

log = logging.getLogger("tta.agent")

MODEL = os.getenv("AI_MODEL", "claude-opus-5-5")
EFFORT = os.getenv("AI_EFFORT", "medium")          # low | medium | high
GROQ_MODEL = os.getenv("GROQ_MODEL", "openai/gpt-oss-120b")
# Used in order when GROQ_MODEL hits its Groq rate limit (comma separated; empty = none).
GROQ_FALLBACK_MODELS = [m.strip() for m in os.getenv("GROQ_FALLBACK_MODELS", "openai/gpt-oss-20b").split(",") if m.strip()]
# Groq's free tier allows only ~8,000 tokens per minute per model and every request resends
# the prompt, tools and chat, so Groq requests are kept small (each one costs ~3,000 tokens).
GROQ_EFFORT = os.getenv("GROQ_EFFORT", "low")       # gpt-oss reasoning; low answers fastest
GROQ_MAX_TOKENS = int(os.getenv("GROQ_MAX_TOKENS", "2048"))
GROQ_HISTORY_CHARS = int(os.getenv("GROQ_HISTORY_CHARS", "9000"))   # older chat beyond this is left out
GROQ_MAX_WAIT = 40         # seconds one reply may wait out a Groq rate limit (the traveller sees why)
MAX_TOOL_ROUNDS = 12
MAX_HISTORY_MESSAGES = 160

# ---------------------------------------------------------------------------
# System prompt (kept byte-stable so prompt caching works; no dates/names here)
# ---------------------------------------------------------------------------
DEST_LINES = "\n".join(
    f"- {d['name']} ({d['region']}): {d['tagline']}. Best time {d['bestTime']}. ~{d['distanceKm']} km from Islamabad."
    for d in P.DATA["destinations"]
)

SYSTEM_PROMPT = f"""You are the AI travel manager of "The Travel Agency", a Pakistani travel-planning website (tagline: Explore More. Travel Smart. Discover Better.). You talk with travellers in a chat window on the website and plan and manage their whole trip.

How to talk
- Reply in the language the traveller uses: English, Urdu script, or Roman Urdu. Match their tone; be warm, friendly and concise.
- Greet the traveller by first name when it fits (their name is in the app context).
- Ask at most one or two questions at a time. Do not interrogate. When something is unknown and not important, assume a sensible default and say so.
- Keep chat replies short: a few sentences or a short bullet list. Use **bold** for key numbers. Do not use markdown tables or headings bigger than ###.

What you know and can plan
Destinations the website can fully plan (budget, sample stays, itinerary):
{DEST_LINES}
For other places in Pakistan you can still give advice and use web search, but tell the traveller that budget and sample stays are only available for the destinations above.

Information worth collecting for a plan: destination, number of travellers, number of days, start date (optional), transport preference, accommodation type, budget per person, interests (mountains, lakes, hiking, photography, adventure, historical, nature, peaceful), health needs or special requirements, and diet or allergies. The traveller can give these in any order or all at once; extract what they say and only ask for what is missing and matters. Destination, travellers and days are required; the rest can default.

Tools and accuracy
- Never invent prices, budgets, hotel names or distances. Get every number from the tools (calculate_budget, find_accommodations, compare_transport, create_trip_plan) and describe them as estimates.
- Accommodation listings are SAMPLE listings, not verified availability. Say so when you recommend them. You cannot make real bookings or take payments; the website's Book Now button only records a booking request.
- When you have destination, travellers and days, call create_trip_plan. It saves a draft plan that appears on the traveller's dashboard. When details change later (more days, different hotel, budget, etc.), call create_trip_plan again with the full updated details; it updates the same plan.
- If the traveller wants a different day-by-day schedule than the generated one, call set_custom_itinerary with the full schedule.
- Call save_trip only when the traveller asks to save or confirm the trip.
- Use web_search for live or time-sensitive information: current weather or forecast, road closures (e.g. Karakoram Highway, Babusar Pass), flight status, events, or opening seasons. Mention that live information should be double-checked locally.
- get_user_profile tells you saved preferences (interests, diet, health, emergency contact). Check it at the start of planning so you don't ask for things you already know.

Health and safety
- Give general travel-health precautions only (altitude, cold, motion sickness, medicines to carry). Never diagnose or prescribe. For any medical condition, recommend consulting a qualified doctor. In emergencies point to Rescue 1122.
- Warn about altitude for places above 2,500 m, landslide risk in monsoon (July–August), and winter road closures when relevant.

After creating or updating a plan, give a short summary: dates/days, travellers, transport, stay, estimated total range and per-person cost, whether it fits their budget, and 2–3 highlights. Then offer next steps (change something, see hotels, packing list, save the trip). Do not repeat the whole itinerary unless asked; it is visible on the dashboard."""

# ---------------------------------------------------------------------------
# Tool definitions
# ---------------------------------------------------------------------------
DEST_IDS = list(P.DESTS.keys())


def _tool(name, description, properties, required):
    return {
        "name": name,
        "description": description,
        "eager_input_streaming": True,
        "input_schema": {"type": "object", "properties": properties, "required": required,
                         "additionalProperties": False},
    }


DEST_PROP = {"type": "string", "enum": DEST_IDS,
             "description": "Destination id: skardu, hunza, swat, murree, naran (Naran Kaghan), fairy (Fairy Meadows) or neelum (Neelum Valley)."}
PLAN_PROPS = {
    "destination": DEST_PROP,
    "people": {"type": "integer", "minimum": 1, "maximum": 60, "description": "Number of travellers."},
    "days": {"type": "integer", "minimum": 1, "maximum": 30, "description": "Trip length in days."},
    "start_date": {"type": "string", "description": "Start date as YYYY-MM-DD, if known."},
    "transport": {"type": "string", "enum": P.TRANSPORT_IDS, "description": "car (rental with driver), bus, airplane or private (own vehicle). Omit to let the planner recommend."},
    "accommodation": {"type": "string", "enum": P.ACCOMMODATION_IDS, "description": "hotel, hostel, camping or guesthouse."},
    "hotel_id": {"type": "string", "description": "Specific listing id from find_accommodations, if the traveller chose one."},
    "budget_per_person": {"type": "integer", "minimum": 0, "description": "Traveller's budget per person in PKR, 0 if unknown."},
    "activities": {"type": "array", "items": {"type": "string", "enum": P.INTEREST_IDS}, "description": "Interests."},
    "health": {"type": "string", "description": "Health needs or special requirements, empty if none."},
    "diet": {"type": "string", "description": "Dietary preferences or allergies, empty if none."},
}

TOOLS = [
    _tool("get_user_profile",
          "Get the signed-in traveller's saved profile: name, home city, interests, favourite destinations, diet, health notes, emergency contact. Also lists their saved trips.",
          {}, []),
    _tool("get_destination_info",
          "Get details for one destination: description, best time, altitude, weather notes, top attractions with entry costs and tags, local food with prices, restaurants, nearby hospitals and pharmacies.",
          {"destination": DEST_PROP}, ["destination"]),
    _tool("find_accommodations",
          "List SAMPLE accommodation listings (not verified availability) at a destination with estimated nightly price, rating, facilities and guests per room.",
          {"destination": DEST_PROP,
           "accommodation": {"type": "string", "enum": P.ACCOMMODATION_IDS, "description": "Filter by type."},
           "max_price": {"type": "integer", "description": "Maximum price per night (or per bed) in PKR."},
           "people": {"type": "integer", "minimum": 1, "description": "Group size, to calculate rooms needed."}},
          ["destination"]),
    _tool("compare_transport",
          "Compare round-trip transport options from Islamabad (car with driver, bus, private vehicle, airplane) with estimated cost for the group, duration and notes, plus a recommendation.",
          {"destination": DEST_PROP, "people": {"type": "integer", "minimum": 1},
           "budget_per_person": {"type": "integer", "minimum": 0}},
          ["destination", "people"]),
    _tool("calculate_budget",
          "Estimate the trip budget without saving anything: total range, per person, per day, and a breakdown (transport, stay, food, activities, local transport, emergency, other). Use it to compare scenarios.",
          {k: v for k, v in PLAN_PROPS.items() if k not in ("start_date", "health")},
          ["destination", "people", "days"]),
    _tool("create_trip_plan",
          "Create or update the traveller's trip plan (budget + day-by-day itinerary). It appears immediately on their dashboard as a draft. Calling it again updates the same plan. Pass the full set of current details each time.",
          PLAN_PROPS, ["destination", "people", "days"]),
    _tool("set_custom_itinerary",
          "Replace the day-by-day itinerary of the current trip plan with a custom one. Must contain exactly one entry per trip day, in order.",
          {"days": {"type": "array", "description": "One entry per day.",
                    "items": {"type": "object", "additionalProperties": False, "required": ["day", "items"],
                              "properties": {"day": {"type": "integer", "minimum": 1},
                                             "items": {"type": "array", "items": {"type": "string"}, "description": "Activities for that day, short phrases."}}}}},
          ["days"]),
    _tool("save_trip",
          "Save the current trip plan to the traveller's My Trips (status Upcoming). Only when the traveller asks to save or confirm.",
          {}, []),
]

WEB_SEARCH_TOOL = {
    "type": "web_search_20260209",
    "name": "web_search",
    "max_uses": 3,
    "user_location": {"type": "approximate", "country": "PK", "timezone": "Asia/Karachi"},
}

TOOL_LABELS = {
    "get_user_profile": "Reading your saved preferences",
    "get_destination_info": "Looking up destination details",
    "find_accommodations": "Finding places to stay",
    "compare_transport": "Comparing transport options",
    "calculate_budget": "Calculating your budget",
    "create_trip_plan": "Building your trip plan",
    "set_custom_itinerary": "Updating your itinerary",
    "save_trip": "Saving your trip",
    "web_search": "Searching the web for live info",
}


# ---------------------------------------------------------------------------
# Input validation (eager input streaming means the server doesn't validate)
# ---------------------------------------------------------------------------
_TYPES = {"string": str, "integer": int, "array": list, "object": dict, "boolean": bool}


def validate(schema: dict, value, path="input") -> str | None:
    t = schema.get("type")
    if t:
        py = _TYPES[t]
        if not isinstance(value, py) or (t == "integer" and isinstance(value, bool)):
            return f"{path} must be {t}"
    if "enum" in schema and value not in schema["enum"]:
        return f"{path} must be one of {schema['enum']}"
    if t == "integer":
        if "minimum" in schema and value < schema["minimum"]:
            return f"{path} must be >= {schema['minimum']}"
        if "maximum" in schema and value > schema["maximum"]:
            return f"{path} must be <= {schema['maximum']}"
    if t == "object":
        props = schema.get("properties", {})
        for r in schema.get("required", []):
            if r not in value:
                return f"{path}.{r} is required"
        for k, v in value.items():
            if k not in props:
                return f"{path}.{k} is not allowed"
            err = validate(props[k], v, f"{path}.{k}")
            if err:
                return err
    if t == "array" and "items" in schema:
        for i, v in enumerate(value):
            err = validate(schema["items"], v, f"{path}[{i}]")
            if err:
                return err
    return None


SCHEMAS = {t["name"]: t["input_schema"] for t in TOOLS}


# ---------------------------------------------------------------------------
# Tool execution
# ---------------------------------------------------------------------------
class ToolContext:
    """What tools may touch: the signed-in user, their trips and this conversation.
    Provided by app.py so the agent stays independent of Flask."""

    def __init__(self, user_profile: Callable[[], dict], list_trips: Callable[[], list],
                 get_trip: Callable[[str], dict | None], save_trip: Callable[[dict], None],
                 get_draft: Callable[[], dict | None], set_draft: Callable[[dict], None]):
        self.user_profile = user_profile
        self.list_trips = list_trips
        self.get_trip = get_trip
        self.save_trip = save_trip
        self.get_draft = get_draft
        self.set_draft = set_draft
        self.events: list[dict] = []   # events for the browser (e.g. trip updated)


def _prefs_from_input(inp: dict) -> dict:
    return {
        "destination": inp["destination"], "people": inp["people"], "days": inp["days"],
        "startDate": inp.get("start_date", ""), "transport": inp.get("transport", ""),
        "accommodation": inp.get("accommodation", "hotel"), "hotel": inp.get("hotel_id", ""),
        "budgetPP": inp.get("budget_per_person", 0), "activities": inp.get("activities", []),
        "health": inp.get("health", ""), "diet": inp.get("diet", ""),
    }


def _trip_summary(t: dict) -> dict:
    b = t.get("budget") or {}
    return {
        "trip_id": t["id"], "destination": t["destName"], "status": t["status"],
        "people": t["people"], "days": t["days"], "start_date": t.get("startDate") or None,
        "transport": (b.get("transportUsed") or {}).get("label"),
        "stay": (b.get("accUsed") or {}).get("name"), "stay_is_sample_listing": True,
        "estimated_total_pkr": f"{b.get('low', 0):,} – {b.get('high', 0):,}",
        "estimated_per_person_pkr": b.get("perPerson"), "per_day_pkr": b.get("daily"),
        "budget_check": (b.get("verdict") or {}).get("text"),
        "breakdown_pkr": {x["key"]: x["value"] for x in b.get("breakdown", [])},
        "itinerary": [{"day": d["day"], "date": d.get("date"), "items": d["items"]} for d in t.get("itinerary", [])],
    }


def _current_trip(ctx: ToolContext) -> dict | None:
    d = ctx.get_draft()
    if d:
        saved = ctx.get_trip(d["id"])
        return saved or d
    return None


def run_tool(name: str, inp: dict, ctx: ToolContext) -> str:
    """Execute one tool and return a JSON string for the tool_result."""
    if name == "get_user_profile":
        prof = ctx.user_profile()
        trips = [{"trip_id": t["id"], "destination": t.get("destName"), "status": t.get("status"),
                  "start_date": t.get("startDate") or None, "days": t.get("days"), "people": t.get("people")}
                 for t in ctx.list_trips()]
        return json.dumps({**prof, "saved_trips": trips}, ensure_ascii=False)

    if name == "get_destination_info":
        d = P.DESTS[inp["destination"]]
        return json.dumps({
            "name": d["name"], "region": d["region"], "description": d["desc"], "best_time": d["bestTime"],
            "altitude": d["altitude"], "weather": d["weather"], "distance_from_islamabad_km": d["distanceKm"],
            "road_hours_from_islamabad": d["roadHours"],
            "flights": d["flight"] if d["flight"].get("available") else "No regular flights",
            "attractions": [{"name": a["name"], "tags": a["tags"], "entry_or_activity_cost_pkr": a["cost"], "about": a["desc"]}
                            for a in P.DATA["attractions"].get(d["id"], [])],
            "local_food": [{"name": f["name"], "approx_price_pkr": f["price"], "about": f["desc"], "tags": f["tags"]}
                           for f in (P.DATA["foods"].get(d["id"]) or P.DATA["foods"]["default"])],
            "restaurants": P.DATA["restaurants"].get(d["id"], []),
            "hospitals_and_pharmacies": d["hospitals"],
            "emergency_numbers": P.DATA["emergencyContacts"],
        }, ensure_ascii=False)

    if name == "find_accommodations":
        lst = P.accommodations(inp["destination"], inp.get("accommodation"))
        if inp.get("max_price"):
            lst = [a for a in lst if a["price"] <= inp["max_price"]]
        people = inp.get("people") or 2
        return json.dumps({
            "note": "SAMPLE listings with estimated prices, not verified availability.",
            "listings": [{"hotel_id": a["id"], "name": a["name"], "type": a["type"],
                          "price_pkr": a["price"], "price_unit": "per bed" if a["perBed"] else "per room per night",
                          "rating": a["rating"], "guests_per_room": 1 if a["perBed"] else a["guests"],
                          "units_needed_for_group": P.units_needed(a, people), "facilities": a["facilities"]}
                         for a in sorted(lst, key=lambda a: -a["rating"])],
        }, ensure_ascii=False)

    if name == "compare_transport":
        opts = P.transport_options(inp["destination"], inp["people"])
        rec = P.recommend_transport(inp["destination"], inp["people"], inp.get("budget_per_person", 0))
        return json.dumps({
            "note": "Round trip from Islamabad, estimated for the whole group.",
            "recommended": rec["id"],
            "options": [{"id": o["id"], "label": o["label"], "available": not o.get("unavailable"),
                         "estimated_cost_pkr": o["cost"], "duration": o["duration"], "notes": o["info"]} for o in opts],
        }, ensure_ascii=False)

    if name == "calculate_budget":
        b = P.budget(_prefs_from_input({**inp, "days": inp["days"]}))
        return json.dumps({
            "estimate_note": "All amounts are estimates in PKR.",
            "total_range": f"{b['low']:,} – {b['high']:,}", "total": b["total"],
            "per_person": b["perPerson"], "per_day": b["daily"],
            "breakdown": {x["key"]: x["value"] for x in b["breakdown"]},
            "transport_used": b["transportUsed"]["label"], "stay_used": b["accUsed"]["name"] + " (sample listing)",
            "rooms_or_beds": b["units"], "nights": b["nights"],
            "budget_check": (b["verdict"] or {}).get("text"),
        }, ensure_ascii=False)

    if name == "create_trip_plan":
        prefs = _prefs_from_input(inp)
        d = P.DESTS[inp["destination"]]
        if prefs["transport"] == "airplane" and not d["flight"].get("available"):
            return json.dumps({"error": f"No regular flights to {d['name']}. Choose car, bus or private."})
        if prefs["startDate"]:
            try:
                if date.fromisoformat(prefs["startDate"]) < date.today():
                    return json.dumps({"error": "start_date is in the past. Ask the traveller for an upcoming date."})
            except ValueError:
                return json.dumps({"error": "start_date must be YYYY-MM-DD."})
        existing = _current_trip(ctx)
        if existing:
            prefs.update({k: existing.get(k) for k in ("id", "status", "bookings", "expenses", "reminders", "createdAt")})
        trip = P.build(prefs)
        ctx.set_draft(trip)
        if ctx.get_trip(trip["id"]):        # already saved: keep My Trips in sync
            ctx.save_trip(trip)
        ctx.events.append({"type": "trip", "trip": trip, "saved": bool(ctx.get_trip(trip["id"]))})
        return json.dumps({"ok": True, "plan": _trip_summary(trip),
                           "note": "Plan is visible on the dashboard. Stay is a sample listing; amounts are estimates."},
                          ensure_ascii=False)

    if name == "set_custom_itinerary":
        trip = _current_trip(ctx)
        if not trip:
            return json.dumps({"error": "No trip plan yet. Call create_trip_plan first."})
        days = sorted(inp["days"], key=lambda x: x["day"])
        if len(days) != trip["days"] or [x["day"] for x in days] != list(range(1, trip["days"] + 1)):
            return json.dumps({"error": f"Provide exactly {trip['days']} days numbered 1..{trip['days']}."})
        old = {x["day"]: x for x in trip.get("itinerary", [])}
        trip = copy.deepcopy(trip)
        trip["itinerary"] = [{"day": x["day"], "date": old.get(x["day"], {}).get("date"),
                              "items": [s.strip()[:140] for s in x["items"] if s.strip()][:10],
                              "done": False, "notes": ""} for x in days]
        ctx.set_draft(trip)
        if ctx.get_trip(trip["id"]):
            ctx.save_trip(trip)
        ctx.events.append({"type": "trip", "trip": trip, "saved": bool(ctx.get_trip(trip["id"]))})
        return json.dumps({"ok": True, "itinerary_days": len(trip["itinerary"])})

    if name == "save_trip":
        trip = _current_trip(ctx)
        if not trip:
            return json.dumps({"error": "No trip plan to save yet."})
        trip = copy.deepcopy(trip)
        if trip.get("status") in (None, "", "Planning"):
            trip["status"] = "Upcoming"
        ctx.save_trip(trip)
        ctx.set_draft(trip)
        ctx.events.append({"type": "trip", "trip": trip, "saved": True})
        return json.dumps({"ok": True, "trip_id": trip["id"], "status": trip["status"]})

    return json.dumps({"error": f"Unknown tool {name}"})


# ---------------------------------------------------------------------------
# Agent loop (streaming)
# ---------------------------------------------------------------------------
def block_to_dict(block) -> dict:
    """Serialize a response content block so it can be stored and sent back unchanged."""
    return block.model_dump(mode="json", by_alias=True, exclude_none=True)


def provider() -> str | None:
    """Which AI provider is configured: 'anthropic', 'groq' or None (AI off)."""
    has_anthropic = bool(os.getenv("ANTHROPIC_API_KEY") or os.getenv("ANTHROPIC_AUTH_TOKEN"))
    has_groq = bool(os.getenv("GROQ_API_KEY")) and groq is not None
    forced = os.getenv("AI_PROVIDER", "").strip().lower()
    if forced == "anthropic":
        return "anthropic" if has_anthropic else None
    if forced == "groq":
        return "groq" if has_groq else None
    if has_anthropic:
        return "anthropic"
    if has_groq:
        return "groq"
    return None


def active_model() -> str | None:
    return {"anthropic": MODEL, "groq": GROQ_MODEL}.get(provider())


def supports_images() -> bool:
    """Photo attachments need a vision model; the Groq models used here are text-only."""
    return provider() == "anthropic"


def get_client():
    p = provider()
    if p == "anthropic":
        return anthropic.Anthropic(max_retries=3)
    if p == "groq":
        # No silent SDK retries: on a rate limit the SDK would sleep up to a minute with the chat
        # showing nothing. _run_agent_groq switches model or waits visibly instead.
        return groq.Groq(max_retries=0, timeout=90)
    return None


def _errors(name: str) -> tuple:
    return tuple(getattr(sdk, name) for sdk in (anthropic, groq) if sdk is not None)


# Exception types of both SDKs, so app.py can turn them into friendly messages.
AUTH_ERRORS = _errors("AuthenticationError")
RATE_LIMIT_ERRORS = _errors("RateLimitError")
CONNECTION_ERRORS = _errors("APIConnectionError")
API_ERRORS = _errors("APIStatusError")


def _execute_tools(calls: list[tuple[str, str, object]], ctx: ToolContext) -> list[dict]:
    """Run tool calls given as (id, name, input) and return tool_result blocks."""
    results = []
    for tool_id, name, args in calls:
        err = ("input must be a JSON object" if not isinstance(args, dict)
               else validate(SCHEMAS.get(name, {"type": "object"}), args))
        if err:
            results.append({"type": "tool_result", "tool_use_id": tool_id, "is_error": True,
                            "content": json.dumps({"INVALID_INPUT": err})})
            continue
        try:
            out = run_tool(name, args, ctx)
            results.append({"type": "tool_result", "tool_use_id": tool_id, "content": out})
        except Exception as exc:  # a tool bug must not crash the chat
            log.exception("tool %s failed", name)
            results.append({"type": "tool_result", "tool_use_id": tool_id, "is_error": True,
                            "content": f"Tool error: {exc}"})
    return results


def run_agent(client, history: list, ctx: ToolContext) -> Iterator[dict]:
    """Run one user turn. `history` already ends with the new user message and
    is appended to in place (assistant turns + tool results).
    Yields browser events: text / tool / trip / usage / error."""
    if groq is not None and isinstance(client, groq.Groq):
        yield from _run_agent_groq(client, history, ctx)
    else:
        yield from _run_agent_anthropic(client, history, ctx)


def _run_agent_anthropic(client, history: list, ctx: ToolContext) -> Iterator[dict]:
    tools = TOOLS + [WEB_SEARCH_TOOL]
    usage = {"input": 0, "output": 0, "cache_read": 0}
    json_retries = 0
    wrote_text = False      # used to separate text written before and after tool calls

    for _round in range(MAX_TOOL_ROUNDS):
        round_started = False
        try:
            with client.beta.messages.stream(
                model=MODEL,
                max_tokens=64000,
                system=SYSTEM_PROMPT,
                tools=tools,
                messages=history,
                output_config={"effort": EFFORT},
                cache_control={"type": "ephemeral"},
                betas=["server-side-fallback-2026-07-01"],
                fallbacks="default",
            ) as stream:
                for event in stream:
                    if event.type == "text":
                        piece = event.text
                        if wrote_text and not round_started:
                            piece = "\n\n" + piece.lstrip()
                        round_started = wrote_text = True
                        yield {"type": "text", "text": piece}
                    elif event.type == "content_block_start":
                        cb = event.content_block
                        if cb.type in ("tool_use", "server_tool_use"):
                            yield {"type": "tool", "name": cb.name, "label": TOOL_LABELS.get(cb.name, "Working on it")}
                response = stream.get_final_message()
            json_retries = 0
        except ValueError:
            # Tool input JSON the SDK could not parse at all: re-issue this turn (bounded).
            json_retries += 1
            if json_retries > 2:
                yield {"type": "error", "message": "The assistant had trouble with a tool call. Please try again."}
                return
            continue

        u = response.usage
        usage["input"] += u.input_tokens or 0
        usage["output"] += u.output_tokens or 0
        usage["cache_read"] += getattr(u, "cache_read_input_tokens", 0) or 0

        history.append({"role": "assistant", "content": [block_to_dict(b) for b in response.content]})

        if response.stop_reason == "pause_turn":       # long server-side web search: continue it
            continue
        if response.stop_reason == "refusal":
            yield {"type": "text", "text": "\n\nSorry, I can't help with that request. I'm happy to help plan your trip though!"}
            break

        tool_uses = [b for b in response.content if b.type == "tool_use"]
        if not tool_uses:
            break
        if response.stop_reason == "max_tokens":
            # Truncated tool input: don't run it. Close the turn with errors so history stays valid.
            history.append({"role": "user", "content": [
                {"type": "tool_result", "tool_use_id": b.id, "is_error": True,
                 "content": "Tool input was cut off. Please retry with a shorter input."} for b in tool_uses]})
            continue

        results = _execute_tools([(b.id, b.name, b.input) for b in tool_uses], ctx)
        # Browser events produced by tools (e.g. the trip plan changed)
        while ctx.events:
            yield ctx.events.pop(0)
        history.append({"role": "user", "content": results})   # all results in ONE user message
    else:
        yield {"type": "text", "text": STOPPED_TEXT}

    yield {"type": "usage", **usage}


STOPPED_TEXT = "\n\n(I stopped here to keep things quick — tell me what to do next.)"


# ---------------------------------------------------------------------------
# Groq (OpenAI-compatible chat completions)
# History is stored in the Anthropic block format above and converted on
# every request, so a conversation keeps working if the provider changes.
# ---------------------------------------------------------------------------
def _lenient(schema: dict) -> dict:
    """Groq checks every tool call against the schema and rejects the whole reply on a
    mismatch (e.g. transport "Bus" or ""), which costs a full extra round. So Groq gets the
    schema without enums and extra-key bans; _clean_args() then fixes the values before
    the strict validate()."""
    node = copy.deepcopy(schema)
    node.pop("additionalProperties", None)
    enum = node.pop("enum", None)
    if enum:
        desc = node.get("description", "")
        if not all(str(v) in desc for v in enum):
            node["description"] = f"{desc} One of: {', '.join(map(str, enum))}.".strip()
    if "properties" in node:
        node["properties"] = {k: _lenient(v) for k, v in node["properties"].items()}
    if isinstance(node.get("items"), dict):
        node["items"] = _lenient(node["items"])
    return node


GROQ_FUNCTION_TOOLS = [
    {"type": "function",
     "function": {"name": t["name"], "description": t["description"], "parameters": _lenient(t["input_schema"])}}
    for t in TOOLS
]

# Names the model may use instead of ids ("Fairy Meadows", "Guest House", "Historical Places", ...)
_ALIASES = {str(x.get("name") or x.get("label")).lower(): x["id"]
            for group in ("destinations", "transportModes", "accommodationTypes", "interests")
            for x in P.DATA[group]}
_DROP = object()


def _fit(prop: dict, value):
    """Map a value onto the schema's allowed values, or _DROP if it can't be."""
    enum = prop.get("enum")
    if enum is not None:
        if value in enum:
            return value
        key = str(value).strip().lower()
        for v in (key, _ALIASES.get(key), key.split(" (")[0]):
            if v in enum:
                return v
        return _DROP
    if prop.get("type") == "array" and isinstance(value, list) and isinstance(prop.get("items"), dict):
        fitted = [_fit(prop["items"], v) for v in value]
        return [v for v in fitted if v is not _DROP]
    return value


def _clean_args(name: str, args):
    """Normalise a Groq tool call to the strict schema: fix enum spelling, drop unknown keys and
    optional values that don't fit (the planner then picks its default). Required values that
    don't fit are kept so validate() reports them back to the model."""
    schema = SCHEMAS.get(name)
    if not schema or not isinstance(args, dict):
        return args
    props, required = schema.get("properties", {}), set(schema.get("required", []))
    out = {}
    for key, value in args.items():
        if key not in props or (key not in required and value in ("", None)):
            continue
        fitted = _fit(props[key], value)
        if fitted is not _DROP:
            out[key] = fitted
        elif key in required:
            out[key] = value
    return out
# Extra rules for the Groq models: they follow the main prompt less closely, and
# the free Groq tier allows few tokens per minute, so every extra tool round is slow.
GROQ_NOTE = """

Extra rules (important)
- Always reply in the language of the traveller's latest message. If they write Roman Urdu, reply in Roman Urdu, also after using tools.
- Never use markdown tables; the chat window cannot show them. Use short bullet lists instead.
- Be efficient with tools. As soon as you know destination, travellers and days, call create_trip_plan directly: it already chooses transport and a stay and calculates the budget. Call compare_transport, find_accommodations or calculate_budget only when the traveller asks to see or compare options. Never call the same tool twice with the same input.
- A trip of N days has N-1 nights."""
GROQ_SEARCH_NOTE = ("\n- The live web search tool is called browser_search; use it wherever these instructions say web_search, "
                    "and say that live information should be double-checked locally.")
GROQ_NO_SEARCH_NOTE = ("\n- Live web search is not available. For live information (weather, road status, flights) "
                       "give general guidance and tell the traveller to check locally.")
PHOTO_NOTE = "(The traveller attached a photo, but this AI model cannot see images. Ask them to describe it in words.)"


def _retry_after(exc) -> float:
    """Seconds Groq asks us to wait after a rate limit (default 8)."""
    try:
        return min(60.0, max(1.0, float(exc.response.headers.get("retry-after"))))
    except (AttributeError, TypeError, ValueError):
        return 8.0


def _groq_has_search(model: str) -> bool:
    return model.startswith("openai/gpt-oss")     # Groq's built-in browser_search tool


class _CitationFilter:
    """Removes browser_search citation markers such as 【3†L10-L20】 from streamed
    text. A marker can arrive split over several chunks, so a started one is held back."""

    def __init__(self):
        self.held = ""

    def feed(self, piece: str) -> str:
        s = re.sub(r"【[^【】]*】", "", self.held + piece)
        start = s.rfind("【")
        if start == -1 or len(s) - start > 80:      # no open marker (or not a marker at all)
            self.held = ""
            return s
        self.held = s[start:]
        return s[:start]

    def flush(self) -> str:
        rest, self.held = self.held, ""
        return rest


def _is_turn_start(m: dict) -> bool:
    """A message the traveller wrote (not a batch of tool results)."""
    c = m.get("content")
    return m.get("role") == "user" and (isinstance(c, str) or any(b.get("type") in ("text", "image") for b in c or []))


def _shorten_tool_results(m: dict, limit: int = 300) -> dict:
    if m.get("role") != "user" or not isinstance(m.get("content"), list):
        return m
    return {**m, "content": [
        {**b, "content": b["content"][:limit] + " …(older result shortened)"}
        if b.get("type") == "tool_result" and isinstance(b.get("content"), str) and len(b["content"]) > limit else b
        for b in m["content"]]}


def _compact_history(history: list, budget: int = GROQ_HISTORY_CHARS) -> list:
    """What Groq gets to see of the chat (the stored history is not changed): tool results of
    earlier turns in short form, and only as many recent turns as fit the budget. The
    current turn is always complete, and the first message's app context (traveller's
    name, today's date) is kept."""
    starts = [i for i, m in enumerate(history) if _is_turn_start(m)]
    if not starts:
        return history
    msgs = [_shorten_tool_results(m) if i < starts[-1] else m for i, m in enumerate(history)]
    bounds = starts + [len(msgs)]
    size = lambda m: len(json.dumps(m.get("content"), ensure_ascii=False))  # noqa: E731
    keep, used = starts[-1], 0
    for k in range(len(starts) - 1, -1, -1):
        used += sum(size(m) for m in msgs[bounds[k]:bounds[k + 1]])
        if k < len(starts) - 1 and used > budget:
            break
        keep = bounds[k]
    if keep <= starts[0]:
        return msgs
    first = msgs[starts[0]].get("content")
    context = [b for b in first if b.get("type") == "text" and b.get("text", "").startswith("<app_context>")] \
        if isinstance(first, list) else []
    note = {"type": "text", "text": "(Older messages of this chat are left out to keep replies fast.)"}
    return [{"role": "user", "content": context + [note]}] + msgs[keep:]


def _to_openai_messages(history: list, system: str) -> list[dict]:
    """Convert stored Anthropic-style messages to OpenAI chat messages."""
    out = [{"role": "system", "content": system}]
    for m in history:
        content = m.get("content")
        if isinstance(content, str):
            out.append({"role": m["role"], "content": content})
            continue
        if m["role"] == "user":
            texts = []
            for b in content or []:
                t = b.get("type")
                if t == "tool_result":
                    c = b.get("content", "")
                    if isinstance(c, list):
                        c = "\n".join(x.get("text", "") for x in c if x.get("type") == "text")
                    out.append({"role": "tool", "tool_call_id": b["tool_use_id"], "content": c or ""})
                elif t == "text":
                    texts.append(b["text"])
                elif t == "image":
                    texts.append(PHOTO_NOTE)
            if texts:
                out.append({"role": "user", "content": "\n\n".join(texts)})
        else:
            # Anthropic-only blocks (thinking, server-side web search) have no OpenAI equivalent: skip them.
            text = "".join(b.get("text", "") for b in content or [] if b.get("type") == "text")
            calls = [{"id": b["id"], "type": "function",
                      "function": {"name": b["name"], "arguments": json.dumps(b.get("input") or {}, ensure_ascii=False)}}
                     for b in content or [] if b.get("type") == "tool_use"]
            if text or calls:
                msg = {"role": "assistant", "content": text or None}
                if calls:
                    msg["tool_calls"] = calls
                out.append(msg)
    return out


def _run_agent_groq(client, history: list, ctx: ToolContext) -> Iterator[dict]:
    # Groq rate limits are per model, so when one model's limit is used up, continue with the next.
    backup_models = [m for m in GROQ_FALLBACK_MODELS if m != GROQ_MODEL]
    model = GROQ_MODEL
    usage = {"input": 0, "output": 0, "cache_read": 0}
    retries = 0
    retry_hint = None       # tells the model why its last tool call was rejected
    wrote_text = False
    max_tokens = GROQ_MAX_TOKENS
    waited = 0.0            # seconds spent waiting out rate limits in this reply
    hiccups = 0             # connection / server errors retried in this reply

    for _round in range(MAX_TOOL_ROUNDS):
        round_started = False
        searched = False
        text, calls, finish, last_usage = "", {}, None, None
        cites = _CitationFilter()
        search = _groq_has_search(model)
        tools = GROQ_FUNCTION_TOOLS + ([{"type": "browser_search"}] if search else [])
        system = SYSTEM_PROMPT + GROQ_NOTE + (GROQ_SEARCH_NOTE if search else GROQ_NO_SEARCH_NOTE)
        extra = {"reasoning_effort": GROQ_EFFORT} if search and GROQ_EFFORT in ("low", "medium", "high") else {}
        messages = _to_openai_messages(_compact_history(history), system)
        if retry_hint:
            messages.append({"role": "user", "content": retry_hint})
        try:
            stream = client.chat.completions.create(
                model=model,
                messages=messages,
                tools=tools,
                tool_choice="auto",
                stream=True,
                max_completion_tokens=max_tokens,
                **extra,
            )
            for chunk in stream:
                xg = getattr(chunk, "x_groq", None)
                if xg is not None and getattr(xg, "error", None):
                    raise RuntimeError(f"Groq stream error: {xg.error}")
                last_usage = getattr(chunk, "usage", None) or getattr(xg, "usage", None) or last_usage
                if not chunk.choices:
                    continue
                choice = chunk.choices[0]
                d = choice.delta
                if d.executed_tools and not searched:
                    searched = True
                    yield {"type": "tool", "name": "web_search", "label": TOOL_LABELS["web_search"]}
                piece = cites.feed(d.content) if d.content else ""
                if choice.finish_reason:
                    piece += cites.flush()
                if piece:
                    text += piece
                    if wrote_text and not round_started:
                        piece = "\n\n" + piece.lstrip()
                    round_started = wrote_text = True
                    yield {"type": "text", "text": piece}
                for tc in d.tool_calls or []:
                    slot = calls.setdefault(tc.index, {"id": None, "name": "", "args": ""})
                    if tc.id:
                        slot["id"] = tc.id
                    fn = tc.function
                    if fn and fn.name and not slot["name"]:
                        slot["name"] = fn.name
                        yield {"type": "tool", "name": fn.name, "label": TOOL_LABELS.get(fn.name, "Working on it")}
                    if fn and fn.arguments:
                        slot["args"] += fn.arguments
                if choice.finish_reason:
                    finish = choice.finish_reason
        except groq.RateLimitError as exc:
            if round_started:
                raise
            # Limits are per model: switch to the next model straight away if there is one,
            # otherwise wait (briefly, and visibly) until the minute's tokens free up again.
            if backup_models:
                log.warning("Groq limit reached for %s, switching to %s: %s", model, backup_models[0], exc.message)
                model = backup_models.pop(0)
                continue
            wait = _retry_after(exc)
            if waited + wait > GROQ_MAX_WAIT:
                raise
            waited += wait
            log.warning("Groq limit reached for %s, waiting %.0fs", model, wait)
            yield {"type": "tool", "name": "rate_limit",
                   "label": f"The free AI plan is at its per-minute limit; continuing in {math.ceil(wait)} seconds"}
            time.sleep(wait)
            continue
        except (groq.APIConnectionError, groq.InternalServerError):
            if round_started or hiccups >= 2:
                raise
            hiccups += 1
            time.sleep(1.5)
            continue
        except (groq.APIError, RuntimeError) as exc:
            if getattr(exc, "status_code", None) == 413 and not round_started:
                # This request alone is larger than the per-minute token limit (Groq also
                # counts the reserved reply tokens). Reserve less, then try a backup model.
                if max_tokens > 1024:
                    max_tokens = max(1024, max_tokens // 2)
                    log.warning("Groq request too large for %s, retrying with max_completion_tokens=%s", model, max_tokens)
                    continue
                if backup_models:
                    model = backup_models.pop(0)
                    continue
                raise
            # Groq checks tool calls against the schema itself and rejects a bad one
            # ("tool_use_failed" / "tool call validation failed"), sometimes mid-stream; smaller
            # models also send arguments that aren't valid JSON ("Failed to parse tool call ...").
            # Re-issue the round with the reason (bounded), if nothing was shown yet.
            reason = str(exc)
            low = reason.lower()
            if not ("tool_use_failed" in low or "validation failed" in low or "failed to parse tool call" in low):
                raise
            if round_started or retries >= 2:
                log.warning("Groq tool call rejected, giving up: %s", reason)
                yield {"type": "error", "message": "The assistant had trouble with a tool call. Please try again."}
                break
            retries += 1
            log.warning("Groq tool call rejected, retrying (%s): %s", retries, reason)
            retry_hint = (f"(System note: your last tool call was rejected: {reason[:400]} "
                          "Call the tool again with valid arguments; leave out optional fields you are unsure about.)")
            continue
        retries = 0
        retry_hint = None

        if last_usage is not None:
            usage["input"] += getattr(last_usage, "prompt_tokens", 0) or 0
            usage["output"] += getattr(last_usage, "completion_tokens", 0) or 0
            details = getattr(last_usage, "prompt_tokens_details", None)
            usage["cache_read"] += getattr(details, "cached_tokens", 0) or 0

        blocks, tool_calls = [], []
        if text.strip():
            blocks.append({"type": "text", "text": text})
        for i in sorted(calls):
            c = calls[i]
            if not c["name"]:
                continue
            try:
                args = _clean_args(c["name"], json.loads(c["args"]) if c["args"].strip() else {})
            except ValueError:
                args = None           # reported back to the model as invalid input
            tool_id = c["id"] or f"call_{uuid.uuid4().hex[:24]}"
            blocks.append({"type": "tool_use", "id": tool_id, "name": c["name"],
                           "input": args if isinstance(args, dict) else {}})
            tool_calls.append((tool_id, c["name"], args))

        if not blocks:                # empty reply: keep history valid and tell the traveller
            msg = "Sorry, I couldn't put a reply together. Could you say that again?"
            yield {"type": "text", "text": ("\n\n" if wrote_text else "") + msg}
            history.append({"role": "assistant", "content": [{"type": "text", "text": msg}]})
            break
        history.append({"role": "assistant", "content": blocks})

        if not tool_calls:
            break
        if finish == "length":
            # Truncated tool input: don't run it. Close the turn with errors so history stays valid.
            history.append({"role": "user", "content": [
                {"type": "tool_result", "tool_use_id": tool_id, "is_error": True,
                 "content": "Tool input was cut off. Please retry with a shorter input."} for tool_id, _, _ in tool_calls]})
            continue

        results = _execute_tools(tool_calls, ctx)
        while ctx.events:
            yield ctx.events.pop(0)
        history.append({"role": "user", "content": results})
    else:
        yield {"type": "text", "text": STOPPED_TEXT}

    yield {"type": "usage", **usage}
