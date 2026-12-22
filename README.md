# Chrok (ច្រក)

[Open Chrok on the web](https://chrok.vercel.app/) · [Open fullscreen in Telegram](https://t.me/chrok_main_bot?startapp&mode=fullscreen)

Chrok is a mobile-first, flood-aware navigation app for Phnom Penh. It shows
streets where people reported flooding, compares routes, finds
covered shelter nearby, and guides riders turn by turn, in English and Khmer.

## Features

- **Reported flooding:** streets from a survey and the news, coloured by the
  depth people reported. A street with no report may still be flooded.
- **Live rain:** rain now, and a forecast for the next 3 hours, from Open-Meteo.
- **Live reports:** riders report water, a blocked road, receded water or a dry
  road. The map shows spots reported wet or blocked in the last 3 hours. Reports
  do not change routes.
- **Routing:** up to three ways to a place. The one with at least 100 m less on
  reported streets than the shortest is called "Plov Chrok". Each route names
  the reported streets it avoids or uses.
- **Navigation:** turn-by-turn guidance from your live GPS position.
- **Places:** search across about 7,500 Phnom Penh places, plus nearby
  shelters, petrol stations, and markets.
- **Map styles:** the custom Chrok Monsoon style (Monsoon Mist by day,
  Midnight Monsoon at night) or OpenStreetMap, with Khmer map labels.
- **Settings:** English / Khmer, System / Day / Night themes, and a 0–100%
  Liquid Glass slider.
- **PWA:** installable on phones, with a service worker for offline loading.

## How it works

| Part | Stack | Hosted on |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, MapLibre GL | Vercel |
| Backend | Python FastAPI with a Rust core (PyO3) | Railway |

The backend loads a road graph of Greater Phnom Penh (about 142k nodes) and
small neural models for rainfall, flood depth, traffic, flood impact, and
route cost. It refreshes live weather from Open-Meteo and serves flood,
traffic, place, routing, and auth endpoints. Postgres and Redis are optional;
without them the backend uses built-in fallbacks. Rider road reports need both.

The training and data-building scripts live in `backend/pipeline/`.

## Run locally

### Frontend

```bash
cd frontend
pnpm install
pnpm dev
```

The frontend opens at http://localhost:5173 and uses the hosted Railway
backend by default. To use a local backend instead:

```bash
cd frontend
VITE_API_URL=http://localhost:8000 pnpm dev
```

Other useful commands: `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm preview`.

### Backend

Requires Python 3.12 and a Rust toolchain. (The Rust core does not build on
Python 3.14 yet.)

```bash
cd backend
uv venv -p 3.12 .venv
uv pip install -p .venv maturin -r requirements.txt
cd rust_core && VIRTUAL_ENV=../.venv ../.venv/bin/maturin develop --release --uv && cd ..
.venv/bin/uvicorn app.main:app --port 8000
```

Check it at http://localhost:8000/health.

Run the backend tests (they need no database):

```bash
cd backend
uv pip install -p .venv pytest
.venv/bin/python -m pytest
```

To run the backend with Postgres and Redis instead, use Docker:

```bash
cd backend
docker compose up
```

## More

See [`frontend/README.md`](frontend/README.md) for the frontend source
structure, session behavior, PWA details, and deployment notes.
