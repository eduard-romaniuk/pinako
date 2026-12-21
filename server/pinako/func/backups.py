"""Automatic backups into the backup folder.

The worker makes them (job kind backup) in a thread of its own, so imports
and tagging keep going during a long first copy. One backup:

1. checks the folder (see check_folder: a disk that isn't plugged in must
   never be filled up through its empty mount point),
2. exports the database with pg_dump into database/,
3. copies new and changed files from the data folder into files/,
4. copies config.yaml and gallery-dl's config.json into config/,
5. writes the list of data files next to the export, deletes database
   copies the keep settings no longer cover, and deletes files in files/
   that no kept copy lists.

The order makes every item in an export have its file. The API only reads
what the worker stores in worker_state.
"""

import logging
import os
import re
import shutil
import subprocess
import time
import uuid
from datetime import date, datetime, timedelta, timezone, tzinfo
from typing import Any, Callable, Dict, List, Optional, Set, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from sqlalchemy.engine import make_url

from pinako import config, db, errors, model
from pinako.func import autotag, jobs, util

logger = logging.getLogger(__name__)

STATE_KEY = "backup"
MARKER = ".pinako-backup"
DATABASE_DIR = "database"
FILES_DIR = "files"
CONFIG_DIR = "config"
PART = ".part"
# after a failed backup the worker tries again this long after
RETRY_AFTER = timedelta(minutes=30)
# what docker-compose.yml mounts when MOUNT_BACKUP isn't set
DEFAULT_HOST_PATH = "./backups"
# data folder parts that are not worth a copy
SKIP_DIRS = ("temporary-uploads",)
# a manual backup runs before other waiting work
MANUAL_PRIORITY = 10
PROGRESS_EVERY = 2.0  # seconds
DUMP_TIMEOUT = 6 * 3600  # seconds

_NAME = re.compile(r"^pinako-(\d{8}-\d{6})\.dump$")
SLOTS = ("daily", "weekly", "monthly")


class BackupError(errors.ProcessingError):
    pass


class BackupRunningError(errors.ValidationError):
    pass


class Cancelled(Exception):
    pass


# --- settings ----------------------------------------------------------------


def get_config() -> Dict[str, Any]:
    cfg = dict(config.config.get("backup") or {})
    schedule = dict(cfg.get("schedule") or {})
    keep = dict(cfg.get("keep") or {})
    return {
        "dir": cfg.get("dir") or "/backup",
        "enabled": bool(cfg.get("enabled")),
        "schedule": {
            "every": schedule.get("every") or "day",
            "weekday": int(schedule.get("weekday") or 0),
            "time": str(schedule.get("time") or "03:00"),
            "time_zone": schedule.get("time_zone") or "UTC",
        },
        "keep": {
            "daily": int(keep.get("daily", 7)),
            "weekly": int(keep.get("weekly", 4)),
            "monthly": int(keep.get("monthly", 6)),
        },
        "copy_files": bool(cfg.get("copy_files", True)),
    }


def get_zone(name: str) -> tzinfo:
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return timezone.utc


def _to_utc(local: datetime, zone: tzinfo) -> datetime:
    return (
        local.replace(tzinfo=zone)
        .astimezone(timezone.utc)
        .replace(tzinfo=None)
    )


def _to_local(utc: datetime, zone: tzinfo) -> datetime:
    return (
        utc.replace(tzinfo=timezone.utc).astimezone(zone).replace(tzinfo=None)
    )


def slots_around(
    schedule: Dict[str, Any], now: datetime
) -> Tuple[datetime, datetime]:
    """The last scheduled time at or before now and the next one after it,
    both in UTC (naive, like the rest of the database)."""
    zone = get_zone(schedule["time_zone"])
    local = _to_local(now, zone)
    hour, minute = (int(x) for x in schedule["time"].split(":"))
    last = local.replace(hour=hour, minute=minute, second=0, microsecond=0)
    if schedule["every"] == "week":
        period = timedelta(days=7)
        last -= timedelta(days=(last.weekday() - schedule["weekday"]) % 7)
    else:
        period = timedelta(days=1)
    if last > local:
        last -= period
    return _to_utc(last, zone), _to_utc(last + period, zone)


# --- which database copies to keep -------------------------------------------


def _bucket(slot: str, day: date) -> Any:
    if slot == "daily":
        return day
    if slot == "weekly":
        return tuple(day.isocalendar())[:2]
    return (day.year, day.month)


