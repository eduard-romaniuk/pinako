from datetime import date

import pytest

from pinako import api, db, errors, model
from pinako.func import practice


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "secret": "test",
            "privileges": {"practice:use": model.User.RANK_REGULAR},
        }
    )


@pytest.fixture
def make_ctx(context_factory, user_factory):
    users = {}

    def factory(params=None, who="me", rank=model.User.RANK_REGULAR):
        if who not in users:
            user = user_factory(rank=rank)
            db.session.add(user)
            db.session.flush()
            users[who] = user
        return context_factory(params=params or {}, user=users[who])

    return factory


@pytest.fixture
def items(item_factory):
    made = [item_factory(id=i) for i in range(1, 8)]
    db.session.add_all(made)
    db.session.flush()
    return made


def _pose(item_id, seconds=60, flipped=False):
    return {"itemId": item_id, "seconds": seconds, "flipped": flipped}


def _save(
    make_ctx,
    started="2026-12-09T08:30:00Z",
    offset=0,
    poses=None,
    who="me",
    title="Classic · 1 min",
):
    return api.practice_api.create_session(
        make_ctx(
            {
                "startedAt": started,
                "utcOffset": offset,
                "type": "classic",
                "title": title,
                "settings": {"type": "classic"},
                "poses": poses if poses is not None else [_pose(1), _pose(2)],
            },
            who=who,
        )
    )


def test_saving_and_reading_a_session(make_ctx, items):
    saved = _save(
        make_ctx, poses=[_pose(2, 45, True), _pose(1, 30), _pose(3, 15)]
    )
    assert saved["drawnSeconds"] == 90
    assert saved["poseCount"] == 3
    assert saved["day"] == "2026-12-09"
    assert saved["settings"] == {"type": "classic"}
    assert [p["itemId"] for p in saved["poses"]] == [2, 1, 3]
    assert saved["poses"][0]["flipped"] is True
    assert "generated-thumbnails/2_" in saved["poses"][0]["thumbnailUrl"]
    got = api.practice_api.get_session(make_ctx(), {"session_id": saved["id"]})
    assert got["poses"] == saved["poses"]


def test_memory_sessions_keep_their_peeks(make_ctx, items):
    saved = api.practice_api.create_session(
        make_ctx(
            {
                "startedAt": "2026-12-09T08:30:00Z",
                "utcOffset": 0,
                "type": "memory",
                "title": "Memory · Flash 30 sec",
                "settings": {"type": "memory"},
                "peeks": 3,
                "poses": [_pose(1, 120)],
            }
        )
    )
    assert saved["type"] == "memory"
    assert saved["peeks"] == 3
    listed = api.practice_api.get_sessions(make_ctx())["results"]
    assert listed[0]["peeks"] == 3
    # sessions saved without peeks have none
    assert _save(make_ctx)["peeks"] == 0


def test_the_day_is_the_local_day(make_ctx, items):
    # 23:30 UTC is already the next day in UTC+2, and 01:00 is still the day
    # before in UTC-5
    east = _save(make_ctx, "2026-12-09T23:30:00Z", 120)
    west = _save(make_ctx, "2026-12-10T01:00:00Z", -300)
    assert east["day"] == "2026-12-10"
    assert west["day"] == "2026-12-09"


def test_a_deleted_item_stays_as_a_gap(make_ctx, items):
    saved = _save(make_ctx, poses=[_pose(1), _pose(2)])
    db.session.query(model.Item).filter(model.Item.item_id == 1).delete()
    db.session.expire_all()
    got = api.practice_api.get_session(make_ctx(), {"session_id": saved["id"]})
    assert got["poseCount"] == 2
    assert got["poses"][0]["itemId"] is None
    assert got["poses"][0]["thumbnailUrl"] is None
    assert got["poses"][1]["itemId"] == 2


def test_an_unknown_item_is_saved_as_a_gap(make_ctx, items):
    saved = _save(make_ctx, poses=[_pose(999), _pose(2)])
    assert saved["poses"][0]["itemId"] is None
    assert saved["drawnSeconds"] == 120


