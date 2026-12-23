"""Chrok live street reports: simple rules, no AI. Copy to backend/app/services/street_reports.py.

Turns rider reports into one status per spot. The limits below are our own choice, not measured. Tune them after real storms.
"""
import math
from datetime import datetime, timedelta

KEEP = timedelta(hours=3)      # older reports are dropped
NEAR_M = 100                   # reports this close are about the same spot
AREA = (11.35, 11.75, 104.70, 105.05)  # Phnom Penh box: south, north, west, east
DEPTH = {"ankle": 1, "hub": 2, "exhaust": 3, "knee": 4}
WET, DRY = {"water", "blocked"}, {"receded", "dry"}


def _metres(a, b):
    y = (a["lat"] - b["lat"]) * 110_600
    x = (a["lng"] - b["lng"]) * 111_320 * math.cos(math.radians(a["lat"]))
    return math.hypot(x, y)


def _usable(r, now):
    lat, lng = r.get("lat"), r.get("lng")
    return (
        not r.get("demo")
        and r.get("kind") in WET | DRY
        and isinstance(lat, (int, float)) and isinstance(lng, (int, float))
        and AREA[0] <= lat <= AREA[1] and AREA[2] <= lng <= AREA[3]
        and timedelta(0) <= now - r["at"] <= KEEP
    )


def street_status(reports: list[dict], now: datetime) -> list[dict]:
    """reports: {session, kind, depth, lat, lng, at, demo}. Returns only spots that riders say are wet or blocked now."""
    spots: list[list[dict]] = []
    for r in sorted((r for r in reports if _usable(r, now)), key=lambda r: r["at"], reverse=True):
        home = min((s for s in spots if _metres(s[0], r) <= NEAR_M), key=lambda s: _metres(s[0], r), default=None)
        if home is None:
            spots.append([r])
        elif all(x["session"] != r["session"] for x in home):  # one voice per rider: the newest one
            home.append(r)
    out = []
    for s in spots:
        wet = [r for r in s if r["kind"] in WET]
        dry = [r for r in s if r["kind"] in DRY]
        newest_wet = max((r["at"] for r in wet), default=None)
        # Dry clears a spot only when it is newer than the last wet report and at least as many riders say so.
        if not wet or (len(dry) >= len(wet) and max(r["at"] for r in dry) > newest_wet):
            continue
        depths = [r["depth"] for r in wet if r.get("depth") in DEPTH]
        out.append({
            "lat": round(sum(r["lat"] for r in wet) / len(wet), 4),
            "lng": round(sum(r["lng"] for r in wet) / len(wet), 4),
            "level": "several" if len(wet) >= 2 else "one",
            "riders": len(wet),
            "mixed": bool(dry),
            "blocked": any(r["kind"] == "blocked" for r in wet),
            "depth": max(depths, key=DEPTH.get) if depths else None,
            "last_report": newest_wet.isoformat(),
        })
    return out
