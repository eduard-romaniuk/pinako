"""The job queue: background work stored in the database.

The API queues jobs; the worker (pinako.worker) claims and runs them.
Jobs survive restarts, and run_after defers one, e.g. until SauceNAO's
quota frees up.
"""

from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import sqlalchemy as sa

from pinako import db, errors, model, rest
from pinako.func import items, serialization, util

# a job is tried this many times before it's marked failed
MAX_ATTEMPTS = 3
# a running job whose worker stopped is queued again after this long
STALE_AFTER = timedelta(minutes=30)
PENDING = (model.Job.STATUS_QUEUED, model.Job.STATUS_RUNNING)
KINDS = (
    model.Job.KIND_AUTOTAG,
    model.Job.KIND_SAUCENAO,
    model.Job.KIND_COLORS,
    model.Job.KIND_IMPORT,
    model.Job.KIND_THUMBNAIL,
    model.Job.KIND_DISK_USAGE,
    model.Job.KIND_BACKUP,
)
STATUSES = (
    model.Job.STATUS_QUEUED,
    model.Job.STATUS_RUNNING,
    model.Job.STATUS_DONE,
    model.Job.STATUS_FAILED,
    model.Job.STATUS_CANCELLED,
)


class JobNotFoundError(errors.NotFoundError):
    pass


class InvalidJobError(errors.ValidationError):
    pass


def get_job_by_id(job_id: int) -> model.Job:
    job = db.session.get(model.Job, job_id)
    if not job:
        raise JobNotFoundError("Job %r not found." % job_id)
    return job


def enqueue(
    kind: str,
    item: Optional[model.Item],
    user: Optional[model.User] = None,
    payload: Optional[Dict[str, Any]] = None,
    priority: int = 0,
) -> model.Job:
    """Queue a job, or return the one already waiting for this item."""
    if item is not None:
        db.session.flush()
        existing = (
            db.session.query(model.Job)
            .filter(model.Job.kind == kind)
            .filter(model.Job.item_id == item.item_id)
            .filter(model.Job.status.in_(PENDING))
            .first()
        )
        if existing:
            return existing
    job = model.Job()
    job.kind = kind
    job.status = model.Job.STATUS_QUEUED
    job.priority = priority
    job.item_id = item.item_id if item is not None else None
    job.user_id = user.user_id if user is not None else None
    job.payload = payload
    job.attempts = 0
    job.creation_time = util.utcnow()
    db.session.add(job)
    return job


def claim(
    kinds: List[str], now: Optional[datetime] = None
) -> Optional[model.Job]:
    """Take the next runnable job of one of these kinds (newest first)."""
    now = now or util.utcnow()
    job = (
        db.session.query(model.Job)
        .filter(model.Job.kind.in_(kinds))
        .filter(model.Job.status == model.Job.STATUS_QUEUED)
        .filter(
            sa.or_(model.Job.run_after.is_(None), model.Job.run_after <= now)
        )
        .order_by(model.Job.priority.desc(), model.Job.job_id.desc())
        .with_for_update(skip_locked=True)
        .first()
    )
    if not job:
        return None
    job.status = model.Job.STATUS_RUNNING
    job.start_time = now
    job.attempts = (job.attempts or 0) + 1
    job.error = None
    return job


def finish(job: model.Job, result: Optional[Dict[str, Any]] = None) -> None:
    job.status = model.Job.STATUS_DONE
    job.result = result
    job.error = None
    job.finish_time = util.utcnow()


def fail(job: model.Job, error: str, retry: bool = True) -> None:
    """Record an error; the job is tried again later unless out of tries."""
    job.error = error[:2000]
    if retry and (job.attempts or 0) < MAX_ATTEMPTS:
        job.status = model.Job.STATUS_QUEUED
        job.run_after = util.utcnow() + timedelta(
            minutes=2 ** (job.attempts or 1)
        )
    else:
        job.status = model.Job.STATUS_FAILED
        job.finish_time = util.utcnow()


def defer(job: model.Job, until: datetime, reason: str = "") -> None:
    """Put a job back to wait (e.g. for a quota); not counted as a try."""
    job.status = model.Job.STATUS_QUEUED
    job.attempts = max(0, (job.attempts or 1) - 1)
    job.run_after = until
    job.start_time = None
    job.result = {"waiting": reason} if reason else None


def cancel(job: model.Job) -> None:
    if job.status not in PENDING:
        raise InvalidJobError("Only waiting jobs can be cancelled.")
    job.status = model.Job.STATUS_CANCELLED
    job.finish_time = util.utcnow()


def retry(job: model.Job) -> None:
    if job.status not in (model.Job.STATUS_FAILED, model.Job.STATUS_CANCELLED):
        raise InvalidJobError("Only failed or cancelled jobs can be retried.")
    job.status = model.Job.STATUS_QUEUED
    job.attempts = 0
    job.error = None
    job.run_after = None
    job.finish_time = None


def retry_failed(kinds: Optional[List[str]] = None) -> int:
    query = db.session.query(model.Job).filter(
        model.Job.status == model.Job.STATUS_FAILED
    )
    if kinds:
        query = query.filter(model.Job.kind.in_(kinds))
    count = 0
    for job in query.all():
        retry(job)
        count += 1
    return count