def pick_slots(
    times: List[datetime], keep: Dict[str, int], zone: tzinfo
) -> Dict[datetime, List[str]]:
    """For each copy (UTC time) that stays, which slots keep it.

    A slot keeps the newest copy of each of its last N days, weeks or
    months. The newest copy always stays."""
    ret = {}  # type: Dict[datetime, List[str]]
    newest_first = sorted(set(times), reverse=True)
    for slot in SLOTS:
        seen = set()  # type: Set[Any]
        for when in newest_first:
            bucket = _bucket(slot, _to_local(when, zone).date())
            if bucket in seen:
                continue
            if len(seen) >= keep.get(slot, 0):
                break
            seen.add(bucket)
            ret.setdefault(when, []).append(slot)
    if newest_first and newest_first[0] not in ret:
        ret[newest_first[0]] = []
    return ret


# --- the backup folder -------------------------------------------------------


def dump_name(when: datetime) -> str:
    return "pinako-%s.dump" % when.strftime("%Y%m%d-%H%M%S")


def parse_dump_name(name: str) -> Optional[datetime]:
    match = _NAME.match(name)
    if not match:
        return None
    return datetime.strptime(match.group(1), "%Y%m%d-%H%M%S")


def list_copies(backup_dir: str) -> List[Dict[str, Any]]:
    """The database copies in the folder, newest first."""
    folder = os.path.join(backup_dir, DATABASE_DIR)
    ret = []
    try:
        names = os.listdir(folder)
    except OSError:
        return []
    for name in names:
        when = parse_dump_name(name)
        if when is None:
            continue
        try:
            size = os.path.getsize(os.path.join(folder, name))
        except OSError:
            continue
        ret.append(
            {
                "name": name,
                "time": when.isoformat(),
                "size": size,
                "files": os.path.isfile(
                    os.path.join(folder, name + ".files.txt")
                ),
            }
        )
    ret.sort(key=lambda c: c["time"], reverse=True)
    return ret


def host_path() -> str:
    """The folder's path on the host, as docker-compose.yml passes it."""
    return os.environ.get("BACKUP_HOST_PATH") or get_config()["dir"]


def _docker_desktop() -> bool:
    """Docker Desktop shares host drives through one file system, so device
    numbers say nothing about the disks behind them."""
    try:
        with open("/proc/version") as handle:
            version = handle.read().lower()
    except OSError:
        return False
    return "microsoft" in version or "linuxkit" in version


def same_disk(data_dir: str, backup_dir: str) -> bool:
    if _docker_desktop():
        return False
    try:
        return os.stat(data_dir).st_dev == os.stat(backup_dir).st_dev
    except OSError:
        return False


def check_folder(backup_dir: str, state: Dict[str, Any], manual: bool) -> None:
    """Raise BackupError when the folder can't take a backup.

    The first backup leaves a marker file. Once a backup was made, a folder
    without the marker is most likely an empty mount point (a USB disk
    that isn't plugged in), so a scheduled backup refuses to write there.
    Back up now starts over in such a folder: someone is there to look."""
    if not os.path.isdir(backup_dir):
        raise BackupError(
            "The backup folder %s can't be reached." % host_path()
        )
    marker = os.path.join(backup_dir, MARKER)
    if not os.path.isfile(marker) and state.get("folderId") and not manual:
        raise BackupError(
            "The backup folder %s doesn't hold Pinako's backups any more "
            "(is the disk plugged in?). If you emptied it on purpose, "
            "press Back up now to start over there." % host_path()
        )
    try:
        if os.path.isfile(marker):
            with open(marker) as handle:
                folder_id = handle.read().strip()
        else:
            folder_id = state.get("folderId") or uuid.uuid4().hex
            with open(marker, "w") as handle:
                handle.write(folder_id + "\n")
        probe = os.path.join(backup_dir, ".write-test" + PART)
        with open(probe, "w") as handle:
            handle.write("ok")
        os.remove(probe)
    except OSError as ex:
        raise BackupError(
            "Can't write to the backup folder %s: %s"
            % (host_path(), ex.strerror or ex)
        ) from ex
    state["folderId"] = folder_id or state.get("folderId")


def folder_info(backup_dir: str) -> Dict[str, Any]:
    """Free space, the same-disk warning and the copies, for Settings."""
    info = {
        "hostPath": host_path(),
        "defaultPath": host_path().rstrip("/") == DEFAULT_HOST_PATH,
        "reachable": os.path.isdir(backup_dir),
        "free": None,
        "sameDisk": False,
        "checkedAt": util.utcnow().isoformat(),
    }  # type: Dict[str, Any]
    if info["reachable"]:
        try:
            info["free"] = shutil.disk_usage(backup_dir).free
        except OSError:
            pass
        info["sameDisk"] = same_disk(config.config["data_dir"], backup_dir)
    return info


