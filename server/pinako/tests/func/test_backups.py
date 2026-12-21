import os
from datetime import datetime, timedelta, timezone

import pytest

from pinako import db, model
from pinako.func import backups, jobs

UTC = timezone.utc


@pytest.fixture
def folders(tmpdir, config_injector):
    data = tmpdir.mkdir("data")
    backup = tmpdir.mkdir("backup")
    config_injector(
        {
            "data_dir": str(data),
            "database": "postgresql://u:p@sql:5432/pinako",
            "backup": {
                "dir": str(backup),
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
            "gallery_dl": {"dir": str(tmpdir.mkdir("gdl"))},
            "privileges": {},
        }
    )
    return data, backup


@pytest.fixture
def fake_dump(monkeypatch):
    calls = []

    def dump(path):
        calls.append(path)
        with open(path, "w") as handle:
            handle.write("dump")

    monkeypatch.setattr(backups, "run_pg_dump", dump)
    return calls


def _job(manual=True):
    job = jobs.enqueue(model.Job.KIND_BACKUP, None, payload={"manual": manual})
    db.session.flush()
    jobs.claim([model.Job.KIND_BACKUP])
    return job


def _run(job):
    backups.run(job, commit=db.session.flush)


def test_slots_daily():
    schedule = {
        "every": "day",
        "weekday": 0,
        "time": "03:00",
        "time_zone": "UTC",
    }
    last, nxt = backups.slots_around(schedule, datetime(2026, 12, 21, 2, 0))
    assert last == datetime(2026, 12, 20, 3, 0)
    assert nxt == datetime(2026, 12, 21, 3, 0)
    last, nxt = backups.slots_around(schedule, datetime(2026, 12, 21, 3, 0))
    assert last == datetime(2026, 12, 21, 3, 0)


def test_slots_weekly_in_time_zone():
    # Monday 03:00 in Warsaw (UTC+1 in winter) is Monday 02:00 UTC
    schedule = {
        "every": "week",
        "weekday": 0,
        "time": "03:00",
        "time_zone": "Europe/Warsaw",
    }
    last, nxt = backups.slots_around(schedule, datetime(2026, 12, 24, 12, 0))
    assert last == datetime(2026, 12, 21, 2, 0)
    assert nxt == datetime(2026, 12, 28, 2, 0)


def test_unknown_zone_is_utc():
    assert backups.get_zone("Nowhere/Else") == UTC


def test_pick_slots():
    start = datetime(2026, 12, 21, 3, 0)
    times = [start - timedelta(days=i) for i in range(120)]
    # two copies on the newest day: only the newer one counts
    times.append(start - timedelta(hours=1))
    kept = backups.pick_slots(
        times, {"daily": 3, "weekly": 2, "monthly": 2}, UTC
    )
    assert kept[start] == ["daily", "weekly", "monthly"]
    assert start - timedelta(hours=1) not in kept
    assert "daily" in kept[start - timedelta(days=2)]
    assert start - timedelta(days=3) not in kept
    # the newest copy of last week: Sunday 20 Dec
    assert kept[datetime(2026, 12, 20, 3, 0)] == ["daily", "weekly"]
    # the newest copy of November
    assert kept[datetime(2026, 11, 30, 3, 0)] == ["monthly"]
    assert len(kept) == 4


def test_pick_slots_keeps_newest():
    when = datetime(2026, 12, 21)
    assert backups.pick_slots([when], {"daily": 0}, UTC) == {when: []}


def test_dump_names():
    when = datetime(2026, 12, 21, 3, 0, 5)
    assert backups.dump_name(when) == "pinako-20261221-030005.dump"
    assert backups.parse_dump_name(backups.dump_name(when)) == when
    assert backups.parse_dump_name("notes.txt") is None


def test_is_due():
    cfg = {
        "enabled": True,
        "schedule": {
            "every": "day",
            "weekday": 0,
            "time": "03:00",
            "time_zone": "UTC",
        },
    }
    now = datetime(2026, 12, 21, 10, 0)
    on = {"enabledSince": "2026-12-01T00:00:00"}
    assert backups.is_due(cfg, on, now)
    assert not backups.is_due(dict(cfg, enabled=False), on, now)
    # turned on after today's 03:00: waits for tomorrow's
    assert not backups.is_due(
        cfg, {"enabledSince": "2026-12-21T09:00:00"}, now
    )
    assert not backups.is_due(cfg, {}, now)
    done = dict(on, lastSuccess="2026-12-21T03:00:10")
    assert not backups.is_due(cfg, done, now)
    old = dict(on, lastSuccess="2026-12-20T03:00:10")
    assert backups.is_due(cfg, old, now)
    failing = dict(
        old,
        failingSince="2026-12-21T03:00:00",
        lastAttempt="2026-12-21T09:45:00",
        lastRun={"outcome": "failed"},
    )
    assert not backups.is_due(cfg, failing, now)
    failing["lastAttempt"] = "2026-12-21T09:29:00"
    assert backups.is_due(cfg, failing, now)
    cancelled = dict(
        old,
        lastAttempt="2026-12-21T04:00:00",
        lastRun={"outcome": "cancelled"},
    )
    assert not backups.is_due(cfg, cancelled, now)


def test_backup(folders, fake_dump):
    data, backup = folders
    data.mkdir("items").join("1.png").write("one")
    data.mkdir("temporary-uploads").join("x.dat").write("skip")
    job = _job()
    _run(job)
    assert job.status == model.Job.STATUS_DONE
    assert job.result["filesCopied"] == 1
    assert backup.join("files", "items", "1.png").read() == "one"
    assert not backup.join("files", "temporary-uploads").exists()
    assert backup.join(backups.MARKER).exists()
    copies = backups.list_copies(str(backup))
    assert len(copies) == 1
    listed = backup.join("database", copies[0]["name"] + ".files.txt").read()
    assert listed == "items/1.png\n"
    state = backups.get_state()
    assert state["lastRun"]["outcome"] == "ok"
    assert state["lastSuccess"]
    assert state["failingSince"] is None
    assert state["copies"][0]["name"] == copies[0]["name"]


def test_second_backup_copies_only_changes(folders, fake_dump):
    data, backup = folders
    items = data.mkdir("items")
    items.join("1.png").write("one")
    _run(_job())
    items.join("2.png").write("two")
    job = _job()
    _run(job)
    assert job.result["filesCopied"] == 1


def test_files_off(folders, fake_dump, config_injector):
    data, backup = folders
    data.mkdir("items").join("1.png").write("one")
    from pinako import config

    config.config["backup"]["copy_files"] = False
    _run(_job())
    assert not backup.join("files").exists()


def test_unplugged_disk(folders, fake_dump):
    data, backup = folders
    _run(_job())
    os.remove(str(backup.join(backups.MARKER)))
    job = _job(manual=False)
    _run(job)
    assert job.status == model.Job.STATUS_FAILED
    assert "plugged in" in job.error
    state = backups.get_state()
    assert state["failingSince"]
    assert backups.get_notice()["kind"] == "backup"
    # Back up now starts over there
    job = _job(manual=True)
    _run(job)
    assert job.status == model.Job.STATUS_DONE
    assert backups.get_notice() is None


def test_missing_folder(folders, fake_dump):
    data, backup = folders
    backup.remove()
    job = _job()
    _run(job)
    assert job.status == model.Job.STATUS_FAILED
    assert "can't be reached" in job.error


def test_only_one_failed_job_stays(folders, fake_dump):
    data, backup = folders
    backup.remove()
    _run(_job())
    _run(_job())
    failed = (
        db.session.query(model.Job)
        .filter(model.Job.status == model.Job.STATUS_FAILED)
        .count()
    )
    assert failed == 1


def test_failed_dump_leaves_nothing(folders, monkeypatch):
    data, backup = folders

    def dump(path):
        with open(path, "w") as handle:
            handle.write("half")
        raise backups.BackupError("The database export failed: boom")

    monkeypatch.setattr(backups, "run_pg_dump", dump)
    job = _job()
    _run(job)
    assert job.status == model.Job.STATUS_FAILED
    assert backup.join("database").listdir() == []


def test_cancel(folders, fake_dump, monkeypatch):
    data, backup = folders
    data.mkdir("items").join("1.png").write("one")
    job = _job()
    job.payload = {"manual": True, "cancel": True}
    db.session.flush()
    _run(job)
    assert job.status == model.Job.STATUS_CANCELLED
    assert backup.join("database").listdir() == []
    assert backups.get_state()["lastRun"]["outcome"] == "cancelled"


def test_prune(tmpdir):
    backup = tmpdir.mkdir("b")
    database = backup.mkdir("database")
    files = backup.mkdir("files")
    files.join("old.png").write("o")
    files.join("new.png").write("n")
    times = [datetime(2026, 12, 21, 3), datetime(2026, 12, 20, 3)]
    database.join(backups.dump_name(times[0])).write("d")
    database.join(backups.dump_name(times[0]) + ".files.txt").write(
        "new.png\n"
    )
    database.join(backups.dump_name(times[1])).write("d")
    database.join(backups.dump_name(times[1]) + ".files.txt").write(
        "old.png\nnew.png\n"
    )
    copies, deleted = backups.prune(
        str(backup), {"daily": 1, "weekly": 0, "monthly": 0}, UTC, True
    )
    assert (copies, deleted) == (1, 1)
    assert files.join("new.png").exists()
    assert not files.join("old.png").exists()


def test_prune_keeps_files_without_lists(tmpdir):
    backup = tmpdir.mkdir("b")
    database = backup.mkdir("database")
    files = backup.mkdir("files")
    files.join("old.png").write("o")
    database.join(backups.dump_name(datetime(2026, 12, 21, 3))).write("d")
    assert backups.prune(
        str(backup), {"daily": 1, "weekly": 0, "monthly": 0}, UTC, True
    ) == (0, 0)
    assert files.join("old.png").exists()


def test_queue_if_due(folders):
    now = datetime(2026, 12, 21, 10, 0)
    # a fresh install waits for the next scheduled time
    assert not backups.queue_if_due(now)
    assert backups.get_state()["enabledSince"] == now.isoformat()
    assert not backups.queue_if_due(now + timedelta(hours=12))
    assert backups.queue_if_due(now + timedelta(hours=18))
    # one at a time
    assert not backups.queue_if_due(now + timedelta(hours=19))


def test_turning_off_resets_the_wait(folders):
    from pinako import config

    now = datetime(2026, 12, 21, 10, 0)
    backups.queue_if_due(now)
    config.config["backup"]["enabled"] = False
    assert not backups.queue_if_due(now + timedelta(days=2))
    assert backups.get_state()["enabledSince"] is None
    config.config["backup"]["enabled"] = True
    later = now + timedelta(days=3)
    assert not backups.queue_if_due(later)
    assert not backups.queue_if_due(later + timedelta(hours=1))


def test_queue_now_and_cancel(folders, user_factory):
    job = backups.queue_now(None)
    with pytest.raises(backups.BackupRunningError):
        backups.queue_now(None)
    backups.cancel()
    assert job.status == model.Job.STATUS_CANCELLED
    job = backups.queue_now(None)
    jobs.claim([model.Job.KIND_BACKUP])
    backups.cancel()
    assert job.payload["cancel"] is True


def test_config_copied(folders, fake_dump, tmpdir, monkeypatch):
    data, backup = folders
    from pinako import config

    gdl = config.config["gallery_dl"]["dir"]
    with open(os.path.join(gdl, "config.json"), "w") as handle:
        handle.write("{}")
    work = tmpdir.mkdir("work")
    work.join("config.yaml").write("secret: s\n")
    monkeypatch.chdir(str(work))
    _run(_job())
    assert backup.join("config", "config.yaml").read() == "secret: s\n"
    assert backup.join("config", "gallery-dl-config.json").read() == "{}"
