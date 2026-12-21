from datetime import datetime, timedelta

import pytest

from pinako import db, model
from pinako.func import jobs


@pytest.fixture
def item(item_factory):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    return item


def test_enqueue_reuses_a_waiting_job(item):
    first = jobs.enqueue(model.Job.KIND_AUTOTAG, item)
    db.session.flush()
    assert jobs.enqueue(model.Job.KIND_AUTOTAG, item) is first
    other = jobs.enqueue(model.Job.KIND_SAUCENAO, item)
    assert other is not first
    jobs.finish(first)
    db.session.flush()
    assert jobs.enqueue(model.Job.KIND_AUTOTAG, item) is not first


def test_claim_newest_first_and_respects_run_after(item_factory):
    made = []
    for _ in range(3):
        item = item_factory()
        db.session.add(item)
        db.session.flush()
        made.append(jobs.enqueue(model.Job.KIND_AUTOTAG, item))
    db.session.flush()
    made[2].run_after = datetime.utcnow() + timedelta(hours=1)
    db.session.flush()
    job = jobs.claim([model.Job.KIND_AUTOTAG])
    assert job is made[1]
    assert job.status == model.Job.STATUS_RUNNING
    assert job.attempts == 1
    assert jobs.claim([model.Job.KIND_SAUCENAO]) is None
    assert jobs.claim([model.Job.KIND_AUTOTAG]) is made[0]
    assert jobs.claim([model.Job.KIND_AUTOTAG]) is None


def test_fail_retries_then_gives_up(item):
    job = jobs.enqueue(model.Job.KIND_AUTOTAG, item)
    db.session.flush()
    for attempt in range(1, jobs.MAX_ATTEMPTS + 1):
        job.status = model.Job.STATUS_QUEUED
        job.run_after = None
        db.session.flush()
        assert jobs.claim([model.Job.KIND_AUTOTAG]) is job
        jobs.fail(job, "boom")
        if attempt < jobs.MAX_ATTEMPTS:
            assert job.status == model.Job.STATUS_QUEUED
            assert job.run_after > datetime.utcnow()
    assert job.status == model.Job.STATUS_FAILED
    assert job.error == "boom"
    jobs.retry(job)
    assert job.status == model.Job.STATUS_QUEUED
    assert job.attempts == 0


def test_defer_does_not_count(item):
    job = jobs.enqueue(model.Job.KIND_SAUCENAO, item)
    db.session.flush()
    jobs.claim([model.Job.KIND_SAUCENAO])
    until = datetime.utcnow() + timedelta(hours=2)
    jobs.defer(job, until, "daily quota")
    assert job.attempts == 0
    assert job.status == model.Job.STATUS_QUEUED
    assert job.run_after == until
    assert job.result == {"waiting": "daily quota"}


def test_cancel_and_requeue(item):
    job = jobs.enqueue(model.Job.KIND_AUTOTAG, item)
    db.session.flush()
    jobs.claim([model.Job.KIND_AUTOTAG])
    db.session.flush()
    assert jobs.requeue_running() == 1
    db.session.refresh(job)
    assert job.status == model.Job.STATUS_QUEUED
    assert job.attempts == 0
    jobs.cancel(job)
    assert job.status == model.Job.STATUS_CANCELLED
    with pytest.raises(jobs.InvalidJobError):
        jobs.cancel(job)


def test_counts_and_position(item_factory):
    made = []
    for _ in range(3):
        item = item_factory()
        db.session.add(item)
        db.session.flush()
        made.append(jobs.enqueue(model.Job.KIND_AUTOTAG, item))
    made.append(jobs.enqueue(model.Job.KIND_SAUCENAO, made[0].item))
    db.session.flush()
    jobs.fail(made[1], "x", retry=False)
    db.session.flush()
    assert jobs.get_counts() == {
        "autotag": {"queued": 2, "failed": 1},
        "saucenao": {"queued": 1},
    }
    assert jobs.get_queue_position(made[0]) == 1
    assert jobs.get_queue_position(made[2]) == 0
    listed, total = jobs.list_jobs([model.Job.STATUS_QUEUED])
    assert total == 3
    assert jobs.retry_failed() == 1
