from datetime import datetime, timedelta
from unittest.mock import patch

import numpy as np
import pytest

from pinako import db, model
from pinako.func import autotag, jobs
from pinako.func.autotag import Suggestion
from pinako.worker import __main__ as worker
from pinako.worker import saucenao, tagger


@pytest.fixture(autouse=True)
def inject_config(config_injector, tmpdir):
    config_injector(
        {
            "tag_name_regex": r"^\S+$",
            "tag_category_name_regex": r"^[^\s%+#/]+$",
            "webhooks": [],
            "secret": "test",
            "data_dir": str(tmpdir),
            "autotag": {},
            "saucenao": {
                "enabled": True,
                "api_key": "key",
                "min_similarity": 80,
                "confirm_similarity": 90,
                "daily_limit": 100,
                "short_limit": 4,
                "short_window": 30,
            },
        }
    )


@pytest.fixture(autouse=True)
def no_builtin_map():
    with patch("pinako.func.autotag._builtin_category_map", return_value={}):
        yield


@pytest.fixture
def item(item_factory, tag_category_factory, read_asset):
    db.session.add(tag_category_factory(name="default", default=True))
    item = item_factory()
    item.mime_type = "image/png"
    db.session.add(item)
    db.session.flush()
    with patch("pinako.worker.__main__._read_content") as read:
        read.return_value = read_asset("png.png")
        yield item


def test_suggestions_from_probs():
    labels = [
        {"name": "general", "category": 9},
        {"name": "long_hair", "category": 0},
        {"name": "miku", "category": 4},
        {"name": "hat", "category": 0},
    ]
    got = tagger.suggestions_from_probs(labels, [0.9, 0.8, 0.5, 0.05])
    assert [(s.name, s.type) for s in got] == [
        ("long_hair", "general"),
        ("miku", "character"),
    ]


def test_load_image(read_asset):
    array = tagger.load_image(read_asset("png.png"), 448)
    assert array.shape == (1, 448, 448, 3)
    assert array.dtype == np.float32


def test_prepare_image(read_asset):
    out = saucenao.prepare_image(read_asset("png.png"))
    assert out[:2] == b"\xff\xd8"


SAUCE_RESPONSE = {
    "header": {
        "status": 0,
        "short_limit": "4",
        "long_limit": "100",
        "long_remaining": 57,
        "short_remaining": 3,
    },
    "results": [
        {
            "header": {
                "similarity": "95.1",
                "index_id": 5,
                "index_name": "Pixiv",
            },
            "data": {"ext_urls": ["https://www.pixiv.net/artworks/1"]},
        },
        {
            "header": {
                "similarity": "94.0",
                "index_id": 9,
                "index_name": "Danbooru",
            },
            "data": {
                "ext_urls": ["https://danbooru.donmai.us/post/show/7"],
                "danbooru_id": 7,
                "creator": "hiro sato",
                "material": "sunset patrol",
                "characters": "aki, mina",
                "source": "https://www.pixiv.net/artworks/1",
            },
        },
        {
            "header": {"similarity": "60", "index_id": 25},
            "data": {"creator": "nobody"},
        },
    ],
}


def test_best_match_prefers_danbooru():
    match = saucenao.best_match(SAUCE_RESPONSE, 80)
    assert match.danbooru_id == 7
    assert match.similarity == 94.0
    assert [(s.name, s.type) for s in match.suggestions] == [
        ("hiro_sato", "artist"),
        ("sunset_patrol", "series"),
        ("aki", "character"),
        ("mina", "character"),
    ]
    assert "https://www.pixiv.net/artworks/1" in match.urls
    assert saucenao.best_match(SAUCE_RESPONSE, 96) is None