def test_listing_sessions_newest_first(make_ctx, items):
    _save(make_ctx, "2026-12-08T10:00:00Z")
    _save(make_ctx, "2026-12-10T10:00:00Z", title="Newest")
    _save(make_ctx, "2026-12-09T10:00:00Z")
    result = api.practice_api.get_sessions(make_ctx())
    assert result["total"] == 3
    assert [s["day"] for s in result["results"]] == [
        "2026-12-10",
        "2026-12-09",
        "2026-12-08",
    ]
    first = result["results"][0]
    assert first["title"] == "Newest"
    assert first["poseCount"] == 2
    assert "settings" not in first
    assert [p["itemId"] for p in first["poses"]] == [1, 2]


def test_listing_shows_only_the_first_poses(make_ctx, items):
    _save(make_ctx, poses=[_pose(i) for i in range(1, 8)])
    listed = api.practice_api.get_sessions(make_ctx())["results"][0]
    assert listed["poseCount"] == 7
    assert [p["itemId"] for p in listed["poses"]] == [1, 2, 3, 4, 5]


def test_listing_by_period_and_page(make_ctx, items):
    for day in range(1, 6):
        _save(make_ctx, "2026-12-%02dT10:00:00Z" % day)
    result = api.practice_api.get_sessions(
        make_ctx({"from": "2026-12-02", "to": "2026-12-04", "limit": 2})
    )
    assert result["total"] == 3
    assert [s["day"] for s in result["results"]] == [
        "2026-12-04",
        "2026-12-03",
    ]
    page = api.practice_api.get_sessions(
        make_ctx({"from": "2026-12-02", "to": "2026-12-04", "offset": 2})
    )
    assert [s["day"] for s in page["results"]] == ["2026-12-02"]


def test_sessions_are_per_user(make_ctx, items):
    mine = _save(make_ctx)
    _save(make_ctx, who="other")
    assert api.practice_api.get_sessions(make_ctx())["total"] == 1
    with pytest.raises(practice.PracticeSessionNotFoundError):
        api.practice_api.get_session(
            make_ctx(who="other"), {"session_id": mine["id"] + 100}
        )
    other_id = api.practice_api.get_sessions(make_ctx(who="other"))["results"][
        0
    ]["id"]
    with pytest.raises(practice.PracticeSessionNotFoundError):
        api.practice_api.get_session(make_ctx(), {"session_id": other_id})
    with pytest.raises(practice.PracticeSessionNotFoundError):
        api.practice_api.delete_session(make_ctx(), {"session_id": other_id})
    stats = api.practice_api.get_stats(
        make_ctx({"from": "2026-01-01", "to": "2026-12-31"})
    )
    assert stats["sessions"] == 1


def test_deleting_a_session(make_ctx, items):
    saved = _save(make_ctx)
    api.practice_api.delete_session(make_ctx(), {"session_id": saved["id"]})
    assert api.practice_api.get_sessions(make_ctx())["total"] == 0
    assert db.session.query(model.PracticePose).count() == 0
    with pytest.raises(practice.PracticeSessionNotFoundError):
        api.practice_api.get_session(make_ctx(), {"session_id": saved["id"]})


def test_stats_per_day_and_totals(make_ctx, items):
    _save(make_ctx, "2026-12-09T08:00:00Z", poses=[_pose(1, 600)])
    _save(make_ctx, "2026-12-09T20:00:00Z", poses=[_pose(1, 60), _pose(2, 60)])
    _save(make_ctx, "2026-12-11T08:00:00Z", poses=[_pose(3, 300)])
    _save(make_ctx, "2025-06-01T08:00:00Z", poses=[_pose(3, 999)])
    stats = api.practice_api.get_stats(
        make_ctx(
            {"from": "2026-01-01", "to": "2026-12-31", "today": "2026-12-11"}
        )
    )
    assert stats["days"] == [
        {"day": "2026-12-09", "sessions": 2, "poses": 3, "seconds": 720},
        {"day": "2026-12-11", "sessions": 1, "poses": 1, "seconds": 300},
    ]
    assert (stats["sessions"], stats["poses"], stats["seconds"]) == (
        3,
        4,
        1020,
    )


