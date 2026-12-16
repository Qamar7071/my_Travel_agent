"""The Travel Agency — Flask backend.

Run:  python backend/app.py      (then open http://localhost:5000)

Serves the website, stores users/trips in a database, and runs the
Claude-powered travel agent at POST /api/chat (Server-Sent Events).
"""
from __future__ import annotations

import json
import logging
import os
import re
import secrets
import sys
import tempfile
import time
from collections import defaultdict, deque
from datetime import timedelta
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, Response, abort, jsonify, request, send_from_directory, session, stream_with_context
from werkzeug.security import check_password_hash, generate_password_hash

BASE = Path(__file__).resolve().parent
ROOT = BASE.parent
load_dotenv(ROOT / ".env")
# Lets `import agent` work when this file is loaded as `backend.app` (e.g. on Vercel).
sys.path.insert(0, str(BASE))

import agent as A  # noqa: E402
from models import Conversation, Setting, Trip, User, db  # noqa: E402
from sqlalchemy.exc import IntegrityError  # noqa: E402

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("tta")


def _instance_dir() -> Path:
    """Writable folder for the SQLite file.
    Serverless hosts such as Vercel only allow writing to the temp folder."""
    if not os.getenv("VERCEL"):
        try:
            (BASE / "instance").mkdir(exist_ok=True)
            return BASE / "instance"
        except OSError:
            pass
    d = Path(tempfile.gettempdir()) / "tta-instance"
    d.mkdir(exist_ok=True)
    return d


INSTANCE = _instance_dir()


def _stored_secret_key() -> str:
    """Session key kept in the database, created on first start. Used when the
    SECRET_KEY variable is not set, so that every server instance (Vercel runs
    several) signs login cookies with the same key and users stay logged in."""
    row = db.session.get(Setting, "secret_key")
    if row:
        return row.value
    db.session.add(Setting(key="secret_key", value=secrets.token_hex(32)))
    try:
        db.session.commit()
    except IntegrityError:  # another instance created it at the same moment
        db.session.rollback()
    return db.session.get(Setting, "secret_key").value


def _database_url() -> str:
    """DATABASE_URL from the environment, or a local SQLite file.
    Postgres URLs from Neon / Vercel / Supabase ("postgres://" or "postgresql://")
    are pointed at the psycopg 3 driver, which is the one installed."""
    url = os.getenv("DATABASE_URL", "").strip()
    if not url:
        if os.getenv("VERCEL"):
            log.warning("DATABASE_URL is not set: using SQLite in the temp folder. "
                        "Accounts and trips will be lost whenever Vercel restarts the app.")
        return f"sqlite:///{(INSTANCE / 'travel_agency.db').as_posix()}"
    return re.sub(r"^postgres(ql)?://", "postgresql+psycopg://", url)


app = Flask(__name__, static_folder=None)
app.config.update(
    SQLALCHEMY_DATABASE_URI=_database_url(),
    SQLALCHEMY_ENGINE_OPTIONS={"pool_pre_ping": True},
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.getenv("SESSION_COOKIE_SECURE", "0") == "1",
    PERMANENT_SESSION_LIFETIME=timedelta(days=30),
    MAX_CONTENT_LENGTH=8 * 1024 * 1024,
)
db.init_app(app)
with app.app_context():
    db.create_all()
    app.secret_key = os.getenv("SECRET_KEY") or _stored_secret_key()

CHAT_LIMIT_PER_HOUR = int(os.getenv("CHAT_LIMIT_PER_HOUR", "40"))
_chat_hits: dict[int, deque] = defaultdict(deque)
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]{2,}$")
IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp", "image/gif"}
PROFILE_KEYS = {"phone", "city", "avatar", "interests", "favourites", "diet", "emergencyName", "emergencyPhone", "health"}


# ---------------------------------------------------------------- helpers
def current_user() -> User | None:
    uid = session.get("uid")
    return db.session.get(User, uid) if uid else None


def require_user() -> User:
    u = current_user()
    if not u:
        abort(401)
    return u


@app.errorhandler(401)
def _401(_):
    return jsonify(ok=False, msg="Please log in."), 401


@app.errorhandler(413)
def _413(_):
    return jsonify(ok=False, msg="That upload is too large (max 8 MB)."), 413


def active_conversation(u: User) -> Conversation:
    conv = Conversation.query.filter_by(user_id=u.id, active=True).order_by(Conversation.id.desc()).first()
    if not conv:
        conv = Conversation(user_id=u.id, messages=[])
        db.session.add(conv)
        db.session.commit()
    return conv


# ---------------------------------------------------------------- website
PUBLIC_DIRS = {"css", "js", "vendor"}


@app.get("/")
def home():
    return send_from_directory(ROOT, "index.html")


@app.get("/<path:path>")
def static_files(path):
    first = path.split("/", 1)[0]
    if path in ("index.html", "dashboard.html") or first in PUBLIC_DIRS:
        return send_from_directory(ROOT, path)
    abort(404)


# ---------------------------------------------------------------- status
@app.get("/api/status")
def status():
    return jsonify(backend=True, ai=A.provider() is not None, provider=A.provider(),
                   model=A.active_model(), vision=A.supports_images())