# --- the steps ---------------------------------------------------------------


def run_pg_dump(path: str) -> None:
    """Export the database in pg_dump's custom format (pg_restore reads it)."""
    url = make_url(config.config["database"])
    env = dict(os.environ)
    if url.password:
        env["PGPASSWORD"] = str(url.password)
    command = ["pg_dump", "--format=custom", "--file", path]
    if url.host:
        command += ["--host", url.host]
    if url.port:
        command += ["--port", str(url.port)]
    if url.username:
        command += ["--username", url.username]
    command += ["--dbname", url.database or ""]
    try:
        result = subprocess.run(
            command,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            timeout=DUMP_TIMEOUT,
        )
    except FileNotFoundError as ex:
        raise BackupError(
            "pg_dump isn't installed in the worker image."
        ) from ex
    except subprocess.TimeoutExpired as ex:
        raise BackupError("The database export took too long.") from ex
    if result.returncode != 0:
        lines = result.stderr.decode("utf-8", "replace").strip().splitlines()
        raise BackupError(
            "The database export failed: %s"
            % (lines[-1] if lines else "exit code %d" % result.returncode)
        )


def scan_data(data_dir: str) -> Dict[str, Tuple[int, int]]:
    """{relative path: (size, whole-second mtime)} of the data folder."""
    ret = {}  # type: Dict[str, Tuple[int, int]]
    data_dir = os.path.abspath(data_dir)
    for dirpath, dirnames, filenames in os.walk(data_dir):
        rel_dir = os.path.relpath(dirpath, data_dir)
        if rel_dir == ".":
            dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
            rel_dir = ""
        for name in filenames:
            try:
                st = os.stat(os.path.join(dirpath, name))
            except OSError:
                continue  # deleted meanwhile
            rel = os.path.join(rel_dir, name).replace(os.sep, "/")
            ret[rel] = (st.st_size, int(st.st_mtime))
    return ret


def files_to_copy(
    data: Dict[str, Tuple[int, int]], files_dir: str
) -> List[str]:
    """Paths that are new or changed since they were last copied."""
    ret = []
    for rel, (size, mtime) in data.items():
        try:
            st = os.stat(os.path.join(files_dir, rel))
        except OSError:
            ret.append(rel)
            continue
        if st.st_size != size or int(st.st_mtime) != mtime:
            ret.append(rel)
    return sorted(ret)


def copy_file(src: str, dest: str) -> None:
    """Copy under a temporary name first, so a cut-off copy never looks
    like a finished file."""
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    shutil.copy2(src, dest + PART)
    os.replace(dest + PART, dest)


def _write_lines(path: str, lines: List[str]) -> None:
    with open(path + PART, "w", encoding="utf-8") as handle:
        for line in lines:
            handle.write(line + "\n")
    os.replace(path + PART, path)


def _read_lines(path: str) -> Set[str]:
    with open(path, encoding="utf-8") as handle:
        return {line.rstrip("\n") for line in handle if line.strip()}


def _copy_config(backup_dir: str) -> None:
    folder = os.path.join(backup_dir, CONFIG_DIR)
    os.makedirs(folder, exist_ok=True)
    sources = [
        (os.path.abspath("config.yaml"), "config.yaml"),
        (
            os.path.join(
                (config.config.get("gallery_dl") or {}).get("dir")
                or "/gallery-dl",
                "config.json",
            ),
            "gallery-dl-config.json",
        ),
    ]
    for src, name in sources:
        if os.path.isfile(src):
            copy_file(src, os.path.join(folder, name))


