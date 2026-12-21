from datetime import datetime, timedelta
from typing import Any, Dict, List

from pinako import db, errors, model, rest
from pinako.func import auth, autotag, items, jobs, util

# the worker writes its heartbeat about every 10 seconds
WORKER_TIMEOUT = timedelta(seconds=60)


def _get_item(params: Dict[str, str]) -> model.Item:
    try:
        item_id = int(params["item_id"])
    except (TypeError, ValueError) as ex:
        raise items.InvalidItemIdError(
            "Invalid item ID: %r." % params["item_id"]
        ) from ex
    return items.get_item_by_id(item_id)


def _steps(ctx: rest.Context) -> Dict[str, bool]:
    steps = ctx.get_param_as_string_list(
        "steps", default=["tagger", "saucenao"]
    )
    unknown = set(steps) - {"tagger", "saucenao"}
    if unknown or not steps:
        raise errors.ValidationError(
            "Steps must be some of: tagger, saucenao."
        )
    return {"tagger": "tagger" in steps, "saucenao": "saucenao" in steps}


def _item_status(item: model.Item) -> rest.Response:
    pending = jobs.get_pending_for_items([item.item_id]).get(item.item_id, [])
    return {
        "jobs": [
            {
                "id": job.job_id,
                "kind": job.kind,
                "status": job.status,
                "ahead": jobs.get_queue_position(job),
                "runAfter": job.run_after,
                "waiting": (job.result or {}).get("waiting"),
            }
            for job in pending
            if job.kind in (model.Job.KIND_AUTOTAG, model.Job.KIND_SAUCENAO)
        ]
    }