def test_danbooru_tags_replace_the_guess():
    match = saucenao.best_match(SAUCE_RESPONSE, 80)
    item = {
        "tag_string_artist": "hiro_sato",
        "tag_string_copyright": "original",
        "tag_string_character": "",
        "tag_string_general": "1girl smile",
        "tag_string_meta": "highres",
        "source": "https://x.com/hiro/status/1",
    }
    with patch("pinako.worker.saucenao._get_json", return_value=item):
        saucenao.add_danbooru_tags({}, match)
    assert [(s.name, s.type) for s in match.suggestions] == [
        ("hiro_sato", "artist"),
        ("1girl", "general"),
        ("smile", "general"),
    ]
    assert match.urls[0] == "https://danbooru.donmai.us/posts/7"
    assert match.urls[1] == "https://x.com/hiro/status/1"


def test_quota_short_and_daily():
    quota = saucenao.Quota(
        {"daily_limit": 3, "short_limit": 2, "short_window": 30}
    )
    now = datetime(2026, 12, 8, 12, 0, 0)
    assert quota.next_allowed(now) == (None, "")
    quota.record(now - timedelta(hours=5))
    quota.record(now - timedelta(seconds=10))
    assert quota.next_allowed(now) == (None, "")
    quota.record(now - timedelta(seconds=5))
    until, reason = quota.next_allowed(now)
    assert reason == "daily quota"
    assert until == now - timedelta(hours=5) + timedelta(days=1)
    quota.cfg["daily_limit"] = 10
    until, reason = quota.next_allowed(now)
    assert reason == "rate limit"
    assert until == now + timedelta(seconds=20)


def test_quota_follows_reported_zero():
    quota = saucenao.Quota({"daily_limit": 100})
    now = datetime(2026, 12, 8, 12, 0, 0)
    quota.record(now, header={"long_remaining": 0, "long_limit": "100"})
    until, reason = quota.next_allowed(now)
    assert reason == "daily quota"
    assert until >= now + timedelta(hours=1)


class FakeTagger:
    ready = True

    def predict(self, content):
        assert content
        return [
            Suggestion("long_hair", model.Tag.TYPE_GENERAL, 0.9),
            Suggestion("smile", model.Tag.TYPE_GENERAL, 0.4),
        ]


def test_run_tagger_job(item):
    job = jobs.enqueue(model.Job.KIND_AUTOTAG, item)
    db.session.flush()
    version = item.version
    assert worker._run_one(FakeTagger(), saucenao.Quota({}))
    db.session.refresh(job)
    assert job.status == model.Job.STATUS_DONE
    assert job.result == {
        "added": ["long_hair"],
        "unconfirmed": ["smile"],
        "confirmed": [],
    }
    assert sorted(t.first_name for t in item.tags) == ["long_hair", "smile"]
    assert item.version == version + 1
    assert not worker._run_one(FakeTagger(), saucenao.Quota({}))


def test_tagger_not_ready_skips_tagger_jobs(item):
    jobs.enqueue(model.Job.KIND_AUTOTAG, item)
    db.session.flush()
    not_ready = FakeTagger()
    not_ready.ready = False
    assert not worker._run_one(not_ready, saucenao.Quota({}))


def test_run_saucenao_job(item):
    job = jobs.enqueue(model.Job.KIND_SAUCENAO, item)
    db.session.flush()
    quota = saucenao.Quota(autotag.saucenao_config())
    with patch(
        "pinako.worker.saucenao.search", return_value=SAUCE_RESPONSE
    ), patch("pinako.worker.saucenao.add_danbooru_tags"):
        assert worker._run_one(FakeTagger(), quota)
    db.session.refresh(job)
    assert job.status == model.Job.STATUS_DONE, job.error
    assert job.result["similarity"] == 94.0
    names = {t.first_name: t.type for t in item.tags}
    assert names == {
        "hiro_sato": "artist",
        "sunset_patrol": "series",
        "aki": "character",
        "mina": "character",
    }
    assert "https://www.pixiv.net/artworks/1" in [
        source.text for source in item.sources
    ]
    state = autotag.get_state("saucenao").value
    assert state["dailyRemaining"] == 57
    assert len(state["requests"]) == 1