def prune(
    backup_dir: str, keep: Dict[str, int], zone: tzinfo, prune_files: bool
) -> Tuple[int, int]:
    """Delete database copies no slot keeps, then files no kept copy lists.
    Returns (copies deleted, files deleted)."""
    folder = os.path.join(backup_dir, DATABASE_DIR)
    copies = list_copies(backup_dir)
    kept = pick_slots(
        [datetime.fromisoformat(c["time"]) for c in copies], keep, zone
    )
    deleted_copies = 0
    for c in copies:
        if datetime.fromisoformat(c["time"]) in kept:
            continue
        for path in (c["name"], c["name"] + ".files.txt"):
            try:
                os.remove(os.path.join(folder, path))
            except FileNotFoundError:
                pass
        deleted_copies += 1
    deleted_files = 0
    remaining = [
        c for c in copies if datetime.fromisoformat(c["time"]) in kept
    ]
    # without every kept copy's list, any file might still be needed
    if (
        not prune_files
        or not remaining
        or not all(c["files"] for c in remaining)
    ):
        return deleted_copies, deleted_files
    needed = set()  # type: Set[str]
    for c in remaining:
        needed |= _read_lines(os.path.join(folder, c["name"] + ".files.txt"))
    files_dir = os.path.join(backup_dir, FILES_DIR)
    for dirpath, _dirnames, filenames in os.walk(files_dir, topdown=False):
        rel_dir = os.path.relpath(dirpath, files_dir)
        for name in filenames:
            rel = name if rel_dir == "." else os.path.join(rel_dir, name)
            rel = rel.replace(os.sep, "/")
            if rel in needed:
                continue
            try:
                os.remove(os.path.join(dirpath, name))
                deleted_files += 1
            except OSError:
                pass
        if dirpath != files_dir:
            try:
                os.rmdir(dirpath)  # only when empty
            except OSError:
                pass
    return deleted_copies, deleted_files


def _folder_size(backup_dir: str) -> int:
    total = 0
    for dirpath, _dirnames, filenames in os.walk(backup_dir):
        for name in filenames:
            try:
                total += os.path.getsize(os.path.join(dirpath, name))
            except OSError:
                pass
    return total


# --- state -------------------------------------------------------------------


def get_state() -> Dict[str, Any]:
    state = autotag.get_state(STATE_KEY)
    return dict(state.value) if state else {}


def _save_state(value: Dict[str, Any]) -> None:
    autotag.set_state(STATE_KEY, value)


def pending_job() -> Optional[model.Job]:
    return (
        db.session.query(model.Job)
        .filter(model.Job.kind == model.Job.KIND_BACKUP)
        .filter(model.Job.status.in_(jobs.PENDING))
        .order_by(model.Job.job_id)
        .first()
    )


def refresh_folder() -> None:
    """The worker's look at the folder between backups."""
    job = pending_job()
    if job and job.status == model.Job.STATUS_RUNNING:
        return
    cfg = get_config()
    state = get_state()
    info = folder_info(cfg["dir"])
    info["used"] = (state.get("folder") or {}).get("used")
    state["folder"] = info
    if info["reachable"]:
        state["copies"] = list_copies(cfg["dir"])
    _save_state(state)


# --- running -----------------------------------------------------------------


class Progress:
    """Stores the step and its progress on the job, every few seconds,
    and notices a cancel asked for through the API."""

    def __init__(self, job: model.Job, commit: Callable[[], None]) -> None:
        self.job = job
        self.commit = commit
        self.last = 0.0

    def __call__(
        self, step: str, done: int = 0, total: int = 0, force: bool = False
    ) -> None:
        now = time.monotonic()
        if not force and now - self.last < PROGRESS_EVERY:
            return
        self.last = now
        self.job.result = {"step": step, "done": done, "total": total}
        self.commit()
        payload = (
            db.session.query(model.Job.payload)
            .filter(model.Job.job_id == self.job.job_id)
            .scalar()
        )
        if (payload or {}).get("cancel"):
            raise Cancelled()