def test_stats_of_an_empty_period(make_ctx):
    stats = api.practice_api.get_stats(
        make_ctx({"from": "2026-01-01", "to": "2026-12-31"})
    )
    assert stats["days"] == []
    assert (stats["sessions"], stats["poses"], stats["seconds"]) == (0, 0, 0)
    assert (stats["currentStreak"], stats["longestStreak"]) == (0, 0)


def test_streaks_cover_all_history(make_ctx, items):
    for day in ["2026-11-20", "2026-11-21", "2026-11-22", "2026-11-23"]:
        _save(make_ctx, day + "T10:00:00Z")
    for day in ["2026-12-09", "2026-12-10"]:
        _save(make_ctx, day + "T10:00:00Z")
    # the period doesn't limit the streaks
    stats = api.practice_api.get_stats(
        make_ctx(
            {"from": "2026-12-01", "to": "2026-12-31", "today": "2026-12-10"}
        )
    )
    assert stats["sessions"] == 2
    assert (stats["currentStreak"], stats["longestStreak"]) == (2, 4)


def _d(*days):
    return [date(2026, 12, day) for day in days]


@pytest.mark.parametrize(
    "days,today,expected",
    [
        ([], 10, (0, 0)),
        (_d(8, 9, 10), 10, (3, 3)),
        # today isn't over yet, so it doesn't break the run
        (_d(8, 9), 10, (2, 2)),
        # a missed day does
        (_d(7, 8), 10, (0, 2)),
        (_d(1, 2, 3, 4, 8, 9), 9, (2, 4)),
        # several sessions a day count once, order doesn't matter
        (_d(10, 9, 9, 10, 8), 10, (3, 3)),
    ],
)
def test_streak_maths(days, today, expected):
    assert practice.streaks(days, date(2026, 12, today)) == expected


@pytest.mark.parametrize(
    "change",
    [
        {"poses": []},
        {"poses": "nope"},
        {"poses": [_pose(1)] * 1001},
        {"poses": [{"seconds": 5}]},
        {"poses": [_pose(1, -1)]},
        {"poses": [_pose(1, 86401)]},
        {"poses": [_pose(1, 1.5)]},
        {"poses": [{"itemId": 1, "seconds": 5, "flipped": "yes"}]},
        {"startedAt": "yesterday"},
        {"startedAt": "1999-01-01T00:00:00Z"},
        {"utcOffset": 15 * 60},
        {"type": "video"},
        {"title": "  "},
        {"title": "x" * 129},
        {"settings": "nope"},
        {"peeks": -1},
        {"peeks": "many"},
    ],
)
def test_bad_sessions(make_ctx, items, change):
    params = {
        "startedAt": "2026-12-09T08:30:00Z",
        "utcOffset": 0,
        "type": "classic",
        "title": "Classic",
        "settings": {},
        "poses": [_pose(1)],
    }
    params.update(change)
    with pytest.raises(errors.ValidationError):
        api.practice_api.create_session(make_ctx(params))


def test_bad_dates(make_ctx):
    with pytest.raises(practice.InvalidPracticeDateError):
        api.practice_api.get_sessions(make_ctx({"from": "09/12/2026"}))
    with pytest.raises(practice.InvalidPracticeDateError):
        api.practice_api.get_stats(make_ctx({"from": "2026-01-01", "to": "x"}))


def test_privilege(make_ctx):
    anon = dict(who="anon", rank=model.User.RANK_RESTRICTED)
    with pytest.raises(errors.AuthError):
        api.practice_api.get_sessions(make_ctx(**anon))
    with pytest.raises(errors.AuthError):
        api.practice_api.create_session(make_ctx({}, **anon))
    with pytest.raises(errors.AuthError):
        api.practice_api.get_stats(make_ctx({}, **anon))


def test_sessions_go_with_their_user(make_ctx, items):
    _save(make_ctx)
    db.session.delete(make_ctx().user)
    db.session.flush()
    assert db.session.query(model.PracticeSession).count() == 0
    assert db.session.query(model.PracticePose).count() == 0
