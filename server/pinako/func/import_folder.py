"""The watched import folder.

The worker looks at a mounted folder (import_folder.path) every few
seconds. A file whose size and modification time stopped changing is
queued as an import job; the job adds it as an item in the Inbox, checks
that the stored file matches, then deletes the source. A file that can't
be imported moves to the failed/ subfolder with a note next to it.
"""

import logging
import os
import shutil
import time
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional, Set, Tuple

import sqlalchemy as sa

from pinako import config, db, errors, model
from pinako.func import (
    autotag,
    cache,
    files,
    items,
    jobs,
    mime,
    snapshots,
    util,
)

logger = logging.getLogger(__name__)

SOURCE = "folder"
STATE_KEY = "import_folder"
SCAN_REQUEST_KEY = "import_scan"
NOTE_SUFFIX = ".error.txt"
# imports run before auto-tagging so the Inbox fills up quickly
PRIORITY = 10
DEFAULTS = {
    "enabled": True,
    "path": "/import",
    "failed_dir": "failed",
    "poll_seconds": 15,
    "settle_seconds": 5,
    "user": "",
    "similar": "import",
    "autotag": False,
    "saucenao": True,
}
# partial downloads and editor/OS leftovers
_SKIP_SUFFIXES = (
    ".part",
    ".partial",
    ".crdownload",
    ".download",
    ".tmp",
    ".temp",
    NOTE_SUFFIX,
)
_SKIP_NAMES = {"thumbs.db", "desktop.ini"}


class ImportFailure(Exception):
    """An import that can't succeed as is; the file goes to failed/."""


def get_config() -> Dict[str, Any]:
    ret = dict(DEFAULTS)
    ret.update(config.config.get("import_folder") or {})
    if ret["similar"] not in ("import", "fail"):
        ret["similar"] = "import"
    return ret


def _root(cfg: Dict[str, Any]) -> str:
    return str(cfg["path"])


def _failed_root(cfg: Dict[str, Any]) -> str:
    return os.path.join(_root(cfg), str(cfg["failed_dir"]))


def _norm(rel: str) -> str:
    return rel.replace(os.sep, "/")


def _safe_join(root: str, rel: str) -> str:
    """root/rel, refusing anything that would leave root."""
    full = os.path.normpath(os.path.join(root, rel))
    if os.path.commonpath([os.path.abspath(root), os.path.abspath(full)]) != (
        os.path.abspath(root)
    ):
        raise ImportFailure("Bad file path: %r." % rel)
    return full


def is_candidate(name: str) -> bool:
    lower = name.lower()
    if lower.startswith(".") or lower.startswith("~$"):
        return False
    if lower in _SKIP_NAMES:
        return False
    return not lower.endswith(_SKIP_SUFFIXES)


def list_files(cfg: Dict[str, Any]) -> Dict[str, Tuple[int, float]]:
    """{relative path: (size, mtime)} of every file waiting in the folder."""
    root = _root(cfg)
    failed = os.path.abspath(_failed_root(cfg))
    ret = {}  # type: Dict[str, Tuple[int, float]]
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(
            d
            for d in dirnames
            if not d.startswith(".")
            and os.path.abspath(os.path.join(dirpath, d)) != failed
        )
        for name in sorted(filenames):
            if not is_candidate(name):
                continue
            full = os.path.join(dirpath, name)
            try:
                stat = os.stat(full)
            except OSError:
                continue
            ret[_norm(os.path.relpath(full, root))] = (
                stat.st_size,
                stat.st_mtime,
            )
    return ret


@dataclass
class Scanner:
    """Remembers sizes between scans to tell finished files from copies."""

    seen: Dict[str, Tuple[int, float]] = field(default_factory=dict)

    def scan(
        self, cfg: Dict[str, Any], now: Optional[float] = None
    ) -> Tuple[List[str], List[str]]:
        """(files ready to import, files still being written)."""
        now = now if now is not None else time.time()
        current = list_files(cfg)
        ready, settling = [], []
        for rel, stat in current.items():
            size, mtime = stat
            stable = self.seen.get(rel) == stat
            old_enough = now - mtime >= float(cfg["settle_seconds"])
            if stable and old_enough and size > 0:
                ready.append(rel)
            else:
                settling.append(rel)
        self.seen = current
        return ready, settling


def _pending_paths() -> Set[str]:
    rows = (
        db.session.query(model.Job.payload)
        .filter(model.Job.kind == model.Job.KIND_IMPORT)
        .filter(model.Job.status.in_(jobs.PENDING))
        .all()
    )
    return {
        (payload or {}).get("path")
        for (payload,) in rows
        if (payload or {}).get("source") == SOURCE
    }