def _back_up(
    cfg: Dict[str, Any],
    state: Dict[str, Any],
    manual: bool,
    progress: Callable[..., None],
    started: datetime,
) -> Dict[str, Any]:
    backup_dir = cfg["dir"]
    data_dir = config.config["data_dir"]
    check_folder(backup_dir, state, manual)
    folder = os.path.join(backup_dir, DATABASE_DIR)
    os.makedirs(folder, exist_ok=True)

    # 1. the database
    progress("database", force=True)
    name = dump_name(started)
    target = os.path.join(folder, name)
    last_copy = next(iter(list_copies(backup_dir)), None)
    free = shutil.disk_usage(backup_dir).free
    if last_copy and last_copy["size"] * 1.2 > free:
        raise BackupError(_space_message(int(last_copy["size"] * 1.2), free))
    try:
        run_pg_dump(target + PART)
        os.replace(target + PART, target)
    except BaseException:
        _remove(target + PART)
        raise
    database_size = os.path.getsize(target)

    # 2. the files, listed after the export so each exported item has one
    result = {
        "databaseSize": database_size,
        "filesCopied": 0,
        "bytesCopied": 0,
        "copiesDeleted": 0,
        "filesDeleted": 0,
    }  # type: Dict[str, Any]
    try:
        data = scan_data(data_dir) if cfg["copy_files"] else {}
        if cfg["copy_files"]:
            files_dir = os.path.join(backup_dir, FILES_DIR)
            todo = files_to_copy(data, files_dir)
            needed = sum(data[rel][0] for rel in todo)
            free = shutil.disk_usage(backup_dir).free
            if needed > free:
                raise BackupError(_space_message(needed, free))
            progress("files", 0, len(todo), force=True)
            for i, rel in enumerate(todo):
                progress("files", i, len(todo))
                try:
                    copy_file(
                        os.path.join(data_dir, rel),
                        os.path.join(files_dir, rel),
                    )
                except FileNotFoundError:
                    continue  # deleted from the library meanwhile
                result["filesCopied"] += 1
                result["bytesCopied"] += data[rel][0]
            progress("files", len(todo), len(todo), force=True)
            _write_lines(target + ".files.txt", sorted(data))

        # 3. the config files
        progress("config", force=True)
        _copy_config(backup_dir)
    except BaseException:
        # a copy without its files is no use
        _remove(target)
        _remove(target + ".files.txt")
        raise

    # 4. thin out
    progress("cleanup", force=True)
    zone = get_zone(cfg["schedule"]["time_zone"])
    result["copiesDeleted"], result["filesDeleted"] = prune(
        backup_dir, cfg["keep"], zone, cfg["copy_files"]
    )
    return result


def _space_message(needed: int, free: int) -> str:
    gb = 1000**3
    return (
        "Not enough space in the backup folder: needs %.1f GB, %.1f GB free."
        % (needed / gb, free / gb)
    )


def _remove(path: str) -> None:
    try:
        os.remove(path)
    except OSError:
        pass


def run(
    job: model.Job,
    commit: Callable[[], None] = lambda: db.session.commit(),
) -> None:
    """The worker's backup job. Never retried by the queue: the schedule
    tries again after RETRY_AFTER."""
    cfg = get_config()
    state = get_state()
    manual = bool((job.payload or {}).get("manual"))
    started = util.utcnow()
    state["lastAttempt"] = started.isoformat()
    state["running"] = True
    _save_state(state)
    commit()
    run_info = {
        "start": started.isoformat(),
        "manual": manual,
        "user": job.user.name if job.user else None,
    }  # type: Dict[str, Any]
    try:
        result = _back_up(cfg, state, manual, Progress(job, commit), started)
    except Cancelled:
        run_info.update({"outcome": "cancelled"})
        job.status = model.Job.STATUS_CANCELLED
        job.finish_time = util.utcnow()
    except (BackupError, OSError) as ex:
        message = (
            str(ex)
            if isinstance(ex, BackupError)
            else ("Backup failed: %s" % ex)
        )
        logger.warning("Backup failed: %s", message)
        run_info.update({"outcome": "failed", "error": message})
        state["failingSince"] = (
            state.get("failingSince") or started.isoformat()
        )
        jobs.fail(job, message, retry=False)
        # one failed backup in Maintenance's errors, not one per retry
        db.session.query(model.Job).filter(
            model.Job.kind == model.Job.KIND_BACKUP
        ).filter(model.Job.status == model.Job.STATUS_FAILED).filter(
            model.Job.job_id != job.job_id
        ).delete(
            synchronize_session=False
        )
    else:
        run_info.update({"outcome": "ok"}, **result)
        state["lastSuccess"] = started.isoformat()
        state["failingSince"] = None
        jobs.finish(job, result)
    finished = util.utcnow()
    run_info["end"] = finished.isoformat()
    state["lastRun"] = run_info
    state["running"] = False
    info = folder_info(cfg["dir"])
    if info["reachable"]:
        state["copies"] = list_copies(cfg["dir"])
        if run_info["outcome"] == "ok":
            info["used"] = _folder_size(cfg["dir"])
    if "used" not in info:
        info["used"] = (state.get("folder") or {}).get("used")
    state["folder"] = info
    _save_state(state)
    commit()


# --- queueing ----------------------------------------------------------------


def queue_now(user: Optional[model.User]) -> model.Job:
    if pending_job():
        raise BackupRunningError("A backup is already running.")
    return jobs.enqueue(
        model.Job.KIND_BACKUP,
        None,
        user=user,
        payload={"manual": True},
        priority=MANUAL_PRIORITY,
    )