def clear_failed(kinds: Optional[List[str]] = None) -> int:
    """Delete failed jobs for good."""
    query = db.session.query(model.Job).filter(
        model.Job.status == model.Job.STATUS_FAILED
    )
    if kinds:
        query = query.filter(model.Job.kind.in_(kinds))
    return query.delete(synchronize_session=False)


def recover_stale(now: Optional[datetime] = None) -> int:
    """Queue again jobs left running by a worker that stopped.

    A backup can rightly run for hours; requeue_running() on the worker's
    start covers a backup that was cut off."""
    now = now or util.utcnow()
    return (
        db.session.query(model.Job)
        .filter(model.Job.status == model.Job.STATUS_RUNNING)
        .filter(model.Job.kind != model.Job.KIND_BACKUP)
        .filter(model.Job.start_time < now - STALE_AFTER)
        .update(
            {"status": model.Job.STATUS_QUEUED, "start_time": None},
            synchronize_session=False,
        )
    )


def requeue_running() -> int:
    """On worker start: whatever was running was interrupted."""
    return (
        db.session.query(model.Job)
        .filter(model.Job.status == model.Job.STATUS_RUNNING)
        .update(
            {
                "status": model.Job.STATUS_QUEUED,
                "start_time": None,
                "attempts": sa.case(
                    (model.Job.attempts > 0, model.Job.attempts - 1),
                    else_=0,
                ),
            },
            synchronize_session=False,
        )
    )


def get_counts() -> Dict[str, Dict[str, int]]:
    """{kind: {status: count}} for waiting and failed jobs."""
    rows = (
        db.session.query(
            model.Job.kind, model.Job.status, sa.func.count(model.Job.job_id)
        )
        .filter(model.Job.status.in_(PENDING + (model.Job.STATUS_FAILED,)))
        .group_by(model.Job.kind, model.Job.status)
        .all()
    )
    ret = {}  # type: Dict[str, Dict[str, int]]
    for kind, status, count in rows:
        ret.setdefault(kind, {})[status] = count
    return ret


def count_done_since(
    since: datetime, kinds: Optional[List[str]] = None
) -> int:
    query = (
        db.session.query(sa.func.count(model.Job.job_id))
        .filter(model.Job.status == model.Job.STATUS_DONE)
        .filter(model.Job.finish_time >= since)
    )
    if kinds:
        query = query.filter(model.Job.kind.in_(kinds))
    return query.scalar()


def get_pending_for_items(item_ids: List[int]) -> Dict[int, List[model.Job]]:
    if not item_ids:
        return {}
    ret = {}  # type: Dict[int, List[model.Job]]
    for job in (
        db.session.query(model.Job)
        .filter(model.Job.item_id.in_(item_ids))
        .filter(model.Job.status.in_(PENDING))
        .order_by(model.Job.job_id)
        .all()
    ):
        ret.setdefault(job.item_id, []).append(job)
    return ret


def get_queue_position(job: model.Job) -> int:
    """How many jobs of the same kind run before this one."""
    if job.status != model.Job.STATUS_QUEUED:
        return 0
    return (
        db.session.query(sa.func.count(model.Job.job_id))
        .filter(model.Job.kind == job.kind)
        .filter(model.Job.status == model.Job.STATUS_QUEUED)
        .filter(
            sa.or_(
                model.Job.priority > job.priority,
                sa.and_(
                    model.Job.priority == job.priority,
                    model.Job.job_id > job.job_id,
                ),
            )
        )
        .scalar()
    )


def list_jobs(
    statuses: List[str],
    offset: int = 0,
    limit: int = 50,
    kinds: Optional[List[str]] = None,
) -> (List[model.Job], int):
    query = db.session.query(model.Job).filter(model.Job.status.in_(statuses))
    if kinds:
        query = query.filter(model.Job.kind.in_(kinds))
    total = query.count()
    if (
        model.Job.STATUS_DONE in statuses
        or model.Job.STATUS_FAILED in statuses
    ):
        query = query.order_by(
            model.Job.finish_time.desc().nullslast(), model.Job.job_id.desc()
        )
    else:
        query = query.order_by(
            model.Job.priority.desc(), model.Job.job_id.desc()
        )
    return query.offset(offset).limit(limit).all(), total


class JobSerializer(serialization.BaseSerializer):
    def __init__(self, job: model.Job, auth_user: Optional[model.User]):
        self.job = job
        self.auth_user = auth_user

    def _serializers(self) -> Dict[str, Any]:
        return {
            "id": lambda: self.job.job_id,
            "kind": lambda: self.job.kind,
            "payload": lambda: self.job.payload,
            "status": lambda: self.job.status,
            "item": self.serialize_item,
            "result": lambda: self.job.result,
            "error": lambda: self.job.error,
            "attempts": lambda: self.job.attempts,
            "creationTime": lambda: self.job.creation_time,
            "runAfter": lambda: self.job.run_after,
            "startTime": lambda: self.job.start_time,
            "finishTime": lambda: self.job.finish_time,
        }

    def serialize_item(self) -> Any:
        if not self.job.item_id:
            return None
        item = items.try_get_item_by_id(self.job.item_id)
        return items.serialize_micro_item(item, self.auth_user)


def serialize_job(
    job: Optional[model.Job],
    auth_user: Optional[model.User],
    options: List[str] = [],
) -> Optional[rest.Response]:
    if not job:
        return None
    return JobSerializer(job, auth_user).serialize(options)
