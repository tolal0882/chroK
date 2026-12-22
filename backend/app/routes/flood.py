import asyncio
import json
import logging
import math
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request, Response

from app.services.cache import build_cached_response, make_cached_payload
from app.services.street_reports import street_status
from app.services.weather import get_rain_nowcast

router = APIRouter(prefix="/flood", tags=["flood"])

logger = logging.getLogger("chrok.flood")

_FLOOD_CACHE_CONTROL = "public, max-age=15, stale-while-revalidate=15"


@router.get("/rain")
async def rain_nowcast(request: Request) -> Response:
    st = request.app.state.chrok
    rain = await get_rain_nowcast(st)
    entry = getattr(st, "rain_nowcast_entry", None)
    if entry is None:
        entry = make_cached_payload(json.dumps(rain, separators=(",", ":")), 15.0)
    return await build_cached_response(request, entry, _FLOOD_CACHE_CONTROL)


@router.get("/spots")
async def spots(request: Request) -> Response:
    st = request.app.state.chrok
    rain = await get_rain_nowcast(st)
    steps = rain.get("steps_mm_per_hr") or [0.0] * 5
    clean_steps = [float(x) if math.isfinite(float(x)) else 0.0 for x in steps[:5]]
    cache_key = ("flood_spots", tuple(clean_steps))
    entry = st.cache.get(cache_key)
    if entry is None:
        raw_json = await asyncio.to_thread(st.engine.predict_spots, clean_steps)
        entry = st.cache.set(cache_key, raw_json, 15.0)
    return await build_cached_response(request, entry, _FLOOD_CACHE_CONTROL)


@router.get("/impact")
async def impact(request: Request, step: int = 0, rain_mm: float | None = None) -> Response:
    st = request.app.state.chrok
    if rain_mm is not None and (not math.isfinite(rain_mm) or rain_mm < 0.0 or rain_mm > 500.0):
        raise HTTPException(status_code=422, detail="rain_mm must be a finite number between 0 and 500")
    s = max(0, min(4, step))
    if rain_mm is not None:
        rain_now = float(rain_mm)
        ttl = 60.0
    else:
        rain = await get_rain_nowcast(st)
        steps = rain.get("steps_mm_per_hr") or [rain.get("mm_per_hr", 0.0)] * 5
        rain_now = float(steps[s] if s < len(steps) else rain.get("mm_per_hr", 0.0))
        ttl = 15.0
    if not math.isfinite(rain_now) or rain_now < 0.0:
        rain_now = 0.0
    cache_key = ("flood_impact", s, rain_now)
    entry = st.cache.get(cache_key)
    if entry is None:
        rain_3h = rain_now * (1.2 + 0.35 * s)
        raw_json = await asyncio.to_thread(st.engine.predict_impact, rain_now, rain_3h)
        entry = st.cache.set(cache_key, raw_json, ttl)
    return await build_cached_response(request, entry, _FLOOD_CACHE_CONTROL)


def _rider_report(row) -> dict | None:
    """One saved report in the shape street_status reads. None when the saved row is broken."""
    try:
        saved = json.loads(row["payload"])
        kind, depth = saved["kind"], saved.get("depth")
    except (AttributeError, KeyError, TypeError, ValueError):
        return None
    if not isinstance(kind, str) or not isinstance(depth, str | None):
        return None
    return {
        "session": row["session_id"], "kind": kind, "depth": depth, "demo": saved.get("demo"),
        "lat": row["lat"], "lng": row["lng"], "at": row["occurred_at"],
    }


@router.get("/reports")
async def reports(request: Request) -> Response:
    """Spots riders say are wet or blocked now. Never who reported, and never single reports."""
    st = request.app.state.chrok
    entry = st.cache.get("flood_reports")
    if entry is None:
        # An error, not an empty list: "no reports" and "we do not know" are different things.
        if st.db is None:
            raise HTTPException(status_code=503, detail="reports_unavailable")
        try:
            rows = await st.db.fetch(
                "SELECT session_id, lat, lng, payload, occurred_at FROM user_events "
                "WHERE action = 'flood_report' AND occurred_at > now() - interval '3 hours' "
                "ORDER BY occurred_at DESC LIMIT 500",
                timeout=5,
            )
        except Exception as exc:
            logger.warning("flood reports could not be read: %s", exc)
            raise HTTPException(status_code=503, detail="reports_unavailable")
        # The database clock can be a little ahead of ours. A report it just saved is not from the future.
        now = max([datetime.now(timezone.utc), *(row["occurred_at"] for row in rows)])
        spots = street_status([r for r in map(_rider_report, rows) if r is not None], now)
        entry = st.cache.set("flood_reports", json.dumps({"spots": spots}, separators=(",", ":")), 30.0)
    return await build_cached_response(request, entry, "no-cache")
