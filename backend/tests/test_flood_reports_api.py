import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.routes import events, flood
from app.services.cache import TTLCache


class Db:
    def __init__(self):
        self.rows, self.broken, self.user, self.reads = [], False, None, 0

    async def fetchval(self, *_):
        return self.user

    async def execute(self, _sql, session, action, lat, lng, payload):
        if self.broken:
            raise OSError("down")
        self.add(session, lat, lng, payload)

    async def fetch(self, *_, **__):
        self.reads += 1
        if self.broken:
            raise OSError("down")
        return list(self.rows)

    def add(self, session, lat, lng, payload, minutes=0):
        at = datetime.now(timezone.utc) - timedelta(minutes=minutes)
        self.rows.append(dict(session_id=session, lat=lat, lng=lng, payload=payload, occurred_at=at))


class Redis:
    def __init__(self):
        self.counts = {}

    async def eval(self, _script, _n, key, _seconds):
        self.counts[key] = self.counts.get(key, 0) + 1
        return self.counts[key]


@pytest.fixture
def api():
    app = FastAPI()
    app.include_router(events.router)
    app.include_router(flood.router)
    app.state.chrok = SimpleNamespace(db=Db(), redis=Redis(), cache=TTLCache())
    client = TestClient(app)
    client.st = app.state.chrok
    return client


def send(api, session="rider-a", ip="1.1.1.1", lat=11.56, lng=104.88, **payload):
    body = {"session_id": session, "action": "flood_report", "lat": lat, "lng": lng, "payload": {"kind": "water", "depth": "hub"} | payload}
    return api.post("/events/track", json=body, headers={"x-real-ip": ip})


def spots(api):
    api.st.cache = TTLCache()
    return api.get("/flood/reports").json()["spots"]


def test_a_report_shows_without_who_sent_it(api):
    send(api)
    assert spots(api)[0]["riders"] == 1
    send(api, session="rider-b")
    text = api.get("/flood/reports").text + json.dumps(spots(api))
    assert spots(api)[0]["riders"] == 2
    assert "rider-" not in text and "session" not in text


@pytest.mark.parametrize("bad", [{"kind": "lava"}, {"kind": ["water"]}, {"depth": "neck"}, {"kind": "dry"}, {"lat": None}])
def test_bad_reports_are_refused(api, bad):
    assert send(api, **bad).status_code == 422
    assert api.st.db.rows == []


@pytest.mark.parametrize("depth", ["ankle", "hub", "exhaust", "knee"])
def test_every_depth_in_the_app_is_saved_and_shown(api, depth):
    assert send(api, depth=depth).json()["stored_postgres"] is True
    assert spots(api)[0]["depth"] == depth


def test_only_the_needed_parts_are_saved(api):
    assert send(api, kind="dry", depth=None, place="My house").status_code == 200
    assert json.loads(api.st.db.rows[0]["payload"]) == {"kind": "dry", "depth": None, "demo": False}


def test_limit_for_each_ip(api):
    assert [send(api).status_code for _ in range(31)] == [200] * 30 + [429]
    assert send(api, ip="2.2.2.2").status_code == 200


def test_limit_for_each_account(api):
    api.st.db.user = 7
    assert [send(api, ip=f"1.1.1.{n}").status_code for n in range(11)] == [200] * 10 + [429]


def test_other_events_have_no_report_limit(api):
    body = {"session_id": "a", "action": "map_tap", "payload": {"any": 1}}
    assert all(api.post("/events/track", json=body).json()["stored_postgres"] for _ in range(40))


def test_database_off_is_an_error_not_an_empty_list(api):
    api.st.db.broken = True
    assert api.get("/flood/reports").status_code == 503
    assert send(api).json()["stored_postgres"] is False
    api.st.db = None
    assert api.get("/flood/reports").status_code == 503


def test_broken_rows_do_not_hide_good_ones(api):
    for payload in ("", "[]", '"x"', '{"kind": ["water"]}', '{"kind": "water", "depth": {}}', "{}"):
        api.st.db.add("x", 11.6, 104.9, payload)
    send(api)
    assert len(spots(api)) == 1


def test_a_database_clock_ahead_of_ours_keeps_new_reports(api):
    api.st.db.add("a", 11.56, 104.88, '{"kind":"water","depth":"hub"}', minutes=-1)
    assert len(spots(api)) == 1


def test_reads_are_cached(api):
    for _ in range(5):
        assert api.get("/flood/reports").json() == {"spots": []}
    assert api.st.db.reads == 1
