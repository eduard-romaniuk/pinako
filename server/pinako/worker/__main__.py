"""The Pinako worker: runs queued jobs (imports, auto-tagging, SauceNAO,
thumbnails, backups).

Run with `python3 -m pinako.worker`. It shares the database and the
data folder with the API server.
"""

import logging
import os
import signal
import threading
import time
from typing import Any, Optional

import coloredlogs

from pinako import config, db, model
from pinako.func import (
    autotag,
    backups,
    cache,
    import_folder,
    items,
    jobs,
    maintenance,
    server_settings,
    snapshots,
    user_tokens,
    util,
)
from pinako.worker import saucenao
from pinako.worker.tagger import Tagger, get_status

logger = logging.getLogger("pinako.worker")
HEARTBEAT_EVERY = 10
IDLE_SLEEP = 2
_stopping = False


def _stop(*_args: Any) -> None:
    global _stopping
    _stopping = True


def _load_item(job: model.Job) -> Optional[model.Item]:
    item = items.try_get_item_by_id(job.item_id) if job.item_id else None
    if item is None or item.trashed_time:
        return None
    return item


def _read_content(item: model.Item) -> bytes:
    content = items.get_item_image_content(item)
    if not content:
        if not item.has_preview:
            raise IOError("The item has no image to look at.")
        raise IOError("The item's file is missing.")
    return content


def _save(item: model.Item, job: model.Job, changed: bool) -> None:
    if not changed:
        return
    autotag.touch_item(item)
    cache.bump_shared_version()
    db.session.flush()
    snapshots.modify(item, job.user)


def run_tagger(tagger: Tagger, job: model.Job) -> None:
    item = _load_item(job)
    if item is None:
        jobs.finish(job, {"skipped": "Item is gone or in the Trash."})
        return
    suggestions = tagger.predict(_read_content(item))
    summary = autotag.apply_suggestions(
        item, suggestions, model.ItemTag.SOURCE_TAGGER
    )
    _save(item, job, any(summary.values()))
    jobs.finish(job, summary)


def run_saucenao(job: model.Job, quota: saucenao.Quota) -> None:
    cfg = autotag.saucenao_config()
    if not autotag.saucenao_enabled():
        jobs.finish(job, {"skipped": "SauceNAO is turned off."})
        return
    item = _load_item(job)
    if item is None:
        jobs.finish(job, {"skipped": "Item is gone or in the Trash."})
        return
    now = util.utcnow()
    until, reason = quota.next_allowed(now)
    if until:
        jobs.defer(job, until, reason)
        return
    image = saucenao.prepare_image(_read_content(item))
    try:
        response = saucenao.search(cfg, image)
    except saucenao.QuotaExceeded as ex:
        quota.record(
            now, blocked_until=ex.until, reason=ex.reason, counted=False
        )
        jobs.defer(job, ex.until, ex.reason)
        return
    except saucenao.LookupError_ as ex:
        quota.record(now, error=str(ex), counted=False)
        jobs.fail(job, str(ex), retry=ex.retry)
        return
    header = response.get("header") or {}
    quota.record(now, header=header)
    status = int(header.get("status") or 0)
    if status < 0:
        jobs.fail(
            job,
            header.get("message") or "SauceNAO refused the image.",
            retry=False,
        )
        return
    if status > 0 and not response.get("results"):
        jobs.fail(job, header.get("message") or "SauceNAO had a problem.")
        return
    match = saucenao.best_match(response, float(cfg.get("min_similarity", 80)))
    if match is None:
        best = max(
            [
                float((r.get("header") or {}).get("similarity") or 0)
                for r in response.get("results") or []
            ]
            or [0]
        )
        jobs.finish(job, {"match": None, "bestSimilarity": best})
        return
    saucenao.add_danbooru_tags(cfg, match)
    summary = autotag.apply_suggestions(
        item, match.suggestions, model.ItemTag.SOURCE_SAUCENAO
    )
    source_changed = items.add_item_sources(item, match.urls)
    _save(item, job, source_changed or any(summary.values()))
    jobs.finish(
        job,
        {
            **summary,
            "match": match.index,
            "similarity": match.similarity,
            "urls": match.urls,
        },
    )


def run_thumbnail(job: model.Job) -> None:
    """Rebuild an item's thumbnail, e.g. after the thumbnail format changed.

    Items in the Trash get one too, since the Trash shows them.
    """
    item = items.try_get_item_by_id(job.item_id) if job.item_id else None
    if item is None:
        jobs.finish(job, {"skipped": "Item is gone."})
        return
    items.generate_item_thumbnail(item)
    jobs.finish(job)


def _heartbeat(tagger: Tagger) -> None:
    autotag.set_state(
        "worker", {"tagger": get_status(tagger), "pid": os.getpid()}
    )
    db.session.commit()


