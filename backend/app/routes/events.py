import asyncio
import json
import math
from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field

from app.routes.auth import limited, verify_bearer_token
from app.services.street_reports import DEPTH, DRY, WET

router = APIRouter(prefix="/events", tags=["events"])

_MAX_PAYLOAD_BYTES = 8192
_MAX_FIELD_LEN = 128

# Our own choice, not measured. Many phones can share one IP address, so that limit is wider.
_REPORT_WINDOW_S = 600
_REPORTS_PER_ACCOUNT = 10
_REPORTS_PER_IP = 30


class TrackEventRequest(BaseModel):
    session_id: str
    action: str
    lat: float | None = None
    lng: float | None = None
    payload: dict[str, Any] = Field(default_factory=dict)


def _redact_event(item: dict[str, Any]) -> dict[str, Any]:
    sid = str(item.get("session_id") or "")
    redacted_sid = f"{sid[:4]}***" if len(sid) > 4 else "***"
    lat = item.get("lat")
    lng = item.get("lng")
    return {
        "session_id": redacted_sid,
        "action": str(item.get("action") or ""),
        "lat": round(float(lat), 2) if isinstance(lat, (int, float)) and math.isfinite(lat) else None,
        "lng": round(float(lng), 2) if isinstance(lng, (int, float)) and math.isfinite(lng) else None,
        "payload": item.get("payload") if isinstance(item.get("payload"), dict) else {},
        "ts": str(item.get("ts") or ""),
    }


def _flood_report(req: TrackEventRequest) -> dict[str, Any]:
    """The parts of a road report we keep. Anything else the browser sent is dropped."""
    kind, depth = req.payload.get("kind"), req.payload.get("depth")
    if req.lat is None or req.lng is None:
        raise HTTPException(status_code=422, detail="a report needs lat and lng")
    if not isinstance(kind, str) or kind not in WET | DRY:
        raise HTTPException(status_code=422, detail="unknown report kind")
    if depth is not None and (kind != "water" or not isinstance(depth, str) or depth not in DEPTH):
        raise HTTPException(status_code=422, detail="unknown report depth")
    return {"kind": kind, "depth": depth, "demo": bool(req.payload.get("demo"))}


async def _limit_reports(request: Request) -> None:
    """Slows down fake reports. It cannot stop them: the browser makes its own session id."""
    st = request.app.state.chrok
    # Railway puts the rider's own address in X-Real-IP. Without it every rider would share the proxy's address.
    ip = request.headers.get("x-real-ip") or (request.client.host if request.client else "")
    try:
        uid = await verify_bearer_token(request)
        blocked = await limited(st.redis, f"report-ip:{ip}", _REPORTS_PER_IP, _REPORT_WINDOW_S)
        if uid is not None:
            blocked = await limited(st.redis, f"report-user:{uid}", _REPORTS_PER_ACCOUNT, _REPORT_WINDOW_S) or blocked
    except Exception:
        raise HTTPException(status_code=503, detail="reports_unavailable")
    if blocked:
        raise HTTPException(status_code=429, detail="rate_limit")


@router.post("/track")
async def track(request: Request, req: TrackEventRequest) -> dict:
    st = request.app.state.chrok
    action = req.action.strip()[:_MAX_FIELD_LEN]
    session_id = req.session_id.strip()[:_MAX_FIELD_LEN]
    if not action or not session_id:
        raise HTTPException(status_code=422, detail="session_id and action are required")

    if req.lat is not None and (not math.isfinite(req.lat) or not (-90.0 <= req.lat <= 90.0)):
        raise HTTPException(status_code=422, detail="lat must be a finite number between -90 and 90")
    if req.lng is not None and (not math.isfinite(req.lng) or not (-180.0 <= req.lng <= 180.0)):
        raise HTTPException(status_code=422, detail="lng must be a finite number between -180 and 180")

    payload = req.payload
    if action == "flood_report":
        payload = _flood_report(req)
        await _limit_reports(request)

    try:
        payload_str = json.dumps(payload, allow_nan=False)
    except (TypeError, ValueError):
        raise HTTPException(status_code=422, detail="payload must be valid JSON with finite numbers")
    if len(payload_str.encode("utf-8")) > _MAX_PAYLOAD_BYTES:
        raise HTTPException(status_code=413, detail="payload exceeds maximum allowed size")

    async def _store_postgres() -> bool:
        if st.db is None:
            return False
        try:
            await st.db.execute(
                "INSERT INTO user_events (session_id, action, lat, lng, payload) VALUES ($1, $2, $3, $4, $5)",
                session_id,
                action,
                req.lat,
                req.lng,
                payload_str,
            )
            return True
        except Exception:
            return False

    async def _store_redis() -> bool:
        if st.redis is None:
            return False
        try:
            entry = json.dumps({
                "session_id": session_id,
                "action": action,
                "lat": req.lat,
                "lng": req.lng,
                "payload": payload,
            }, allow_nan=False)
            async with st.redis.pipeline(transaction=False) as pipe:
                pipe.lpush("chrok:events:recent", entry)
                pipe.ltrim("chrok:events:recent", 0, 49)
                await pipe.execute()
            return True
        except Exception:
            return False

    stored_postgres, stored_redis = await asyncio.gather(_store_postgres(), _store_redis())

    return {"ok": True, "stored_postgres": stored_postgres, "stored_redis": stored_redis}


@router.get("/recent")
async def recent(request: Request, response: Response) -> list[dict]:
    if await verify_bearer_token(request) is None:
        raise HTTPException(status_code=401, detail="authentication_required")
    response.headers["Cache-Control"] = "no-store"

    st = request.app.state.chrok
    if st.redis is not None:
        try:
            items = await st.redis.lrange("chrok:events:recent", 0, 29)
            if items:
                out = []
                for raw in items:
                    try:
                        out.append(_redact_event(json.loads(raw)))
                    except Exception:
                        pass
                if out:
                    return out
        except Exception:
            pass

    if st.db is not None:
        try:
            rows = await st.db.fetch(
                "SELECT session_id, action, lat, lng, payload, occurred_at::text AS ts "
                "FROM user_events ORDER BY id DESC LIMIT 30"
            )
            out = []
            for r in rows:
                try:
                    p = json.loads(r["payload"] or "{}")
                except Exception:
                    p = {}
                out.append(_redact_event({
                    "session_id": r["session_id"] or "",
                    "action": r["action"] or "",
                    "lat": r["lat"],
                    "lng": r["lng"],
                    "payload": p,
                    "ts": r["ts"] or "",
                }))
            return out
        except Exception:
            pass

    return []
