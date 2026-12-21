
import pytest

from pinako import api, db, errors, model
from pinako.func import import_folder, jobs
from pinako.worker import __main__ as worker


@pytest.fixture(autouse=True)
def inject_config(config_injector, tmpdir):
    config_injector(
        {
            "privileges": {
                "jobs:list": model.User.RANK_REGULAR,
                "jobs:manage": model.User.RANK_POWER,
            },
            "saucenao": {"enabled": False},
            "import_folder": {"path": str(tmpdir), "settle_seconds": 0},
            "secret": "test",
        }
    )


@pytest.fixture
def user(user_factory):
    user = user_factory(rank=model.User.RANK_REGULAR)
    db.session.add(user)
    return user


@pytest.fixture
def power(user_factory):
    user = user_factory(rank=model.User.RANK_POWER)
    db.session.add(user)
    return user


def test_status_before_the_worker_looked(context_factory, user, tmpdir):
    result = api.import_folder_api.get_import_folder(
        context_factory(user=user)
    )
    assert result["enabled"] is True
    assert result["path"] == str(tmpdir)
    assert result["lastScan"] is None
    assert result["workerOnline"] is False
    assert result["counts"]["failed"] == 0
    assert result["settings"]["similar"] == "import"
    assert result["settings"]["user"] is None


def test_watcher_reports_and_queues(context_factory, user, tmpdir):
    tmpdir.join("a.png").write("x")
    watcher = worker.FolderWatcher()
    watcher.tick()
    result = api.import_folder_api.get_import_folder(
        context_factory(user=user)
    )
    assert result["lastScan"]
    assert result["settling"] == ["a.png"]
    assert result["counts"]["queued"] == 0
    # asked to look again: the file didn't change, so it's queued
    api.import_folder_api.scan_import_folder(
        context_factory(user=_power(user))
    )
    watcher.tick()
    result = api.import_folder_api.get_import_folder(
        context_factory(user=user)
    )
    assert result["settling"] == []
    assert result["counts"]["queued"] == 1


def _power(user):
    user.rank = model.User.RANK_POWER
    return user


def test_watcher_reports_missing_folder(context_factory, user, tmpdir):
    import_folder.config.config["import_folder"]["path"] = str(
        tmpdir.join("nope")
    )
    worker.FolderWatcher().tick()
    result = api.import_folder_api.get_import_folder(
        context_factory(user=user)
    )
    assert result["error"] == "missing"


def test_scan_needs_manage(context_factory, user):
    with pytest.raises(errors.AuthError):
        api.import_folder_api.scan_import_folder(context_factory(user=user))


def test_jobs_filtered_by_kind(context_factory, user, power, item_factory):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    tag_job = jobs.enqueue(model.Job.KIND_AUTOTAG, item)
    import_job = import_folder.enqueue(["a.png"])[0]
    db.session.flush()
    jobs.fail(tag_job, "x", retry=False)
    jobs.fail(import_job, "y", retry=False)
    db.session.flush()
    result = api.autotag_api.get_jobs(
        context_factory(
            params={"status": "failed", "kind": "import"}, user=user
        )
    )
    assert [j["id"] for j in result["results"]] == [import_job.job_id]
    assert result["results"][0]["payload"] == {
        "source": "folder",
        "path": "a.png",
    }
    with pytest.raises(errors.ValidationError):
        api.autotag_api.get_jobs(
            context_factory(params={"kind": "nope"}, user=user)
        )
    retried = api.autotag_api.retry_failed_jobs(
        context_factory(params={"kind": "autotag,saucenao"}, user=power)
    )
    assert retried == {"retried": 1}
    assert import_job.status == model.Job.STATUS_FAILED