# ---------------------------------------------------------------- auth
@app.post("/api/register")
def register():
    d = request.get_json(silent=True) or {}
    name, email, pw = (d.get("name") or "").strip(), (d.get("email") or "").strip().lower(), d.get("password") or ""
    if len(name) < 2 or len(name) > 80:
        return jsonify(ok=False, msg="Please enter your full name."), 400
    if not EMAIL_RE.match(email):
        return jsonify(ok=False, msg="Please enter a valid email address."), 400
    if len(pw) < 6:
        return jsonify(ok=False, msg="Password must be at least 6 characters."), 400
    if User.query.filter_by(email=email).first():
        return jsonify(ok=False, msg="An account with this email already exists."), 409
    u = User(name=name, email=email, password_hash=generate_password_hash(pw), profile={})
    db.session.add(u)
    db.session.commit()
    session.clear()
    session["uid"] = u.id
    session.permanent = True
    return jsonify(ok=True, user=u.to_public())


@app.post("/api/login")
def login():
    d = request.get_json(silent=True) or {}
    email = (d.get("email") or "").strip().lower()
    u = User.query.filter_by(email=email).first()
    if not u or not check_password_hash(u.password_hash, d.get("password") or ""):
        return jsonify(ok=False, msg="Incorrect email or password."), 401
    session.clear()
    session["uid"] = u.id
    session.permanent = bool(d.get("remember", True))
    return jsonify(ok=True, user=u.to_public())


@app.post("/api/logout")
def logout():
    session.clear()
    return jsonify(ok=True)


@app.get("/api/me")
def me():
    return jsonify(ok=True, user=require_user().to_public())


@app.put("/api/me")
def update_me():
    u = require_user()
    d = request.get_json(silent=True) or {}
    if "name" in d:
        name = str(d["name"]).strip()
        if not 2 <= len(name) <= 80:
            return jsonify(ok=False, msg="Please enter your full name."), 400
        u.name = name
    if isinstance(d.get("profile"), dict):
        prof = dict(u.profile or {})
        for k, v in d["profile"].items():
            if k in PROFILE_KEYS:
                if k == "avatar" and v and (not isinstance(v, str) or len(v) > 400_000 or not v.startswith("data:image/")):
                    return jsonify(ok=False, msg="Invalid profile photo."), 400
                prof[k] = v
        u.profile = prof
    db.session.commit()
    return jsonify(ok=True, user=u.to_public())


@app.post("/api/password")
def change_password():
    u = require_user()
    d = request.get_json(silent=True) or {}
    if not check_password_hash(u.password_hash, d.get("old") or ""):
        return jsonify(ok=False, msg="Current password is incorrect."), 400
    if len(d.get("new") or "") < 6:
        return jsonify(ok=False, msg="New password must be at least 6 characters."), 400
    u.password_hash = generate_password_hash(d["new"])
    db.session.commit()
    return jsonify(ok=True)


# ---------------------------------------------------------------- trips
def _trip_owned(trip_id: str, u: User) -> Trip | None:
    t = db.session.get(Trip, trip_id)
    if t and t.user_id != u.id:
        abort(404)
    return t


@app.get("/api/trips")
def list_trips():
    u = require_user()
    rows = Trip.query.filter_by(user_id=u.id).order_by(Trip.updated_at.desc()).all()
    conv = Conversation.query.filter_by(user_id=u.id, active=True).order_by(Conversation.id.desc()).first()
    return jsonify(ok=True, trips=[r.data for r in rows], draft=conv.draft_trip if conv else None)


@app.put("/api/trips/<trip_id>")
def upsert_trip(trip_id):
    u = require_user()
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or data.get("id") != trip_id or not re.fullmatch(r"[A-Za-z0-9_\-]{3,64}", trip_id):
        return jsonify(ok=False, msg="Invalid trip."), 400
    t = _trip_owned(trip_id, u)
    if t:
        t.data = data
    else:
        db.session.add(Trip(id=trip_id, user_id=u.id, data=data))
    db.session.commit()
    return jsonify(ok=True)


@app.delete("/api/trips/<trip_id>")
def delete_trip(trip_id):
    u = require_user()
    t = _trip_owned(trip_id, u)
    if t:
        db.session.delete(t)
        db.session.commit()
    return jsonify(ok=True)


# ---------------------------------------------------------------- AI chat
def _rate_limited(uid: int) -> bool:
    q, now = _chat_hits[uid], time.time()
    while q and now - q[0] > 3600:
        q.popleft()
    if len(q) >= CHAT_LIMIT_PER_HOUR:
        return True
    q.append(now)
    return False


def _sse(obj: dict) -> str:
    return f"data: {json.dumps(obj, ensure_ascii=False)}\n\n"


@app.post("/api/chat/reset")
def chat_reset():
    u = require_user()
    Conversation.query.filter_by(user_id=u.id, active=True).update({"active": False})
    db.session.commit()
    return jsonify(ok=True)