def cancel() -> None:
    job = pending_job()
    if not job:
        raise errors.ValidationError("No backup is running.")
    if job.status == model.Job.STATUS_QUEUED:
        jobs.cancel(job)
    else:
        job.payload = dict(job.payload or {}, cancel=True)


def _parse(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    try:
        return datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None


def is_due(cfg: Dict[str, Any], state: Dict[str, Any], now: datetime) -> bool:
    """Whether a scheduled backup should run now.

    Only a scheduled time after backups were turned on counts, so turning
    them on (or a fresh install) waits for the next scheduled time instead
    of backing up at once."""
    if not cfg["enabled"]:
        return False
    since = _parse(state.get("enabledSince"))
    last_slot, _ = slots_around(cfg["schedule"], now)
    if not since or last_slot < since:
        return False
    success = _parse(state.get("lastSuccess"))
    if success and success >= last_slot:
        return False
    attempt = _parse(state.get("lastAttempt"))
    outcome = (state.get("lastRun") or {}).get("outcome")
    if attempt and attempt >= last_slot and outcome == "cancelled":
        return False
    if state.get("failingSince") and attempt and attempt > now - RETRY_AFTER:
        return False
    return True


def queue_if_due(now: Optional[datetime] = None) -> bool:
    """The worker's look at the schedule, about once a minute."""
    now = now or util.utcnow()
    cfg = get_config()
    state = get_state()
    # when backups were turned on, see is_due
    if cfg["enabled"] != bool(state.get("enabledSince")):
        state["enabledSince"] = now.isoformat() if cfg["enabled"] else None
        _save_state(state)
        return False
    if pending_job() or not is_due(cfg, state, now):
        return False
    jobs.enqueue(model.Job.KIND_BACKUP, None, payload={"manual": False})
    return True


# --- the API's view ----------------------------------------------------------


def _next(
    cfg: Dict[str, Any], state: Dict[str, Any], now: datetime
) -> Tuple[Optional[str], bool]:
    """When the next backup runs, and whether that is a retry."""
    if not cfg["enabled"]:
        return None, False
    if is_due(cfg, state, now):
        return now.isoformat(), False
    attempt = _parse(state.get("lastAttempt"))
    _, next_slot = slots_around(cfg["schedule"], now)
    if state.get("failingSince") and attempt:
        retry_at = attempt + RETRY_AFTER
        if retry_at < next_slot:
            return retry_at.isoformat(), True
    return next_slot.isoformat(), False


def _running(job: Optional[model.Job]) -> Optional[Dict[str, Any]]:
    if not job:
        return None
    result = job.result or {}
    return {
        "queued": job.status == model.Job.STATUS_QUEUED,
        "step": result.get("step"),
        "done": result.get("done", 0),
        "total": result.get("total", 0),
        "startTime": job.start_time,
        "manual": bool((job.payload or {}).get("manual")),
        "user": job.user.name if job.user else None,
        "cancelling": bool((job.payload or {}).get("cancel")),
    }


def get_status(now: Optional[datetime] = None) -> Dict[str, Any]:
    from pinako.func import maintenance

    now = now or util.utcnow()
    cfg = get_config()
    state = get_state()
    zone = get_zone(cfg["schedule"]["time_zone"])
    copies = state.get("copies") or []
    slots = pick_slots(
        [datetime.fromisoformat(c["time"]) for c in copies], cfg["keep"], zone
    )
    next_time, retrying = _next(cfg, state, now)
    return {
        "enabled": cfg["enabled"],
        "next": next_time,
        "retrying": retrying,
        "running": _running(pending_job()),
        "lastRun": state.get("lastRun"),
        "lastSuccess": state.get("lastSuccess"),
        "failingSince": state.get("failingSince"),
        "folder": state.get("folder")
        or {"hostPath": host_path(), "reachable": None},
        "copies": [
            dict(
                name=c["name"],
                time=c["time"],
                size=c["size"],
                slots=slots.get(datetime.fromisoformat(c["time"]), []),
            )
            for c in copies
        ],
        "workerOnline": maintenance.get_worker(now)["online"],
    }


def get_notice() -> Optional[Dict[str, Any]]:
    """For Maintenance's notices while backups fail."""
    state = get_state()
    if not state.get("failingSince"):
        return None
    error = (state.get("lastRun") or {}).get("error") or "unknown error"
    return {
        "kind": "backup",
        "message": "Backups are failing: %s" % error,
        "since": state.get("failingSince"),
    }