def enqueue(paths: List[str]) -> List[model.Job]:
    """Queue imports for these files, skipping ones already queued."""
    pending = _pending_paths()
    queued = []
    for rel in paths:
        if rel in pending:
            continue
        queued.append(
            jobs.enqueue(
                model.Job.KIND_IMPORT,
                None,
                None,
                payload={"source": SOURCE, "path": rel},
                priority=PRIORITY,
            )
        )
    return queued


def query_jobs() -> Any:
    return db.session.query(model.Job).filter(
        model.Job.kind == model.Job.KIND_IMPORT
    )


def forget_removed_failures(cfg: Dict[str, Any]) -> int:
    """Failed imports whose file was deleted from failed/ by hand."""
    count = 0
    for job in query_jobs().filter(
        model.Job.status == model.Job.STATUS_FAILED
    ):
        failed_rel = (job.result or {}).get("failed")
        if not failed_rel:
            continue
        try:
            gone = not os.path.exists(_safe_join(_root(cfg), failed_rel))
        except ImportFailure:
            gone = True
        if gone:
            job.status = model.Job.STATUS_CANCELLED
            job.result = dict(job.result or {}, removed=True)
            count += 1
    return count


def _can_upload(user: model.User) -> bool:
    from pinako.func import auth

    if "uploads:create" not in (config.config.get("privileges") or {}):
        return True
    return auth.has_privilege(user, "uploads:create")


def get_import_user(cfg: Dict[str, Any]) -> Optional[model.User]:
    """The configured user, or else the first administrator.

    A configured user who is gone or can no longer upload falls back too.
    """
    if cfg.get("user"):
        user = (
            db.session.query(model.User)
            .filter(sa.func.lower(model.User.name) == str(cfg["user"]).lower())
            .one_or_none()
        )
        if user and _can_upload(user):
            return user
        logger.warning("Import user %r not found or can't upload", cfg["user"])
    return (
        db.session.query(model.User)
        .filter(model.User.rank == model.User.RANK_ADMINISTRATOR)
        .order_by(model.User.user_id)
        .first()
    )


def _write_note(path: str, rel: str, error: str) -> None:
    with open(path + NOTE_SUFFIX, "w", encoding="utf-8") as handle:
        handle.write(
            "Pinako could not import %s\n%s UTC\n\n%s\n\n"
            "Fix the problem and use Retry on the Import folder page, or "
            "move the file back into the import folder yourself.\n"
            % (rel, util.utcnow().strftime("%Y-%m-%d %H:%M"), error)
        )


def move_to_failed(cfg: Dict[str, Any], rel: str, error: str) -> str:
    """Move a file into failed/ (same subfolders) with a note."""
    root = _root(cfg)
    target_rel = _norm(os.path.join(str(cfg["failed_dir"]), rel))
    source = _safe_join(root, rel)
    target = _safe_join(root, target_rel)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    if os.path.exists(target):
        stem, ext = os.path.splitext(target)
        target = "%s-%s%s" % (
            stem,
            util.utcnow().strftime("%Y%m%d%H%M%S"),
            ext,
        )
        target_rel = _norm(os.path.relpath(target, root))
    shutil.move(source, target)
    _write_note(target, rel, error)
    return target_rel


def restore_from_failed(cfg: Dict[str, Any], job: model.Job) -> bool:
    """On retry: put the file back where it was. False if it's gone."""
    root = _root(cfg)
    rel = job.payload["path"]
    failed_rel = (job.result or {}).get("failed")
    if not failed_rel:
        return False
    failed = _safe_join(root, failed_rel)
    if not os.path.exists(failed):
        return False
    target = _safe_join(root, rel)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    shutil.move(failed, target)
    try:
        os.remove(failed + NOTE_SUFFIX)
    except OSError:
        pass
    return True


def _similar(content: bytes) -> List[Dict[str, Any]]:
    try:
        found = items.search_by_image(content)
    except (errors.ThirdPartyError, errors.ProcessingError, ValueError):
        return []
    return [
        {"item": item.item_id, "distance": round(distance, 3)}
        for distance, item in sorted(found, key=lambda x: x[0])
        if item is not None and not item.trashed_time
    ][:5]


def _describe(ex: Exception, content: bytes) -> str:
    if isinstance(ex, items.InvalidItemContentError):
        if str(ex).startswith("Unhandled file type"):
            return "Not a supported image (%s)." % mime.get_mime_type(content)
        return str(ex)
    if isinstance(ex, ImportFailure):
        return str(ex)
    return "%s: %s" % (type(ex).__name__, ex)


