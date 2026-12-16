# The Travel Agency: AI-Powered Smart Travel Agency

*Explore More. Travel Smart. Discover Better.*

A full travel-planning website with a **real AI travel agent** (Claude by Anthropic), a Python Flask backend and a database.

---

## 1. Kaise chalayen (Quick start)

### Windows
1. Python 3.10+ install karein (python.org). Install karte waqt **"Add Python to PATH"** tick karein.
2. Folder unzip karein aur **`run.bat`** pe double-click karein.
3. Pehli baar ye packages install karega aur browser mein `http://localhost:5000` khol dega.

### Mac / Linux
```bash
./run.sh
```

### Real AI agent on karna
1. https://console.anthropic.com pe account banayen, **API Keys** mein nayi key banayen (billing add karni hogi).
2. Project folder mein `.env` file kholein (pehli dafa chalane pe `.env.example` se khud ban jati hai) aur likhein:
   ```
   ANTHROPIC_API_KEY=sk-ant-...apni-key...
   ```
3. Server band karke dobara chalayen. AI Assistant page pe **"Real AI agent"** badge nazar aayega.

> API key ke baghair bhi website poori chalti hai: chatbot tab offline demo mode mein rules se kaam karta hai.
> `.env` file kabhi kisi ko na bhejein, aur GitHub pe upload na karein (`.gitignore` mein already shamil hai).

---

## 2. AI agent kya kar sakta hai

The agent is a real tool-using AI. It decides by itself which tool to call:

| Tool | Kaam |
|---|---|
| `get_user_profile` | Saved preferences (interests, diet, health, saved trips) parhna, taake dobara na pooche |
| `get_destination_info` | Attractions, food, restaurants, hospitals, weather notes |
| `find_accommodations` | Sample hotels/hostels/camps, price filter ke saath |
| `compare_transport` | Car / bus / private / flight ka kharcha aur waqt, recommendation ke saath |
| `calculate_budget` | Mukhtalif scenarios ka budget compare karna (bina save kiye) |
| `create_trip_plan` | Poora plan (budget + itinerary) banana; dashboard pe **foran** nazar aata hai |
| `set_custom_itinerary` | Apni marzi ka din-ba-din schedule likhna |
| `save_trip` | Trip ko My Trips mein save karna |
| `web_search` | **Live** mausam, road closures (KKH, Babusar), flights, events |

**Features**
- Natural baat-cheet **English, اردو aur Roman Urdu** mein; jis zubaan mein aap likhen, usi mein jawab
- Jawab **live type** hota dikhta hai, aur status bhi ("Finding places to stay…")
- Chat mein **photo attach** karein aur poochein "ye jagah kahan hai? yahan ka trip plan karo"
- Plan card aur dashboard khud update hote hain; "din 7 kar do" kehne pe plan update ho jata hai
- Health guidance sirf general precautions tak; diagnosis nahi, doctor se rujoo ka mashwara
- Cost control: per-user hourly message limit (`CHAT_LIMIT_PER_HOUR`), prompt caching, token usage database mein record hota hai
- Agar AI kisi wajah se band ho to chatbot khud offline mode pe chala jata hai

All prices are **estimates** (PKR). Accommodation listings are **samples, not verified availability**. The agent can't make real bookings or take payments.

---

## 3. Website features

| Page | Kya karta hai |
|---|---|
| Login / Signup | Server pe secure accounts (hashed passwords), Remember me, demo account |
| Home | Hero, robot + chat widget, Trip Plan card, destinations, recommendations, food/tips/health/manager cards |
| AI Assistant | Real AI chat + live "Current plan" panel + suggested questions |
| Plan New Trip | Manual form with live budget preview; trips edit bhi yahin hote hain |
| Destinations | Search, favourites, detail modal, interest-based suggestions |
| Hotels & Hostels | Filter, sort, compare (up to 3), details, Book Now (booking request record) |
| Trip Manager | Editable itinerary, expenses, reminders, bookings, emergency info, print |
| Budget Calculator | Live sliders, chart, breakdown, "Apply to my trip" |
| Travel Guide / Food Guide / Health Support | Transport, local food with diet filters, health checklist, hospitals, medicine reminders |
| My Trips / Profile / Settings | Trip status, profile photo, preferences, password change |

---

## 4. Folder structure

```
index.html, dashboard.html     Website pages
css/style.css                  Theme
js/data.js                     Destinations, attractions, food, hotels (source of truth)
js/planner.js                  Budget / transport / itinerary engine (browser)
js/chatbot.js                  Chat UI: real AI mode + offline mode
js/storage.js                  Local cache + server sync
js/app.js                      Pages & routing
backend/app.py                 Flask server: website, auth, trips, /api/chat (streaming)
backend/agent.py               Claude agent: system prompt, tools, agent loop
backend/planner.py             Same planner engine in Python (used by the agent's tools)
backend/models.py              Database tables: users, trips, conversations
backend/data/travel_data.json  Generated from js/data.js
tools/export_data.js           Regenerates travel_data.json:  node tools/export_data.js
vendor/                        Bootstrap, Font Awesome, Chart.js (offline copies)
```

Agar aap `js/data.js` mein destinations ya prices badlen, to `node tools/export_data.js` chalayen taake AI agent ko bhi naya data mile. Budget ke formulas `js/planner.js` aur `backend/planner.py` dono mein hain; dono ko saath badlen.

---

## 5. MySQL use karna (optional)

Default database SQLite hai (`backend/instance/travel_agency.db`), koi setup nahi chahiye. MySQL ke liye:

```bash
pip install pymysql
mysql -u root -p < backend/schema_mysql.sql
```
Phir `.env` mein:
```
DATABASE_URL=mysql+pymysql://tta_user:change_this_password@localhost:3306/travel_agency?charset=utf8mb4
```
Tables app khud bana leti hai.

---

## 6. API endpoints

| Method | URL | Kaam |
|---|---|---|
| GET | `/api/status` | Backend + AI on hai ya nahi, `database` (sqlite / postgresql / mysql) aur `persistent` (Vercel pe SQLite = `false`, accounts restart pe delete) |
| POST | `/api/register`, `/api/login`, `/api/logout` | Accounts |
| GET / PUT | `/api/me` | Profile |
| POST | `/api/password` | Password change |
| GET | `/api/trips` | Trips + AI draft |
| PUT / DELETE | `/api/trips/<id>` | Trip save / delete |
| POST | `/api/chat` | AI agent (Server-Sent Events stream) |
| POST | `/api/chat/reset` | Nayi conversation |

---

## 7. Online deploy karna (future)

- Use a production server, e.g. `cd backend && gunicorn -w 2 -k gthread --threads 8 "app:app"`, behind Nginx with `proxy_buffering off` for `/api/chat`.
- Set `SECRET_KEY`, `SESSION_COOKIE_SECURE=1` (HTTPS) and a Postgres or MySQL `DATABASE_URL`.
- **Vercel:** `DATABASE_URL` zaroori hai. Iske bagair SQLite temp folder mein banti hai aur har restart pe accounts delete ho jate hain. Neon ya Vercel Postgres ka URL (`postgres://...` ya `postgresql://...`) seedha paste kar dein; app khud psycopg driver use kar leti hai. `SECRET_KEY` bhi set karein, warna users logout hote rahenge.
- Real hotel availability and payments need a booking partner API (not included).
