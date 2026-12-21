"""Saves from the browser extension run in the background: a page of 20
posts takes longer than a browser waits for one request. The extension
waits a little for the answer, then asks how far the save got."""

import threading
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Callable, List, Optional

from pinako import db

# how long a send waits for the save before answering with its progress
# (browsers give up on an extension's request after 30 seconds), and how
# long a question about its progress waits for it to end
WAIT_SECONDS = 5.0
POLL_SECONDS = 2.0
# how long a finished save's answer is kept for the extension to collect
KEEP_SECONDS = 30 * 60


@dataclass
class Job:
    job_id: str
    user_id: int
    # images found so far, and how many of them were dealt with
    found: int = 0
    checked: int = 0
    created: List[int] = field(default_factory=list)
    already: List[int] = field(default_factory=list)
    same_file: bool = False
    failed: int = 0
    small_copy: bool = False
    # where a page with more images than were taken goes on
    next_first: Optional[int] = None
    error: Optional[Exception] = None
    # the extension asked to stop: the image being saved is the last one
    stop_asked: bool = False
    finished: Optional[float] = None
    _done: threading.Event = field(default_factory=threading.Event)

    @property
    def done(self) -> bool:
        return self._done.is_set()

    def wait(self, seconds: float) -> bool:
        return self._done.wait(seconds)


_jobs = {}  # type: Dict[str, Job]
_lock = threading.Lock()


def _spawn(work: Callable[[], None]) -> None:
    def thread() -> None:
        try:
            work()
        finally:
            # the thread's own database session, rolled back if unfinished
            db.session.remove()

    threading.Thread(target=thread, daemon=True).start()


def _forget_old() -> None:
    limit = time.monotonic() - KEEP_SECONDS
    with _lock:
        for job_id in [
            k for k, j in _jobs.items() if j.finished and j.finished < limit
        ]:
            del _jobs[job_id]


def start(user_id: int, work: Callable[[Job], Any]) -> Job:
    _forget_old()
    job = Job(job_id=uuid.uuid4().hex, user_id=user_id)
    with _lock:
        _jobs[job.job_id] = job

    def run() -> None:
        try:
            work(job)
        except Exception as ex:  # noqa: BLE001 (handed to the extension)
            job.error = ex
        finally:
            job.finished = time.monotonic()
            job._done.set()

    _spawn(run)
    return job


def get(job_id: str, user_id: int) -> Optional[Job]:
    with _lock:
        job = _jobs.get(job_id)
    return job if job and job.user_id == user_id else None
