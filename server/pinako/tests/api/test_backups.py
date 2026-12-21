import subprocess

import pytest

from pinako import api, db, errors, model
from pinako.func import backups, server_settings


@pytest.fixture(autouse=True)
def inject_config(tmpdir, config_injector):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "database": "postgresql://pinako:pw@sql:5432/pinako",
            "backup": {
                "dir": str(tmpdir.mkdir("backup")),
                "enabled": True,
                "schedule": {
                    "every": "day",
                    "weekday": 0,
                    "time": "03:00",
                    "time_zone": "UTC",
                },
                "keep": {"daily": 7, "weekly": 4, "monthly": 6},
                "copy_files": True,
            },
            "privileges": {
                "backups:manage": model.User.RANK_ADMINISTRATOR,
                "maintenance:manage": model.User.RANK_ADMINISTRATOR,
            },
            "secret": "test",
        }
    )


@pytest.fixture
def admin(user_factory):
    user = user_factory(rank=model.User.RANK_ADMINISTRATOR)
    db.session.add(user)
    db.session.flush()
    return user


def test_needs_privilege(context_factory, user_factory):
    user = user_factory(rank=model.User.RANK_POWER)
    for call in (
        api.backup_api.get_backups,
        api.backup_api.back_up_now,
        api.backup_api.cancel_backup,
    ):
        with pytest.raises(errors.AuthError):
            call(context_factory(user=user))


def test_status_before_any_backup(context_factory, admin):
    result = api.backup_api.get_backups(context_factory(user=admin))
    assert result["enabled"] is True
    assert result["running"] is None
    assert result["lastRun"] is None
    assert result["copies"] == []
    assert result["next"]  # due now: never backed up


def test_back_up_now_and_cancel(context_factory, admin):
    result = api.backup_api.back_up_now(context_factory(user=admin))
    assert result["running"]["queued"] is True
    assert result["running"]["manual"] is True
    with pytest.raises(errors.ValidationError):
        api.backup_api.back_up_now(context_factory(user=admin))
    result = api.backup_api.cancel_backup(context_factory(user=admin))
    assert result["running"] is None
    with pytest.raises(errors.ValidationError):
        api.backup_api.cancel_backup(context_factory(user=admin))


def test_copies_with_slots(context_factory, admin):
    backups._save_state(
        {
            "copies": [
                {
                    "name": "pinako-20261221-030000.dump",
                    "time": "2026-12-21T03:00:00",
                    "size": 5,
                },
                {
                    "name": "pinako-20261220-030000.dump",
                    "time": "2026-12-20T03:00:00",
                    "size": 4,
                },
            ],
            "lastSuccess": "2026-12-21T03:00:00",
        }
    )
    result = api.backup_api.get_backups(context_factory(user=admin))
    assert result["copies"][0]["slots"] == ["daily", "weekly", "monthly"]
    assert result["copies"][1]["slots"] == ["daily", "weekly"]


def test_failing_notice_in_maintenance(context_factory, admin):
    backups._save_state(
        {
            "failingSince": "2026-12-21T03:00:00",
            "lastAttempt": "2026-12-21T03:00:00",
            "lastRun": {"outcome": "failed", "error": "No disk."},
        }
    )
    result = api.backup_api.get_backups(context_factory(user=admin))
    assert result["failingSince"]
    notice = backups.get_notice()
    assert notice["message"] == "Backups are failing: No disk."


def test_settings_validation():
    registry = server_settings.get_registry()
    schedule = registry["backup.schedule"].validate
    assert schedule(
        {
            "every": "week",
            "weekday": 6,
            "time": "3:05",
            "time_zone": "Europe/Warsaw",
        }
    ) == {
        "every": "week",
        "weekday": 6,
        "time": "03:05",
        "time_zone": "Europe/Warsaw",
    }
    for bad in (
        {"every": "hour", "weekday": 0, "time": "03:00"},
        {"every": "day", "weekday": 7, "time": "03:00"},
        {"every": "day", "weekday": 0, "time": "24:00"},
        {
            "every": "day",
            "weekday": 0,
            "time": "03:00",
            "time_zone": "Mars/Base",
        },
        "daily",
    ):
        with pytest.raises(errors.InvalidParameterError):
            schedule(bad)
    keep = registry["backup.keep"].validate
    assert keep({"daily": 1, "weekly": 0, "monthly": 0}) == {
        "daily": 1,
        "weekly": 0,
        "monthly": 0,
    }
    with pytest.raises(errors.InvalidParameterError):
        keep({"daily": 0, "weekly": 0, "monthly": 0})
    with pytest.raises(errors.InvalidParameterError):
        keep({"daily": 7, "weekly": 4})
    assert registry["backup.enabled"].validate(False) is False
    assert registry["backup.copy_files"].validate(True) is True


def test_pg_dump_command(monkeypatch, tmpdir):
    seen = {}

    def fake_run(command, env, **_kwargs):
        seen["command"] = command
        seen["password"] = env.get("PGPASSWORD")
        return subprocess.CompletedProcess(command, 0, b"", b"")

    monkeypatch.setattr(subprocess, "run", fake_run)
    backups.run_pg_dump(str(tmpdir.join("x.dump")))
    assert seen["command"][:3] == ["pg_dump", "--format=custom", "--file"]
    assert seen["command"][-6:] == [
        "--port",
        "5432",
        "--username",
        "pinako",
        "--dbname",
        "pinako",
    ]
    assert seen["password"] == "pw"


def test_pg_dump_error(monkeypatch, tmpdir):
    monkeypatch.setattr(
        subprocess,
        "run",
        lambda command, **_k: subprocess.CompletedProcess(
            command, 1, b"", b"pg_dump: error: server version mismatch\n"
        ),
    )
    with pytest.raises(backups.BackupError, match="server version mismatch"):
        backups.run_pg_dump(str(tmpdir.join("x.dump")))
