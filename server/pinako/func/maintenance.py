"""Admin maintenance: disk space by area, rebuilding thumbnails, and the
problems the worker has that are not jobs.

Counting the data folder takes a while, so the worker does it (job kind
disk_usage) and stores the result; the API only reads it.
"""

import os
import shutil
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

import sqlalchemy as sa

from pinako import config, db, errors, model
from pinako.func import autotag, backups, import_folder, items, jobs, util

DISK_STATE = "disk_usage"
REBUILD_STATE = "thumbnail_rebuild"
AREAS = ("originals", "thumbnails", "previews", "practice", "other")
# the worker counts again on its own after this long
RECOUNT_EVERY = timedelta(days=1)
# a rebuild (e.g. after the thumbnail size changed) runs after uploads and
# auto-tagging
REBUILD_PRIORITY = -10
# a recount asked for by an admin runs before other waiting work
RECOUNT_PRIORITY = 10
# the worker writes its heartbeat about every 10 seconds
WORKER_TIMEOUT = timedelta(seconds=60)


class RebuildRunningError(errors.ValidationError):
    pass


def area_for(path: str) -> str:
    """Which area a file belongs to, from its path in the data folder."""
    parts = path.replace(os.sep, "/").split("/")
    top = parts[0]
    if top == "items":
        if len(parts) > 2 and parts[1] == "custom-thumbnails":
            return "thumbnails"
        return "originals"
    if top == "generated-thumbnails":
        return "thumbnails"
    if top == "previews":
        return "previews"
    if top == "practice-drawings":
        return "practice"
    return "other"


def count_disk_usage(data_dir: str) -> Dict[str, Any]:
    """Walk the data folder; sizes by area, the total and free space."""
    if not os.path.isdir(data_dir):
        raise OSError("The data folder %s is missing." % data_dir)
    areas = {area: 0 for area in AREAS}

    def _raise(ex: OSError) -> None:
        raise ex

    for dirpath, _, filenames in os.walk(data_dir, onerror=_raise):
        rel = os.path.relpath(dirpath, data_dir)
        for name in filenames:
            try:
                size = os.path.getsize(os.path.join(dirpath, name))
            except OSError:
                # deleted while counting
                continue
            path = name if rel == "." else os.path.join(rel, name)
            areas[area_for(path)] += size
    return {
        "total": sum(areas.values()),
        "free": shutil.disk_usage(data_dir).free,
        "areas": areas,
    }


def run_disk_usage(job: model.Job) -> None:
    """The worker's disk_usage job: count and store the result.

    When counting fails, the last good numbers stay and the error shows.
    """
    state = autotag.get_state(DISK_STATE)
    value = dict(state.value) if state else {}
    now = util.utcnow().isoformat()
    try:
        value.update(count_disk_usage(config.config["data_dir"]))
        value["countedAt"] = now
        value["error"] = None
    except OSError as ex:
        value["error"] = str(ex)
        value["errorAt"] = now
        autotag.set_state(DISK_STATE, value)
        jobs.fail(job, str(ex), retry=False)
        return
    autotag.set_state(DISK_STATE, value)
    jobs.finish(job, {"total": value["total"]})


def _pending_disk_job() -> Optional[model.Job]:
    return (
        db.session.query(model.Job)
        .filter(model.Job.kind == model.Job.KIND_DISK_USAGE)
        .filter(model.Job.status.in_(jobs.PENDING))
        .first()
    )


def queue_recount(user: Optional[model.User] = None) -> model.Job:
    """Queue a recount, or return the one already waiting."""
    return _pending_disk_job() or jobs.enqueue(
        model.Job.KIND_DISK_USAGE,
        None,
        user=user,
        priority=RECOUNT_PRIORITY,
    )


def queue_recount_if_due(now: Optional[datetime] = None) -> bool:
    """The worker's daily recount."""
    now = now or util.utcnow()
    state = autotag.get_state(DISK_STATE)
    counted = (state.value or {}).get("countedAt") if state else None
    if counted:
        try:
            if datetime.fromisoformat(counted) > now - RECOUNT_EVERY:
                return False
        except (TypeError, ValueError):
            pass
    if _pending_disk_job():
        return False
    queue_recount()
    return True


def get_stored_total() -> Optional[int]:
    """The last counted size of the data folder, for /info."""
    state = autotag.get_state(DISK_STATE)
    if not state or state.value.get("total") is None:
        return None
    return int(state.value["total"])


def _trash() -> Dict[str, int]:
    count, size = (
        db.session.query(
            sa.func.count(model.Item.item_id),
            sa.func.coalesce(sa.func.sum(model.Item.file_size), 0),
        )
        .filter(model.Item.trashed_time.isnot(None))
        .one()
    )
    return {"items": int(count), "size": int(size)}


def get_disk() -> Dict[str, Any]:
    state = autotag.get_state(DISK_STATE)
    value = state.value if state else {}
    return {
        "total": value.get("total"),
        "free": value.get("free"),
        "areas": value.get("areas"),
        "countedAt": value.get("countedAt"),
        "error": value.get("error"),
        "counting": _pending_disk_job() is not None,
        "trash": _trash(),
    }


def _thumbnail_missing(item: model.Item) -> bool:
    for path in (
        items.get_item_thumbnail_path(item),
        items.get_item_large_thumbnail_path(item),
    ):
        full = os.path.join(config.config["data_dir"], path)
        try:
            if os.path.getsize(full) == 0:
                return True
        except OSError:
            return True
    return False


