import os
from datetime import datetime
from unittest.mock import patch

import pytest

from pinako import db, model
from pinako.func import cache, import_folder, items, jobs


@pytest.fixture
def folder(tmpdir):
    path = tmpdir.mkdir("import")
    return str(path)


@pytest.fixture(autouse=True)
def inject_config(config_injector, tmpdir, folder):
    config_injector(
        {
            "secret": "test",
            "data_dir": str(tmpdir.mkdir("data")),
            "allow_broken_uploads": False,
            "delete_source_files": False,
            "webhooks": [],
            "thumbnails": {
                "item_size": 300,
                "item_large_size": 600,
                "avatar_width": 300,
                "avatar_height": 300,
            },
            "saucenao": {"enabled": False},
            "import_folder": {"path": folder, "settle_seconds": 0},
        }
    )


@pytest.fixture
def admin(user_factory):
    user = user_factory(rank=model.User.RANK_ADMINISTRATOR)
    db.session.add(user)
    db.session.flush()
    return user


def _put(folder, rel, content):
    path = os.path.join(folder, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as handle:
        handle.write(content)
    return path


def _run(rel):
    import_folder.enqueue([rel])
    db.session.flush()
    job = jobs.claim([model.Job.KIND_IMPORT])
    db.session.commit()
    import_folder.run_import(job)
    return db.session.get(model.Job, job.job_id)


def test_is_candidate():
    assert import_folder.is_candidate("a.png")
    assert not import_folder.is_candidate(".hidden.png")
    assert not import_folder.is_candidate("a.png.part")
    assert not import_folder.is_candidate("a.crdownload")
    assert not import_folder.is_candidate("Thumbs.db")
    assert not import_folder.is_candidate("a.png.error.txt")


def test_scanner_waits_for_stable_files(folder):
    cfg = import_folder.get_config()
    scanner = import_folder.Scanner()
    _put(folder, "a.png", b"one")
    _put(folder, "sub/b.png", b"two")
    _put(folder, "failed/c.png", b"three")
    ready, settling = scanner.scan(cfg)
    assert ready == []
    assert sorted(settling) == ["a.png", "sub/b.png"]
    ready, settling = scanner.scan(cfg)
    assert sorted(ready) == ["a.png", "sub/b.png"]
    # a file still growing waits
    _put(folder, "a.png", b"one more")
    ready, settling = scanner.scan(cfg)
    assert ready == ["sub/b.png"]
    assert settling == ["a.png"]


def test_scanner_waits_for_settle_time(folder):
    cfg = dict(import_folder.get_config(), settle_seconds=60)
    scanner = import_folder.Scanner()
    path = _put(folder, "a.png", b"one")
    mtime = os.stat(path).st_mtime
    scanner.scan(cfg, now=mtime + 1)
    assert scanner.scan(cfg, now=mtime + 1) == ([], ["a.png"])
    assert scanner.scan(cfg, now=mtime + 61) == (["a.png"], [])


def test_enqueue_skips_queued_files():
    first = import_folder.enqueue(["a.png", "b.png"])
    db.session.flush()
    again = import_folder.enqueue(["a.png", "c.png"])
    assert len(first) == 2
    assert [j.payload["path"] for j in again] == ["c.png"]
    assert all(j.priority == import_folder.PRIORITY for j in first)


def test_import_creates_inbox_item_and_deletes_source(
    folder, admin, read_asset
):
    path = _put(folder, "sub/pic.png", read_asset("png.png"))
    job = _run("sub/pic.png")
    assert job.status == model.Job.STATUS_DONE
    item = items.get_item_by_id(job.result["item"])
    assert job.item_id == item.item_id
    assert item.inbox
    assert item.user == admin
    assert item.mime_type == "image/png"
    assert item.name == "pic"
    assert not os.path.exists(path)
    assert os.path.isdir(os.path.join(folder, "sub"))


def test_import_uses_configured_user(
    config_injector, folder, admin, user_factory, read_asset
):
    other = user_factory(name="importer")
    db.session.add(other)
    db.session.flush()
    import_folder.config.config["import_folder"]["user"] = "Importer"
    _put(folder, "pic.png", read_asset("png.png"))
    job = _run("pic.png")
    assert items.get_item_by_id(job.result["item"]).user == other


def test_import_queues_autotag_when_set(folder, admin, read_asset):
    import_folder.config.config["import_folder"]["autotag"] = True
    _put(folder, "pic.png", read_asset("png.png"))
    job = _run("pic.png")
    queued = (
        db.session.query(model.Job)
        .filter(model.Job.kind == model.Job.KIND_AUTOTAG)
        .all()
    )
    assert [j.item_id for j in queued] == [job.result["item"]]


def test_not_an_image_goes_to_failed(folder, admin):
    path = _put(folder, "sub/notes.txt", b"just text")
    job = _run("sub/notes.txt")
    assert job.status == model.Job.STATUS_FAILED
    assert job.error == "Not a supported image (application/octet-stream)."
    assert job.result == {
        "file": "sub/notes.txt",
        "failed": "failed/sub/notes.txt",
    }
    assert not os.path.exists(path)
    moved = os.path.join(folder, "failed", "sub", "notes.txt")
    assert open(moved, "rb").read() == b"just text"
    note = open(moved + ".error.txt", encoding="utf-8").read()
    assert "Not a supported image" in note
    assert db.session.query(model.Item).count() == 0


def test_retry_moves_the_file_back(folder, admin, read_asset):
    _put(folder, "pic.png", b"broken")
    job = _run("pic.png")
    assert job.status == model.Job.STATUS_FAILED
    # the user fixes the file in failed/, then presses Retry
    failed = os.path.join(folder, "failed", "pic.png")
    with open(failed, "wb") as handle:
        handle.write(read_asset("png.png"))
    jobs.retry(job)
    db.session.commit()
    claimed = jobs.claim([model.Job.KIND_IMPORT])
    db.session.commit()
    import_folder.run_import(claimed)
    job = db.session.get(model.Job, job.job_id)
    assert job.status == model.Job.STATUS_DONE
    assert job.result["item"]
    assert not os.path.exists(failed)
    assert not os.path.exists(failed + ".error.txt")
    assert not os.path.exists(os.path.join(folder, "pic.png"))


def test_exact_duplicate_is_deleted_without_a_item(folder, admin, read_asset):
    _put(folder, "a.png", read_asset("png.png"))
    first = _run("a.png")
    path = _put(folder, "copy.png", read_asset("png.png"))
    job = _run("copy.png")
    assert job.status == model.Job.STATUS_DONE
    assert job.result == {"file": "copy.png", "duplicate": first.item_id}
    assert not os.path.exists(path)
    assert db.session.query(model.Item).count() == 1


def test_duplicate_of_trashed_item_fails(folder, admin, read_asset):
    _put(folder, "a.png", read_asset("png.png"))
    first = _run("a.png")
    items.trash(items.get_item_by_id(first.item_id))
    db.session.commit()
    _put(folder, "copy.png", read_asset("png.png"))
    job = _run("copy.png")
    assert job.status == model.Job.STATUS_FAILED
    assert "in the Trash" in job.error
    assert os.path.exists(os.path.join(folder, "failed", "copy.png"))


def test_similar_image_is_imported_and_noted(folder, admin, read_asset):
    _put(folder, "a.jpg", read_asset("jpeg.jpg"))
    first = _run("a.jpg")
    _put(folder, "b.jpg", read_asset("jpeg-similar.jpg"))
    job = _run("b.jpg")
    assert job.status == model.Job.STATUS_DONE
    assert job.result["similar"][0]["item"] == first.item_id


def test_similar_image_can_fail(folder, admin, read_asset):
    import_folder.config.config["import_folder"]["similar"] = "fail"
    _put(folder, "a.jpg", read_asset("jpeg.jpg"))
    first = _run("a.jpg")
    _put(folder, "b.jpg", read_asset("jpeg-similar.jpg"))
    job = _run("b.jpg")
    assert job.status == model.Job.STATUS_FAILED
    assert "Looks like item #%d" % first.item_id in job.error
    assert db.session.query(model.Item).count() == 1


def test_mismatched_stored_copy_fails_and_cleans_up(folder, admin, read_asset):
    path = _put(folder, "a.png", read_asset("png.png"))
    with patch("pinako.func.files.get", return_value=b"different"):
        job = _run("a.png")
    assert job.status == model.Job.STATUS_FAILED
    assert "stored copy" in job.error
    assert db.session.query(model.Item).count() == 0
    assert not os.path.exists(path)
    data_dir = import_folder.config.config["data_dir"]
    assert [f for _, _, fs in os.walk(data_dir) for f in fs] == []


def test_gone_file_is_skipped(folder, admin):
    job = _run("nothing.png")
    assert job.status == model.Job.STATUS_DONE
    assert job.result["skipped"]


def test_unreadable_file_is_retried_later(folder, admin, read_asset):
    path = _put(folder, "a.png", read_asset("png.png"))
    with patch(
        "pinako.func.import_folder.open",
        side_effect=PermissionError("locked"),
        create=True,
    ):
        job = _run("a.png")
    assert job.status == model.Job.STATUS_QUEUED
    assert job.run_after is not None
    assert os.path.exists(path)


def test_failed_files_deleted_by_hand_are_forgotten(folder, admin):
    _put(folder, "a.txt", b"text")
    job = _run("a.txt")
    cfg = import_folder.get_config()
    assert import_folder.forget_removed_failures(cfg) == 0
    os.remove(os.path.join(folder, "failed", "a.txt"))
    assert import_folder.forget_removed_failures(cfg) == 1
    assert job.status == model.Job.STATUS_CANCELLED


def test_paths_cannot_leave_the_folder(folder):
    with pytest.raises(import_folder.ImportFailure):
        import_folder._safe_join(folder, "../outside.png")


def test_scan_request_round_trip():
    assert not import_folder.take_scan_request()
    import_folder.request_scan()
    assert import_folder.take_scan_request()
    assert not import_folder.take_scan_request()


def test_counts(folder, admin, read_asset):
    _put(folder, "a.png", read_asset("png.png"))
    _run("a.png")
    _put(folder, "b.png", read_asset("png.png"))
    _run("b.png")
    _put(folder, "c.txt", b"text")
    _run("c.txt")
    import_folder.enqueue(["d.png"])
    db.session.flush()
    counts = import_folder.get_counts(datetime(2000, 1, 1))
    assert counts == {
        "queued": 1,
        "running": 0,
        "failed": 1,
        "doneToday": 1,
        "duplicatesToday": 1,
    }


def test_import_tells_the_api_to_drop_its_cache(folder, admin, read_asset):
    cache.sync_shared_version()
    cache.put("search", "stale")
    cache.sync_shared_version()
    assert cache.has("search")
    _put(folder, "a.png", read_asset("png.png"))
    _run("a.png")
    cache.sync_shared_version()
    assert not cache.has("search")
