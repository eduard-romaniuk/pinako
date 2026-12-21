from datetime import datetime, timedelta

import pytest

from pinako import api, db, errors, model
from pinako.func import autotag, items, jobs, maintenance


@pytest.fixture(autouse=True)
def inject_config(tmpdir, config_injector):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "privileges": {
                "maintenance:manage": model.User.RANK_ADMINISTRATOR,
                "jobs:list": model.User.RANK_REGULAR,
                "jobs:manage": model.User.RANK_POWER,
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


def _items(item_factory, count):
    ret = [item_factory() for _ in range(count)]
    db.session.add_all(ret)
    db.session.flush()
    return ret


def test_needs_privilege(context_factory, user_factory):
    user = user_factory(rank=model.User.RANK_POWER)
    for call in (
        api.maintenance_api.get_maintenance,
        api.maintenance_api.recount_disk_usage,
        api.maintenance_api.rebuild_thumbnails,
        api.maintenance_api.cancel_thumbnail_rebuild,
    ):
        with pytest.raises(errors.AuthError):
            call(context_factory(user=user))


def test_area_for():
    assert maintenance.area_for("items/1_abc.png") == "originals"
    assert maintenance.area_for("items/custom-thumbnails/1.dat") == (
        "thumbnails"
    )
    assert maintenance.area_for("generated-thumbnails/1.webp") == (
        "thumbnails"
    )
    assert maintenance.area_for("generated-thumbnails/large/1.webp") == (
        "thumbnails"
    )
    assert maintenance.area_for("previews/1.png") == "previews"
    assert maintenance.area_for("practice-drawings/a.webp") == "practice"
    assert maintenance.area_for("avatars/me.png") == "other"
    assert maintenance.area_for("loose.txt") == "other"


def test_count_disk_usage(tmpdir):
    data = tmpdir.mkdir("count")
    data.mkdir("items").join("1.png").write("x" * 10)
    data.join("items").mkdir("custom-thumbnails").join("1.dat").write("xx")
    data.mkdir("generated-thumbnails").mkdir("large").join("1.webp").write(
        "xxx"
    )
    data.mkdir("previews").join("1.png").write("x" * 4)
    data.mkdir("practice-drawings").join("a.webp").write("x" * 5)
    data.join("loose.txt").write("x" * 6)
    result = maintenance.count_disk_usage(str(data))
    assert result["areas"] == {
        "originals": 10,
        "thumbnails": 5,
        "previews": 4,
        "practice": 5,
        "other": 6,
    }
    assert result["total"] == 30
    assert result["free"] > 0
    with pytest.raises(OSError):
        maintenance.count_disk_usage(str(tmpdir.join("nope")))


def test_recount_job(tmpdir, config_injector, context_factory, admin):
    tmpdir.join("data").join("loose.txt").write("abc")
    result = api.maintenance_api.recount_disk_usage(
        context_factory(user=admin)
    )
    assert result["disk"]["counting"]
    assert result["disk"]["total"] is None
    # asking twice keeps one job
    api.maintenance_api.recount_disk_usage(context_factory(user=admin))
    pending = (
        db.session.query(model.Job)
        .filter(model.Job.kind == model.Job.KIND_DISK_USAGE)
        .all()
    )
    assert len(pending) == 1
    job = jobs.claim([model.Job.KIND_DISK_USAGE])
    maintenance.run_disk_usage(job)
    db.session.flush()
    disk = maintenance.get_disk()
    assert disk["total"] == 3
    assert disk["areas"]["other"] == 3
    assert disk["countedAt"]
    assert not disk["counting"]
    assert disk["error"] is None
    assert maintenance.get_stored_total() == 3

    # an unreadable data folder keeps the last good numbers
    config_injector(
        {
            "data_dir": str(tmpdir.join("gone")),
            "privileges": {"maintenance:manage": "administrator"},
        }
    )
    maintenance.queue_recount()
    job = jobs.claim([model.Job.KIND_DISK_USAGE])
    maintenance.run_disk_usage(job)
    db.session.flush()
    disk = maintenance.get_disk()
    assert disk["total"] == 3
    assert "missing" in disk["error"]
    assert job.status == model.Job.STATUS_FAILED


def test_daily_recount(fake_datetime):
    assert maintenance.queue_recount_if_due()
    # one waiting already
    assert not maintenance.queue_recount_if_due()
    db.session.query(model.Job).delete()
    autotag.set_state(
        "disk_usage", {"total": 1, "countedAt": "2020-01-01T10:00:00"}
    )
    assert not maintenance.queue_recount_if_due(datetime(2020, 1, 1, 20))
    assert maintenance.queue_recount_if_due(datetime(2020, 1, 2, 11))


def test_trash(item_factory):
    kept, trashed, trashed2 = _items(item_factory, 3)
    trashed.trashed_time = trashed2.trashed_time = datetime(2020, 1, 1)
    kept.file_size = 100
    trashed.file_size = 10
    trashed2.file_size = 20
    db.session.flush()
    assert maintenance.get_disk()["trash"] == {"items": 2, "size": 30}


def test_rebuild_progress_and_cancel(context_factory, admin, item_factory):
    found = _items(item_factory, 3)
    found[0].trashed_time = datetime(2020, 1, 1)  # Trash is included
    db.session.flush()
    result = api.maintenance_api.rebuild_thumbnails(
        context_factory(user=admin)
    )
    run = result["thumbnails"]
    assert run["total"] == 3
    assert run["waiting"] == 3
    assert run["running"]
    assert run["user"] == admin.name
    rebuild_jobs = (
        db.session.query(model.Job)
        .filter(model.Job.kind == model.Job.KIND_THUMBNAIL)
        .order_by(model.Job.job_id)
        .all()
    )
    assert {job.item_id for job in rebuild_jobs} == {
        item.item_id for item in found
    }
    assert {job.priority for job in rebuild_jobs} == {-10}

    # one at a time
    with pytest.raises(errors.ValidationError):
        api.maintenance_api.rebuild_thumbnails(context_factory(user=admin))

    jobs.finish(rebuild_jobs[0])
    jobs.fail(rebuild_jobs[1], "broken", retry=False)
    # a thumbnail job from elsewhere doesn't count
    jobs.enqueue(model.Job.KIND_THUMBNAIL, None)
    db.session.flush()
    run = maintenance.get_rebuild()
    assert (run["done"], run["failed"], run["waiting"]) == (1, 1, 1)

    result = api.maintenance_api.cancel_thumbnail_rebuild(
        context_factory(user=admin)
    )
    run = result["thumbnails"]
    assert (run["done"], run["failed"], run["cancelled"]) == (1, 1, 1)
    assert not run["running"]

    # a new run can start once the old one stopped
    result = api.maintenance_api.rebuild_thumbnails(
        context_factory(user=admin)
    )
    assert result["thumbnails"]["waiting"] == 3


def test_rebuild_missing_only(tmpdir, context_factory, admin, item_factory):
    whole, empty, missing = _items(item_factory, 3)
    data = tmpdir.join("data")
    for item, content in ((whole, "x"), (empty, "")):
        for path in (
            items.get_item_thumbnail_path(item),
            items.get_item_large_thumbnail_path(item),
        ):
            data.join(path).write(content, ensure=True)
    result = api.maintenance_api.rebuild_thumbnails(
        context_factory(params={"missingOnly": True}, user=admin)
    )
    assert result["thumbnails"]["total"] == 2
    assert result["thumbnails"]["missingOnly"]
    queued = {
        job.item_id
        for job in db.session.query(model.Job).filter(
            model.Job.kind == model.Job.KIND_THUMBNAIL
        )
    }
    assert queued == {empty.item_id, missing.item_id}


def test_rebuild_without_items(context_factory, admin):
    with pytest.raises(errors.ValidationError):
        api.maintenance_api.rebuild_thumbnails(context_factory(user=admin))


def test_failed_jobs_of_every_kind(
    context_factory, admin, user_factory, item_factory
):
    (item,) = _items(item_factory, 1)
    for kind in (model.Job.KIND_IMPORT, model.Job.KIND_THUMBNAIL):
        jobs.fail(jobs.enqueue(kind, item), "broken", retry=False)
    db.session.flush()
    regular = user_factory(rank=model.User.RANK_REGULAR)
    # without a kind filter (or with a maintenance kind) it's admins only
    for params in ({"status": "failed"}, {"kind": "thumbnail"}):
        with pytest.raises(errors.AuthError):
            api.autotag_api.get_jobs(
                context_factory(params=params, user=regular)
            )
    result = api.autotag_api.get_jobs(
        context_factory(
            params={"status": "failed", "kind": "import"}, user=regular
        )
    )
    assert result["total"] == 1
    result = api.autotag_api.get_jobs(
        context_factory(params={"status": "failed"}, user=admin)
    )
    assert result["total"] == 2

    power = user_factory(rank=model.User.RANK_POWER)
    with pytest.raises(errors.AuthError):
        api.autotag_api.clear_failed_jobs(context_factory(user=power))
    result = api.autotag_api.clear_failed_jobs(
        context_factory(params={"kind": "import"}, user=power)
    )
    assert result == {"cleared": 1}
    result = api.autotag_api.clear_failed_jobs(context_factory(user=admin))
    assert result == {"cleared": 1}
    assert db.session.query(model.Job).count() == 0


def test_notices(context_factory, admin):
    status = api.maintenance_api.get_maintenance(context_factory(user=admin))
    assert [n["kind"] for n in status["notices"]] == ["worker"]
    assert not status["worker"]["online"]

    autotag.set_state(
        "worker",
        {
            "tagger": {
                "state": "error",
                "error": "no model",
                "since": "2020-01-01T10:00:00",
            }
        },
    )
    autotag.set_state(
        "import_folder",
        {"path": "/import", "error": "missing", "errorSince": "2020-01-02"},
    )
    db.session.flush()
    status = api.maintenance_api.get_maintenance(context_factory(user=admin))
    assert status["worker"]["online"]
    assert [(n["kind"], n["since"]) for n in status["notices"]] == [
        ("tagger", "2020-01-01T10:00:00"),
        ("import_folder", "2020-01-02"),
    ]
    assert "/import" in status["notices"][1]["message"]

    autotag.set_state("worker", {"tagger": {"state": "ready"}})
    autotag.set_state(
        "import_folder", {"path": "/import", "error": "disabled"}
    )
    db.session.flush()
    status = api.maintenance_api.get_maintenance(context_factory(user=admin))
    assert status["notices"] == []


def test_worker_strip(context_factory, admin, item_factory):
    (item,) = _items(item_factory, 1)
    jobs.enqueue(model.Job.KIND_AUTOTAG, item)
    jobs.enqueue(model.Job.KIND_IMPORT, None)
    db.session.flush()
    worker = maintenance.get_worker(datetime.utcnow() + timedelta(hours=1))
    assert worker["items"] == 1
    assert worker["waiting"] == 2