@app.post("/api/chat")
def chat():
    u = require_user()
    client = A.get_client()
    if client is None:
        return jsonify(ok=False, ai=False, msg="AI is not configured. Add ANTHROPIC_API_KEY or GROQ_API_KEY to the .env file."), 503
    d = request.get_json(silent=True) or {}
    text = (d.get("message") or "").strip()[:4000]
    image = d.get("image")
    if not text and not image:
        return jsonify(ok=False, msg="Empty message."), 400
    if _rate_limited(u.id):
        return jsonify(ok=False, msg="You've sent a lot of messages this hour. Please try again a bit later."), 429

    content = []
    if image:
        if not isinstance(image, dict) or image.get("media_type") not in IMAGE_TYPES or not isinstance(image.get("data"), str):
            return jsonify(ok=False, msg="Unsupported image. Use JPG, PNG, WEBP or GIF."), 400
        if len(image["data"]) > 6_000_000:
            return jsonify(ok=False, msg="Image is too large (max ~4 MB)."), 400
        content.append({"type": "image", "source": {"type": "base64", "media_type": image["media_type"], "data": image["data"]}})

    conv = active_conversation(u)
    history = list(conv.messages or [])
    if len(history) >= A.MAX_HISTORY_MESSAGES:
        return jsonify(ok=False, msg="This conversation is very long. Please start a new chat (↻ button)."), 409
    if not history:
        # Context for a new conversation: who the traveller is and today's date.
        content.insert(0, {"type": "text", "text":
                           f"<app_context>Traveller's name: {u.name}. Today's date: {time.strftime('%Y-%m-%d')}. "
                           f"Currency: PKR. Trips start from Islamabad unless the traveller says otherwise.</app_context>"})
    content.append({"type": "text", "text": text or "(The traveller sent this photo.)"})
    history.append({"role": "user", "content": content})

    uid, conv_id = u.id, conv.id

    def ctx_for() -> A.ToolContext:
        def user_profile():
            usr = db.session.get(User, uid)
            p = usr.profile or {}
            return {"name": usr.name, "home_city": p.get("city") or None, "interests": p.get("interests") or [],
                    "favourite_destinations": p.get("favourites") or [], "diet": p.get("diet") or None,
                    "health_notes": p.get("health") or None,
                    "has_emergency_contact": bool(p.get("emergencyName") and p.get("emergencyPhone"))}

        def list_trips():
            return [r.data for r in Trip.query.filter_by(user_id=uid).all()]

        def get_trip(tid):
            r = db.session.get(Trip, tid)
            return r.data if r and r.user_id == uid else None

        def save_trip(trip):
            r = db.session.get(Trip, trip["id"])
            if r and r.user_id != uid:
                raise ValueError("trip belongs to another user")
            if r:
                r.data = trip
            else:
                db.session.add(Trip(id=trip["id"], user_id=uid, data=trip))
            db.session.commit()

        def get_draft():
            return db.session.get(Conversation, conv_id).draft_trip

        def set_draft(trip):
            c = db.session.get(Conversation, conv_id)
            c.draft_trip = trip
            db.session.commit()

        return A.ToolContext(user_profile, list_trips, get_trip, save_trip, get_draft, set_draft)

    @stream_with_context
    def generate():
        ctx = ctx_for()
        usage = {}
        try:
            for ev in A.run_agent(client, history, ctx):
                if ev["type"] == "usage":
                    usage = ev
                    continue
                yield _sse(ev)
        except A.AUTH_ERRORS:
            yield _sse({"type": "error", "message": "The AI key is invalid. Please check the API key in .env."})
        except A.RATE_LIMIT_ERRORS as e:
            log.warning("AI rate limited: %s", e.message)
            yield _sse({"type": "error", "message": "The AI is busy right now. Please try again in a minute."})
        except A.CONNECTION_ERRORS:
            yield _sse({"type": "error", "message": "Couldn't reach the AI service. Check the internet connection."})
        except A.API_ERRORS as e:
            log.error("AI API error %s: %s", e.status_code, e.message)
            yield _sse({"type": "error", "message": "The AI service returned an error. Please try again."})
        except Exception:
            log.exception("chat failed")
            yield _sse({"type": "error", "message": "Something went wrong. Please try again."})
        finally:
            c = db.session.get(Conversation, conv_id)
            c.messages = history
            c.input_tokens = (c.input_tokens or 0) + usage.get("input", 0)
            c.output_tokens = (c.output_tokens or 0) + usage.get("output", 0)
            c.cache_read_tokens = (c.cache_read_tokens or 0) + usage.get("cache_read", 0)
            db.session.commit()
        yield _sse({"type": "done"})

    return Response(generate(), mimetype="text/event-stream",
                    headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    log.info("The Travel Agency running on http://localhost:%s  (AI %s)", port,
             f"enabled: {A.provider()} / {A.active_model()}" if A.provider()
             else "disabled - add ANTHROPIC_API_KEY or GROQ_API_KEY to .env")
    app.run(host=os.getenv("HOST", "127.0.0.1"), port=port, debug=os.getenv("FLASK_DEBUG") == "1", threaded=True)
