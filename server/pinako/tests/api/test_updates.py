import json
from unittest.mock import patch

import pytest

from pinako import api, db, errors, model
from pinako.func import net, updates


def _release(tag, body="- Change", **extra):
    return {
        "tag_name": tag,
        "draft": False,
        "prerelease": False,
        "published_at": "2026-12-22T10:00:00Z",
        "body": body,
        **extra,
    }


ANSWER = json.dumps(
    [
        _release(
            "v2.0.0",
            "**Before you update:** Set A &amp; B\r\n\r\n"
            "- Move &lt;b&gt; for &#64;me\r\n- Fix it\r\n",
        ),
        _release("v1.9.0"),
        _release("v1.10.0"),
        _release("v3.0.0", draft=True),
        _release("v3.0.0", prerelease=True),
        _release("nightly"),
        _release("v1.8.0", None),
    ]
).encode("utf-8")


@pytest.fixture(autouse=True)
def setup(config_injector, monkeypatch):
    monkeypatch.setenv("APP_VERSION", "v1.9.0")
    config_injector(
        {
            "updates": {"check": True},
            "privileges": {"updates:view": model.User.RANK_ADMINISTRATOR},
        }
    )


@pytest.fixture
def download():
    with patch("pinako.func.net.download", return_value=ANSWER) as mock:
        yield mock


@pytest.fixture
def ctx(context_factory, user_factory):
    user = user_factory(rank=model.User.RANK_ADMINISTRATOR)
    db.session.add(user)
    db.session.flush()
    return context_factory(user=user)


def test_needs_privilege(context_factory, user_factory, download):
    user = user_factory(rank=model.User.RANK_MODERATOR)
    for call in (
        api.update_api.get_updates,
        api.update_api.check_for_updates,
    ):
        with pytest.raises(errors.AuthError):
            call(context_factory(user=user))
    download.assert_not_called()


def test_before_the_first_check(ctx, download):
    assert api.update_api.get_updates(ctx) == {
        "enabled": True,
        "version": "1.9.0",
        "releaseTime": None,
        "latest": None,
        "missing": [],
        "checkedAt": None,
        "triedAt": None,
        "error": None,
    }
    download.assert_not_called()


def test_check(ctx, download, fake_datetime):
    with fake_datetime("2026-12-23 08:00"):
        status = api.update_api.check_for_updates(ctx)
    assert status["latest"] == "2.0.0"
    assert status["releaseTime"] == "2026-12-22T10:00:00Z"
    assert status["checkedAt"] == "2026-12-23T08:00:00"
    # numbers are compared as numbers: 1.10 is after 1.9
    assert [r["version"] for r in status["missing"]] == ["2.0.0", "1.10.0"]
    assert status["missing"][0]["changes"] == ["Move <b> for @me", "Fix it"]
    assert status["missing"][0]["upgradeNotes"] == ["Set A & B"]


def test_up_to_date(ctx, download, monkeypatch):
    monkeypatch.setenv("APP_VERSION", "2.0.0")
    status = api.update_api.check_for_updates(ctx)
    assert status["latest"] == "2.0.0"
    assert status["missing"] == []


@pytest.mark.parametrize(
    "value,version,missing",
    [
        ("", None, []),
        ("whatever", None, []),
        ("v1.10.0-3-g1a2b3c4", "1.10.0-3-g1a2b3c4", ["2.0.0"]),
    ],
)
def test_builds_from_source(
    ctx, download, monkeypatch, value, version, missing
):
    monkeypatch.setenv("APP_VERSION", value)
    status = api.update_api.check_for_updates(ctx)
    assert status["version"] == version
    assert status["latest"] == "2.0.0"
    assert [r["version"] for r in status["missing"]] == missing


@pytest.mark.parametrize("broken", [b"<html>", b"{}", b'{"message": "x"}'])
def test_unreadable_answer(ctx, download, broken):
    api.update_api.check_for_updates(ctx)
    download.return_value = broken
    status = api.update_api.check_for_updates(ctx)
    assert status["error"]
    assert status["latest"] == "2.0.0"


def test_failed_check_keeps_the_last_answer(ctx, download, fake_datetime):
    with fake_datetime("2026-12-23 08:00"):
        api.update_api.check_for_updates(ctx)
    download.side_effect = net.DownloadError("No network")
    with fake_datetime("2026-12-24 08:00"):
        status = api.update_api.check_for_updates(ctx)
    assert status["error"] == "No network"
    assert status["checkedAt"] == "2026-12-23T08:00:00"
    assert status["triedAt"] == "2026-12-24T08:00:00"
    assert len(status["missing"]) == 2


def test_turned_off(ctx, download, config_injector):
    api.update_api.check_for_updates(ctx)
    download.reset_mock()
    config_injector(
        {
            "updates": {"check": False},
            "privileges": {"updates:view": model.User.RANK_ADMINISTRATOR},
        }
    )
    with pytest.raises(updates.ChecksOffError):
        api.update_api.check_for_updates(ctx)
    assert not updates.check_if_due()
    download.assert_not_called()
    status = api.update_api.get_updates(ctx)
    assert status["version"] == "1.9.0"
    assert status["latest"] is None
    assert status["missing"] == []


def test_checks_once_a_day(download, fake_datetime):
    with fake_datetime("2026-12-23 08:00"):
        assert updates.check_if_due()
        assert not updates.check_if_due()
    download.side_effect = net.DownloadError("No network")
    with fake_datetime("2026-12-24 07:59"):
        assert not updates.check_if_due()
    with fake_datetime("2026-12-24 08:01"):
        assert updates.check_if_due()
        # a failed check waits for the next day too
        assert not updates.check_if_due()
    assert download.call_count == 2