def _rebuild_jobs():  # type: ignore
    state = autotag.get_state(REBUILD_STATE)
    if not state:
        return None, None
    value = state.value
    query = (
        db.session.query(model.Job)
        .filter(model.Job.kind == model.Job.KIND_THUMBNAIL)
        .filter(model.Job.job_id >= int(value["firstJob"]))
        .filter(model.Job.job_id <= int(value["lastJob"]))
    )
    return value, query


def get_rebuild() -> Optional[Dict[str, Any]]:
    """The last (or running) rebuild's progress, read from the job queue."""
    value, query = _rebuild_jobs()
    if value is None:
        return None
    counts = dict(
        query.with_entities(model.Job.status, sa.func.count(model.Job.job_id))
        .group_by(model.Job.status)
        .all()
    )
    waiting = counts.get(model.Job.STATUS_QUEUED, 0) + counts.get(
        model.Job.STATUS_RUNNING, 0
    )
    return {
        "total": value["total"],
        "done": counts.get(model.Job.STATUS_DONE, 0),
        "failed": counts.get(model.Job.STATUS_FAILED, 0),
        "cancelled": counts.get(model.Job.STATUS_CANCELLED, 0),
        "waiting": waiting,
        "running": waiting > 0,
        "missingOnly": bool(value.get("missingOnly")),
        "startTime": value["startTime"],
        "user": value.get("user"),
    }


def rebuild_thumbnails(
    user: Optional[model.User], missing_only: bool = False
) -> Dict[str, Any]:
    """Queue a thumbnail job for every item (Trash included), or only for
    items whose thumbnail file is missing or empty."""
    current = get_rebuild()
    if current and current["running"]:
        raise RebuildRunningError("A rebuild is already running.")
    all_items = db.session.query(model.Item).order_by(model.Item.item_id)
    if missing_only:
        ids = [item.item_id for item in all_items if _thumbnail_missing(item)]
    else:
        ids = [
            item_id
            for (item_id,) in all_items.with_entities(model.Item.item_id)
        ]
    if not ids:
        raise errors.ValidationError(
            "No thumbnails are missing." if missing_only else "No items yet."
        )
    now = util.utcnow()
    db.session.execute(
        sa.insert(model.Job.__table__),
        [
            {
                "kind": model.Job.KIND_THUMBNAIL,
                "status": model.Job.STATUS_QUEUED,
                "priority": REBUILD_PRIORITY,
                "item_id": item_id,
                "user_id": user.user_id if user else None,
                "attempts": 0,
                "creation_time": now,
            }
            for item_id in ids
        ],
    )
    first, last = (
        db.session.query(
            sa.func.min(model.Job.job_id), sa.func.max(model.Job.job_id)
        )
        .filter(model.Job.kind == model.Job.KIND_THUMBNAIL)
        .filter(model.Job.creation_time == now)
        .one()
    )
    autotag.set_state(
        REBUILD_STATE,
        {
            "firstJob": first,
            "lastJob": last,
            "total": len(ids),
            "missingOnly": missing_only,
            "startTime": now.isoformat(),
            "user": user.name if user else None,
        },
    )
    db.session.flush()
    return get_rebuild()  # type: ignore


def cancel_rebuild() -> Optional[Dict[str, Any]]:
    """Cancel the rebuild's waiting jobs; finished ones stay."""
    value, query = _rebuild_jobs()
    if value is None:
        return None
    query.filter(model.Job.status == model.Job.STATUS_QUEUED).update(
        {
            "status": model.Job.STATUS_CANCELLED,
            "finish_time": util.utcnow(),
        },
        synchronize_session=False,
    )
    db.session.flush()
    return get_rebuild()


def get_worker(now: Optional[datetime] = None) -> Dict[str, Any]:
    now = now or util.utcnow()
    worker = autotag.get_state("worker")
    value = worker.value if worker else {}
    counts = jobs.get_counts()
    waiting = sum(
        by_status.get(model.Job.STATUS_QUEUED, 0)
        + by_status.get(model.Job.STATUS_RUNNING, 0)
        for by_status in counts.values()
    )
    return {
        "online": bool(worker and worker.update_time > now - WORKER_TIMEOUT),
        "lastSeen": worker.update_time if worker else None,
        "tagger": value.get("tagger"),
        "items": items.get_item_count(),
        "waiting": waiting,
    }


def get_notices(worker: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Problems with the worker itself, not with a job. They go away by
    themselves once fixed."""
    ret = []  # type: List[Dict[str, Any]]
    if not worker["online"]:
        ret.append(
            {
                "kind": "worker",
                "message": "The worker isn't running.",
                "since": worker["lastSeen"],
            }
        )
        # the other states are old while the worker is down
        return ret
    tagger = worker.get("tagger") or {}
    if tagger.get("state") == "error":
        ret.append(
            {
                "kind": "tagger",
                "message": "The tagger model failed to load: %s"
                % (tagger.get("error") or "unknown error"),
                "since": tagger.get("since"),
            }
        )
    state = autotag.get_state(import_folder.STATE_KEY)
    value = state.value if state else {}
    error = value.get("error")
    if error and error != "disabled":
        ret.append(
            {
                "kind": "import_folder",
                "message": (
                    "The import folder %s is missing." % value.get("path")
                    if error == "missing"
                    else "Can't read the import folder: %s" % error
                ),
                "since": value.get("errorSince"),
            }
        )
    backup = backups.get_notice()
    if backup:
        ret.append(backup)
    return ret


def get_status() -> Dict[str, Any]:
    worker = get_worker()
    return {
        "worker": worker,
        "disk": get_disk(),
        "thumbnails": get_rebuild(),
        "notices": get_notices(worker),
    }
