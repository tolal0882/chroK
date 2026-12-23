from datetime import datetime, timedelta, timezone
from app.services.street_reports import street_status

NOW = datetime(2026, 12, 22, 12, tzinfo=timezone.utc)


def rep(session, kind="water", depth="hub", mins=10, lat=11.5600, lng=104.8800, demo=False):
    return dict(session=session, kind=kind, depth=depth if kind == "water" else None, lat=lat, lng=lng, at=NOW - timedelta(minutes=mins), demo=demo)


def one(*r):
    s = street_status(list(r), NOW)
    return s[0] if s else None


def test_one_report_is_only_one():
    assert one(rep("a"))["level"] == "one"

def test_two_riders_make_it_stronger_and_use_the_deepest():
    s = one(rep("a", depth="ankle"), rep("b", depth="knee", lat=11.5604))
    assert (s["level"], s["riders"], s["depth"]) == ("several", 2, "knee")

def test_exhaust_is_deeper_than_hub_and_less_than_knee():
    assert one(rep("a", depth="exhaust"), rep("b", depth="hub"))["depth"] == "exhaust"
    assert one(rep("a", depth="exhaust"), rep("b", depth="knee"))["depth"] == "knee"

def test_one_rider_tapping_many_times_counts_once():
    assert one(*[rep("a", mins=m) for m in range(1, 9)])["riders"] == 1

def test_old_and_future_reports_are_dropped():
    assert one(rep("a", mins=181)) is None and one(rep("a", mins=-5)) is None

def test_demo_and_far_away_reports_are_dropped():
    assert one(rep("a", demo=True)) is None and one(rep("a", lat=13.36, lng=103.86)) is None

def test_newer_dry_clears_one_wet():
    assert one(rep("a", mins=60), rep("b", kind="dry", mins=5)) is None

def test_same_rider_can_clear_their_own_report():
    assert one(rep("a", mins=60), rep("a", kind="receded", mins=5)) is None

def test_one_dry_does_not_clear_two_wet():
    s = one(rep("a", mins=60), rep("b", mins=50), rep("c", kind="dry", mins=5))
    assert s["riders"] == 2 and s["mixed"]

def test_older_dry_does_not_clear():
    assert one(rep("a", kind="dry", mins=60), rep("b", mins=5))["level"] == "one"

def test_different_streets_stay_apart():
    assert len(street_status([rep("a"), rep("b", lat=11.5700)], NOW)) == 2

def test_dry_only_is_not_shown():
    assert one(rep("a", kind="dry")) is None

def test_blocked_has_no_depth():
    s = one(rep("a", kind="blocked"))
    assert s["blocked"] and s["depth"] is None