def test_saucenao_job_waits_for_quota(item):
    job = jobs.enqueue(model.Job.KIND_SAUCENAO, item)
    db.session.flush()
    until = datetime.utcnow() + timedelta(hours=3)
    with patch(
        "pinako.worker.saucenao.search",
        side_effect=saucenao.QuotaExceeded(until, "daily quota"),
    ):
        worker._run_one(FakeTagger(), saucenao.Quota({}))
    db.session.refresh(job)
    assert job.status == model.Job.STATUS_QUEUED
    assert job.run_after == until
    assert job.attempts == 0
    # the next run doesn't call SauceNAO at all
    with patch("pinako.worker.saucenao.search") as search:
        assert not worker._run_one(FakeTagger(), saucenao.Quota({}))
        search.assert_not_called()


def test_saucenao_bad_key_fails_for_good(item):
    job = jobs.enqueue(model.Job.KIND_SAUCENAO, item)
    db.session.flush()
    with patch(
        "pinako.worker.saucenao.search",
        side_effect=saucenao.LookupError_("bad key", retry=False),
    ):
        worker._run_one(FakeTagger(), saucenao.Quota({}))
    db.session.refresh(job)
    assert job.status == model.Job.STATUS_FAILED
    assert job.error == "bad key"
    # a request SauceNAO refused doesn't use up the quota
    assert autotag.get_state("saucenao").value["requests"] == []


def test_crashing_job_is_retried(item):
    job = jobs.enqueue(model.Job.KIND_AUTOTAG, item)
    db.session.flush()
    job_id = job.job_id

    class Broken(FakeTagger):
        def predict(self, content):
            raise ValueError("bad image")

    # the test session can't roll back for real, so check the error path
    with patch.object(db.session, "rollback"):
        worker._run_one(Broken(), saucenao.Quota({}))
    job = db.session.get(model.Job, job_id)
    assert job.status == model.Job.STATUS_QUEUED
    assert "bad image" in job.error


def test_trashed_items_are_skipped(item):
    item.trashed_time = datetime.utcnow()
    job = jobs.enqueue(model.Job.KIND_AUTOTAG, item)
    db.session.flush()
    worker._run_one(FakeTagger(), saucenao.Quota({}))
    db.session.refresh(job)
    assert job.status == model.Job.STATUS_DONE
    assert "skipped" in job.result


def test_urlopen_retries_dns_errors():
    import socket
    import urllib.error

    from pinako.worker import net

    calls = []

    def fake(request, timeout):
        calls.append(1)
        if len(calls) < 3:
            raise urllib.error.URLError(socket.gaierror(-5, "no address"))
        return "ok"

    with patch("urllib.request.urlopen", side_effect=fake), patch(
        "time.sleep"
    ):
        assert net.urlopen("req") == "ok"
    assert len(calls) == 3


def test_urlopen_gives_up_on_other_errors():
    import urllib.error

    from pinako.worker import net

    with patch(
        "urllib.request.urlopen",
        side_effect=urllib.error.URLError(ConnectionRefusedError()),
    ) as mock, patch("time.sleep"):
        with pytest.raises(urllib.error.URLError):
            net.urlopen("req")
    assert mock.call_count == 1


def test_run_thumbnail_job(item, read_asset, tmpdir, config_injector):
    config_injector(
        {
            "data_dir": str(tmpdir),
            "secret": "test",
            "thumbnails": {"item_size": 300, "item_large_size": 600},
        }
    )
    from pinako.func import files, items

    files.save(items.get_item_content_path(item), read_asset("png.png"))
    job = jobs.enqueue(model.Job.KIND_THUMBNAIL, item, priority=-10)
    db.session.flush()
    assert worker._run_one(FakeTagger(), saucenao.Quota({}))
    db.session.refresh(job)
    assert job.status == model.Job.STATUS_DONE
    content = files.get(items.get_item_thumbnail_path(item))
    assert content[8:12] == b"WEBP"