def _run_one(tagger: Tagger, quota: saucenao.Quota) -> bool:
    """Run one job; False when there was nothing to do."""
    kinds = [model.Job.KIND_IMPORT]
    if tagger.ready:
        kinds.append(model.Job.KIND_AUTOTAG)
    kinds.append(model.Job.KIND_SAUCENAO)
    kinds.append(model.Job.KIND_THUMBNAIL)
    kinds.append(model.Job.KIND_DISK_USAGE)
    job = jobs.claim(kinds)
    if job is None:
        db.session.rollback()
        return False
    db.session.commit()
    job_id = job.job_id
    try:
        if job.kind == model.Job.KIND_IMPORT:
            import_folder.run_import(job)
        elif job.kind == model.Job.KIND_AUTOTAG:
            run_tagger(tagger, job)
        elif job.kind == model.Job.KIND_THUMBNAIL:
            run_thumbnail(job)
        elif job.kind == model.Job.KIND_DISK_USAGE:
            maintenance.run_disk_usage(job)
        else:
            run_saucenao(job, quota)
        db.session.commit()
    except Exception as ex:  # noqa: BLE001
        logger.exception("Job %d failed", job_id)
        db.session.rollback()
        job = db.session.get(model.Job, job_id)
        if job is not None:
            jobs.fail(job, "%s: %s" % (type(ex).__name__, ex))
            db.session.commit()
    return True


class FolderWatcher:
    """Looks at the import folder every poll_seconds, or when asked."""

    def __init__(self) -> None:
        self.scanner = import_folder.Scanner()
        self.last_scan = 0.0

    def tick(self) -> None:
        cfg = import_folder.get_config()
        asked = import_folder.take_scan_request()
        due = time.time() - self.last_scan >= float(cfg["poll_seconds"])
        if not (asked or due):
            return
        self.last_scan = time.time()
        value = {
            "enabled": bool(cfg["enabled"]),
            "path": str(cfg["path"]),
            "lastScan": util.utcnow().isoformat(),
            "settling": [],
            "error": None,
        }  # type: Dict[str, Any]
        previous = autotag.get_state(import_folder.STATE_KEY)
        if not cfg["enabled"]:
            value["error"] = "disabled"
        elif not os.path.isdir(str(cfg["path"])):
            value["error"] = "missing"
        else:
            try:
                ready, settling = self.scanner.scan(cfg)
                import_folder.enqueue(ready)
                import_folder.forget_removed_failures(cfg)
                value["settling"] = settling[:50]
                value["settlingCount"] = len(settling)
            except OSError as ex:
                logger.warning("Can't read the import folder: %s", ex)
                value["error"] = str(ex)
        if value["error"]:
            # since when, for the Maintenance section's notices
            old = previous.value if previous else {}
            value["errorSince"] = (
                old.get("errorSince")
                if old.get("error") == value["error"]
                else None
            ) or value["lastScan"]
        autotag.set_state(import_folder.STATE_KEY, value)
        db.session.commit()


class BackupRunner:
    """Runs backups in a thread of their own, one at a time, so the other
    jobs keep going while a long copy runs; looks at the schedule once a
    minute and at the folder every 10 minutes."""

    def __init__(self) -> None:
        self.thread = None  # type: Optional[threading.Thread]
        self.last_schedule = 0.0
        self.last_folder = 0.0

    def tick(self) -> None:
        if time.time() - self.last_folder >= 600:
            self.last_folder = time.time()
            backups.refresh_folder()
            db.session.commit()
        if self.thread and self.thread.is_alive():
            return
        if time.time() - self.last_schedule >= 60:
            self.last_schedule = time.time()
            backups.queue_if_due()
            db.session.commit()
        job = jobs.claim([model.Job.KIND_BACKUP])
        if not job:
            return
        db.session.commit()
        self.thread = threading.Thread(
            target=self._run, args=(job.job_id,), name="backup", daemon=True
        )
        self.thread.start()

    @staticmethod
    def _run(job_id: int) -> None:
        # db.session is per thread
        try:
            job = db.session.get(model.Job, job_id)
            if job:
                backups.run(job)
        except Exception:  # noqa: BLE001
            logger.exception("Backup error")
            db.session.rollback()
            job = db.session.get(model.Job, job_id)
            if job and job.status == model.Job.STATUS_RUNNING:
                jobs.fail(job, "The backup stopped on an error.", retry=False)
                db.session.commit()
        finally:
            db.session.remove()


def main() -> None:
    coloredlogs.install(fmt="[%(asctime)-15s] %(name)s %(message)s")
    logging.getLogger("pinako").setLevel(logging.INFO)
    signal.signal(signal.SIGTERM, _stop)
    signal.signal(signal.SIGINT, _stop)

    jobs.requeue_running()
    db.session.commit()
    tagger = Tagger(config.config.get("autotag") or {})
    tagger.start()
    # reads its limits fresh, so Settings changes apply without a restart
    quota = saucenao.Quota()
    watcher = FolderWatcher()
    backup_runner = BackupRunner()
    logger.info("Worker started")
    last_beat = 0.0
    last_recover = time.time()
    while not _stopping:
        try:
            if time.time() - last_beat >= HEARTBEAT_EVERY:
                _heartbeat(tagger)
                last_beat = time.time()
            if time.time() - last_recover >= 600:
                jobs.recover_stale()
                # sign-ins nobody used for sign_in_days end
                user_tokens.delete_stale_tokens()
                # the Maintenance section's disk space, once a day
                maintenance.queue_recount_if_due()
                db.session.commit()
                last_recover = time.time()
            server_settings.sync()
            watcher.tick()
            backup_runner.tick()
            busy = _run_one(tagger, quota)
        except Exception:  # noqa: BLE001
            logger.exception("Worker loop error")
            db.session.rollback()
            busy = False
        finally:
            db.session.remove()
        if not busy:
            time.sleep(IDLE_SLEEP)
    logger.info("Worker stopped")


if __name__ == "__main__":
    main()