def run_import(job: model.Job) -> None:
    """Import one file. Commits; deletes the source only after a commit."""
    cfg = get_config()
    root = _root(cfg)
    rel = (job.payload or {}).get("path") or ""
    full = _safe_join(root, rel)
    if not os.path.exists(full) and not restore_from_failed(cfg, job):
        jobs.finish(job, {"file": rel, "skipped": "The file is gone."})
        db.session.commit()
        return

    try:
        with open(full, "rb") as handle:
            content = handle.read()
    except OSError as ex:
        # e.g. still locked by the program writing it: try again later
        jobs.fail(job, "Can't read the file: %s" % ex)
        db.session.commit()
        return

    written = []  # type: List[str]
    savepoint = None
    try:
        existing = items.search_by_image_exact(content)
        if existing:
            if existing.trashed_time:
                raise ImportFailure(
                    "Same file as item #%d, which is in the Trash. Restore "
                    "it, or delete it for good, then retry." % existing.item_id
                )
            job.item_id = existing.item_id
            jobs.finish(job, {"file": rel, "duplicate": existing.item_id})
            db.session.commit()
            _remove_source(full)
            return

        similar = _similar(content)
        if similar and cfg["similar"] == "fail":
            raise ImportFailure(
                "Looks like item #%d. Import it from the Upload page if "
                "you want both." % similar[0]["item"]
            )

        user = get_import_user(cfg)
        # a failure from here on undoes only the new item, not the job
        savepoint = db.session.begin_nested()
        item, new_tags = items.create_item(content, [], user)
        items.update_item_name(item, items.name_from_file_name(rel))
        db.session.flush()
        stored_path = items.get_item_content_path(item)
        written = [
            stored_path,
            items.get_item_preview_path(item),
            items.get_item_thumbnail_path(item),
            items.get_item_large_thumbnail_path(item),
            items.get_item_thumbnail_backup_path(item),
        ]
        snapshots.create(item, user)
        for tag in new_tags:
            snapshots.create(tag, user)
        stored = files.get(stored_path)
        if not stored or util.get_sha1(stored) != util.get_sha1(content):
            raise ImportFailure("The stored copy doesn't match the file.")
        if cfg["autotag"]:
            autotag.queue_item(
                item, user, tagger=True, saucenao=bool(cfg["saucenao"])
            )
        savepoint.commit()
        savepoint = None
        cache.bump_shared_version()
        job.item_id = item.item_id
        result = {"file": rel, "item": item.item_id}  # type: Dict[str, Any]
        if similar:
            result["similar"] = similar
        jobs.finish(job, result)
        db.session.commit()
    except Exception as ex:  # noqa: BLE001
        if savepoint is not None and savepoint.is_active:
            savepoint.rollback()
        # the item was rolled back, so its files are orphans
        for path in written:
            files.delete(path)
        error = _describe(ex, content)
        if not isinstance(ex, (ImportFailure, items.InvalidItemContentError)):
            logger.exception("Import of %s failed", rel)
        failed_rel = move_to_failed(cfg, rel, error)
        jobs.fail(job, error, retry=False)
        job.result = {"file": rel, "failed": failed_rel}
        db.session.commit()
        return

    _remove_source(full)


def _remove_source(full: str) -> None:
    try:
        os.remove(full)
    except OSError as ex:
        logger.warning("Imported, but couldn't delete %s: %s", full, ex)


def request_scan() -> None:
    autotag.set_state(
        SCAN_REQUEST_KEY, {"requested": util.utcnow().isoformat()}
    )


def take_scan_request() -> bool:
    state = autotag.get_state(SCAN_REQUEST_KEY)
    if not state or not (state.value or {}).get("requested"):
        return False
    state.value = {}
    return True


def get_counts(since: datetime) -> Dict[str, int]:
    rows = (
        db.session.query(model.Job.status, sa.func.count(model.Job.job_id))
        .filter(model.Job.kind == model.Job.KIND_IMPORT)
        .filter(
            sa.or_(
                model.Job.status != model.Job.STATUS_DONE,
                model.Job.finish_time >= since,
            )
        )
        .group_by(model.Job.status)
        .all()
    )
    ret = {status: count for status, count in rows}
    done_today = query_jobs().filter(
        model.Job.status == model.Job.STATUS_DONE,
        model.Job.finish_time >= since,
    )
    duplicates = sum(
        1 for job in done_today if (job.result or {}).get("duplicate")
    )
    return {
        "queued": ret.get(model.Job.STATUS_QUEUED, 0),
        "running": ret.get(model.Job.STATUS_RUNNING, 0),
        "failed": ret.get(model.Job.STATUS_FAILED, 0),
        "doneToday": ret.get(model.Job.STATUS_DONE, 0) - duplicates,
        "duplicatesToday": duplicates,
    }