@rest.routes.post("/item/(?P<item_id>[^/]+)/autotag/?")
def autotag_item(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    """Queue auto-tagging of one item (tagger, then SauceNAO if set up)."""
    auth.verify_privilege(ctx.user, "items:autotag")
    item = _get_item(params)
    steps = _steps(ctx)
    autotag.queue_item(item, ctx.user, steps["tagger"], steps["saucenao"])
    ctx.session.commit()
    return _item_status(item)


@rest.routes.get("/item/(?P<item_id>[^/]+)/autotag/?")
def get_item_autotag(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    auth.verify_privilege(ctx.user, "items:view")
    return _item_status(_get_item(params))


@rest.routes.post("/items/autotag/?")
def autotag_items(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Queue auto-tagging of many items (the grid's bulk action)."""
    auth.verify_privilege(ctx.user, "items:autotag")
    ids = ctx.get_param_as_int_list("ids")
    if len(ids) > 1000:
        raise errors.ValidationError("At most 1000 items at once.")
    steps = _steps(ctx)
    found = items.get_items_by_ids(ids)
    queued = 0
    for item in found:
        queued += len(
            autotag.queue_item(
                item, ctx.user, steps["tagger"], steps["saucenao"]
            )
        )
    ctx.session.commit()
    return {"items": len(found), "jobs": queued}


def _saucenao_status(now: datetime) -> Dict[str, Any]:
    cfg = autotag.saucenao_config()
    state = autotag.get_state("saucenao")
    value = state.value if state else {}
    daily_limit = int(value.get("dailyLimit") or cfg.get("daily_limit", 100))
    short_limit = int(value.get("shortLimit") or cfg.get("short_limit", 4))
    window = int(cfg.get("short_window", 30))
    times = []
    for stamp in value.get("requests", []):
        try:
            times.append(datetime.fromisoformat(stamp))
        except (TypeError, ValueError):
            continue
    day = [t for t in times if t > now - timedelta(days=1)]
    short = [t for t in times if t > now - timedelta(seconds=window)]
    used = len(day)
    reported = value.get("dailyRemaining")
    if reported is not None and value.get("reportedAt"):
        try:
            reported_at = datetime.fromisoformat(value["reportedAt"])
            if reported_at > now - timedelta(days=1):
                used = max(used, daily_limit - int(reported))
        except (TypeError, ValueError):
            pass
    exhausted_until = None
    if value.get("blockedUntil"):
        try:
            until = datetime.fromisoformat(value["blockedUntil"])
            if until > now:
                exhausted_until = until
        except (TypeError, ValueError):
            pass
    return {
        "enabled": autotag.saucenao_enabled(),
        "dailyLimit": daily_limit,
        "dailyUsed": min(used, daily_limit),
        "shortLimit": short_limit,
        "shortWindow": window,
        "shortUsed": min(len(short), short_limit),
        # the oldest request in the last 24 hours frees a slot then
        "nextSlot": (min(day) + timedelta(days=1)) if day else None,
        "blockedUntil": exhausted_until,
        "lastError": value.get("lastError"),
        # the last test search of a new API key (Settings → Auto-tagging)
        "keyCheck": _key_check(),
    }


def _key_check() -> Any:
    state = autotag.get_state("saucenao_key_check")
    return state.value if state else None


@rest.routes.get("/autotag/?")
def get_autotag_status(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Worker, tagger and SauceNAO status plus job counts."""
    auth.verify_privilege(ctx.user, "jobs:list")
    now = util.utcnow()
    worker = autotag.get_state("worker")
    worker_value = worker.value if worker else {}
    online = bool(worker and worker.update_time > now - WORKER_TIMEOUT)
    counts = jobs.get_counts()
    review = (
        db.session.query(model.ItemTag.item_id)
        .filter(model.ItemTag.confirmed == False)  # noqa: E712
        .distinct()
        .count()
    )
    return {
        "worker": {
            "online": online,
            "lastSeen": worker.update_time if worker else None,
            "tagger": worker_value.get("tagger"),
        },
        "counts": counts,
        "needsReview": review,
        "doneToday": jobs.count_done_since(
            now - timedelta(days=1),
            [model.Job.KIND_AUTOTAG, model.Job.KIND_SAUCENAO],
        ),
        "saucenao": _saucenao_status(now),
    }


# the kinds the Auto-tagging and Import pages show; any other (or no kind
# filter) is the Maintenance section's and needs maintenance:manage
OPEN_KINDS = {
    model.Job.KIND_AUTOTAG,
    model.Job.KIND_SAUCENAO,
    model.Job.KIND_IMPORT,
}


def _kinds(ctx: rest.Context) -> List[str]:
    """The optional kind filter, e.g. kind=autotag,saucenao."""
    kinds = ctx.get_param_as_string_list("kind", default=[])
    if not set(kinds) <= set(jobs.KINDS):
        raise errors.ValidationError(
            "Kind must be some of: %s." % ", ".join(jobs.KINDS)
        )
    if not kinds or not set(kinds) <= OPEN_KINDS:
        auth.verify_privilege(ctx.user, "maintenance:manage")
    return kinds


@rest.routes.get("/jobs/?")
def get_jobs(ctx: rest.Context, _params: Dict[str, str] = {}) -> rest.Response:
    auth.verify_privilege(ctx.user, "jobs:list")
    statuses = ctx.get_param_as_string_list(
        "status", default=list(jobs.PENDING)
    )
    if not set(statuses) <= set(jobs.STATUSES):
        raise errors.ValidationError(
            "Status must be some of: %s." % ", ".join(jobs.STATUSES)
        )
    kinds = _kinds(ctx)
    offset = max(0, ctx.get_param_as_int("offset", default=0))
    limit = max(1, min(100, ctx.get_param_as_int("limit", default=50)))
    results, total = jobs.list_jobs(statuses, offset, limit, kinds)
    return {
        "query": ",".join(statuses),
        "offset": offset,
        "limit": limit,
        "total": total,
        "results": [jobs.serialize_job(job, ctx.user) for job in results],
    }


@rest.routes.post("/job/(?P<job_id>[0-9]+)/retry/?")
def retry_job(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "jobs:manage")
    job = jobs.get_job_by_id(int(params["job_id"]))
    jobs.retry(job)
    ctx.session.commit()
    return jobs.serialize_job(job, ctx.user)


@rest.routes.delete("/job/(?P<job_id>[0-9]+)/?")
def cancel_job(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "jobs:manage")
    job = jobs.get_job_by_id(int(params["job_id"]))
    jobs.cancel(job)
    ctx.session.commit()
    return jobs.serialize_job(job, ctx.user)


@rest.routes.post("/jobs/retry-failed/?")
def retry_failed_jobs(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "jobs:manage")
    count = jobs.retry_failed(_kinds(ctx))
    ctx.session.commit()
    return {"retried": count}


@rest.routes.delete("/jobs/failed/?")
def clear_failed_jobs(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Delete failed jobs for good (the Maintenance section's Clear)."""
    auth.verify_privilege(ctx.user, "jobs:manage")
    count = jobs.clear_failed(_kinds(ctx))
    ctx.session.commit()
    return {"cleared": count}
