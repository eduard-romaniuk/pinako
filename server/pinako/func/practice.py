import json
from datetime import date, datetime, timedelta
from typing import Any, Callable, Dict, List, Optional, Tuple

import sqlalchemy as sa
from pyrfc3339 import parser as rfc3339_parser

from pinako import db, errors, model, rest
from pinako.func import items, practice_drawings, serialization, util


class PracticePlanNotFoundError(errors.NotFoundError):
    pass


class InvalidPracticePlanIdError(errors.ValidationError):
    pass


class InvalidPracticePlanNameError(errors.ValidationError):
    pass


class InvalidPracticePlanStepsError(errors.ValidationError):
    pass


MAX_STEPS = 50
MAX_POSES_PER_STEP = 1000
# a pose or a break: one second to 24 hours
MAX_SECONDS = 24 * 60 * 60


class PracticePlanSerializer(serialization.BaseSerializer):
    def __init__(self, plan: model.PracticePlan) -> None:
        self.plan = plan

    def _serializers(self) -> Dict[str, Callable[[], Any]]:
        return {
            "id": lambda: self.plan.plan_id,
            "version": lambda: self.plan.version,
            "name": lambda: self.plan.name,
            "steps": lambda: self.plan.steps,
            "creationTime": lambda: self.plan.creation_time,
            "lastEditTime": lambda: self.plan.last_edit_time,
        }


def serialize_plan(
    plan: model.PracticePlan, options: List[str] = []
) -> rest.Response:
    return PracticePlanSerializer(plan).serialize(options)


def get_plans(user: model.User) -> List[model.PracticePlan]:
    return (
        db.session.query(model.PracticePlan)
        .filter(model.PracticePlan.user_id == user.user_id)
        .order_by(
            sa.func.lower(model.PracticePlan.name), model.PracticePlan.plan_id
        )
        .all()
    )


def get_plan(user: model.User, plan_id: int) -> model.PracticePlan:
    """One of the user's plans; other users' plans are not found."""
    plan = (
        db.session.query(model.PracticePlan)
        .filter(model.PracticePlan.plan_id == plan_id)
        .filter(model.PracticePlan.user_id == user.user_id)
        .one_or_none()
    )
    if not plan:
        raise PracticePlanNotFoundError("Plan %r not found." % plan_id)
    return plan


def validate_name(
    user: model.User, name: Optional[str], plan_id: Optional[int] = None
) -> str:
    name = (name or "").strip()
    if not name:
        raise InvalidPracticePlanNameError("Name cannot be empty.")
    if util.value_exceeds_column_size(name, model.PracticePlan.name):
        raise InvalidPracticePlanNameError("Name is too long.")
    taken = (
        db.session.query(model.PracticePlan)
        .filter(model.PracticePlan.user_id == user.user_id)
        .filter(sa.func.lower(model.PracticePlan.name) == name.lower())
    )
    if plan_id is not None:
        taken = taken.filter(model.PracticePlan.plan_id != plan_id)
    if taken.count():
        raise InvalidPracticePlanNameError(
            "You already have a plan named %r." % name
        )
    return name


def _whole(value: Any, low: int, high: int) -> bool:
    return (
        isinstance(value, int)
        and not isinstance(value, bool)
        and low <= value <= high
    )


def validate_steps(steps: Any) -> List[Dict[str, Any]]:
    """Steps are {"type": "poses", "count", "seconds"} or
    {"type": "break", "seconds"}; a plan has at least one pose."""
    if not isinstance(steps, list):
        raise InvalidPracticePlanStepsError("Steps must be a list.")
    if len(steps) > MAX_STEPS:
        raise InvalidPracticePlanStepsError(
            "A plan has at most %d steps." % MAX_STEPS
        )
    result: List[Dict[str, Any]] = []
    for step in steps:
        if not isinstance(step, dict):
            raise InvalidPracticePlanStepsError("Each step must be an object.")
        kind = step.get("type")
        if not _whole(step.get("seconds"), 1, MAX_SECONDS):
            raise InvalidPracticePlanStepsError(
                "A step's time must be 1 to %d seconds." % MAX_SECONDS
            )
        if kind == "poses":
            if not _whole(step.get("count"), 1, MAX_POSES_PER_STEP):
                raise InvalidPracticePlanStepsError(
                    "A step has 1 to %d poses." % MAX_POSES_PER_STEP
                )
            result.append(
                {
                    "type": "poses",
                    "count": step["count"],
                    "seconds": step["seconds"],
                }
            )
        elif kind == "break":
            result.append({"type": "break", "seconds": step["seconds"]})
        else:
            raise InvalidPracticePlanStepsError("Unknown step type %r." % kind)
    if not any(step["type"] == "poses" for step in result):
        raise InvalidPracticePlanStepsError("A plan needs at least one pose.")
    return result


def create_plan(
    user: model.User, name: Optional[str], steps: Any
) -> model.PracticePlan:
    plan = model.PracticePlan()
    plan.user_id = user.user_id
    plan.name = validate_name(user, name)
    plan.steps = validate_steps(steps)
    now = util.utcnow()
    plan.creation_time = now
    plan.last_edit_time = now
    db.session.add(plan)
    db.session.flush()
    return plan


def update_plan(
    user: model.User,
    plan: model.PracticePlan,
    name: Optional[str] = None,
    steps: Any = None,
) -> None:
    if name is not None:
        plan.name = validate_name(user, name, plan.plan_id)
    if steps is not None:
        plan.steps = validate_steps(steps)
    plan.last_edit_time = util.utcnow()


def delete_plan(plan: model.PracticePlan) -> None:
    db.session.delete(plan)


class PracticeSessionNotFoundError(errors.NotFoundError):
    pass


class InvalidPracticeSessionIdError(errors.ValidationError):
    pass


class InvalidPracticeSessionError(errors.ValidationError):
    pass


class InvalidPracticeDateError(errors.ValidationError):
    pass


SESSION_TYPES = ("classic", "custom", "relax", "memory")
# peeks at the image while drawing from memory, in one session
MAX_PEEKS = 100_000
MAX_SETTINGS_BYTES = 16 * 1024
# the poses of a session shown as thumbnails in the history list
LIST_THUMBNAILS = 5
# widest local offsets from UTC in use, in minutes
MAX_UTC_OFFSET = 14 * 60


def parse_day(value: Any, name: str) -> date:
    try:
        return datetime.strptime(str(value), "%Y-%m-%d").date()
    except ValueError as ex:
        raise InvalidPracticeDateError(
            "Parameter %r must be a date like 2026-12-09." % name
        ) from ex


def _thumbnail(pose: model.PracticePose) -> Optional[str]:
    return items.get_item_thumbnail_url(pose.item) if pose.item else None


def _serialize_session(
    session: model.PracticeSession, poses: List[model.PracticePose]
) -> Dict[str, Any]:
    return {
        "id": session.session_id,
        "startedAt": session.started_at,
        "utcOffset": session.utc_offset,
        "day": session.day.isoformat(),
        "type": session.type,
        "title": session.title,
        "settings": session.settings,
        "drawnSeconds": session.drawn_seconds,
        "poseCount": session.pose_count,
        "peeks": session.peeks,
        "poses": [
            {
                "position": pose.position,
                "itemId": pose.item_id,
                "thumbnailUrl": _thumbnail(pose),
                "seconds": pose.seconds,
                "flipped": pose.flipped,
            }
            for pose in poses
        ],
    }


def serialize_session(session: model.PracticeSession) -> rest.Response:
    """A session with all its poses, in the order they were drawn, and the
    user's drawings of them."""
    return {
        **_serialize_session(session, session.poses),
        "drawings": [
            practice_drawings.serialize_drawing(drawing)
            for drawing in session.drawings
        ],
    }


def get_session(user: model.User, session_id: int) -> model.PracticeSession:
    """One of the user's sessions; other users' sessions are not found."""
    session = (
        db.session.query(model.PracticeSession)
        .filter(model.PracticeSession.session_id == session_id)
        .filter(model.PracticeSession.user_id == user.user_id)
        .one_or_none()
    )
    if not session:
        raise PracticeSessionNotFoundError(
            "Session %r not found." % session_id
        )
    return session


def _in_period(query: Any, first: Optional[date], last: Optional[date]) -> Any:
    if first is not None:
        query = query.filter(model.PracticeSession.day >= first)
    if last is not None:
        query = query.filter(model.PracticeSession.day <= last)
    return query


def get_sessions(
    user: model.User,
    first: Optional[date],
    last: Optional[date],
    offset: int,
    limit: int,
) -> Tuple[int, List[Dict[str, Any]]]:
    """The user's sessions on days from `first` to `last`, newest first, with
    the first poses of each for thumbnails."""
    query = _in_period(
        db.session.query(model.PracticeSession).filter(
            model.PracticeSession.user_id == user.user_id
        ),
        first,
        last,
    )
    total = query.count()
    page = (
        query.order_by(
            model.PracticeSession.started_at.desc(),
            model.PracticeSession.session_id.desc(),
        )
        .offset(offset)
        .limit(limit)
        .all()
    )
    firsts: Dict[int, List[model.PracticePose]] = {
        s.session_id: [] for s in page
    }
    if page:
        for pose in (
            db.session.query(model.PracticePose)
            .filter(model.PracticePose.session_id.in_(firsts.keys()))
            .filter(model.PracticePose.position < LIST_THUMBNAILS)
            .order_by(model.PracticePose.position)
            .all()
        ):
            firsts[pose.session_id].append(pose)
    counts = practice_drawings.count_by_session(list(firsts.keys()))
    results = []
    for session in page:
        result = _serialize_session(session, firsts[session.session_id])
        del result["settings"]
        drawings, pages = counts.get(session.session_id, (0, 0))
        result["drawingCount"] = drawings
        result["pageCount"] = pages
        results.append(result)
    return total, results


def _validate_poses(poses: Any) -> List[Dict[str, Any]]:
    if not isinstance(poses, list) or not poses:
        raise InvalidPracticeSessionError("A session needs at least one pose.")
    if len(poses) > MAX_POSES_PER_STEP:
        raise InvalidPracticeSessionError(
            "A session has at most %d poses." % MAX_POSES_PER_STEP
        )
    result = []
    for pose in poses:
        if not isinstance(pose, dict):
            raise InvalidPracticeSessionError("Each pose must be an object.")
        if not _whole(pose.get("itemId"), 1, 2**31 - 1):
            raise InvalidPracticeSessionError("A pose needs an item ID.")
        if not _whole(pose.get("seconds"), 0, MAX_SECONDS):
            raise InvalidPracticeSessionError(
                "A pose's time must be 0 to %d seconds." % MAX_SECONDS
            )
        flipped = pose.get("flipped", False)
        if not isinstance(flipped, bool):
            raise InvalidPracticeSessionError("Flipped must be true or false.")
        result.append(
            {
                "itemId": pose["itemId"],
                "seconds": pose["seconds"],
                "flipped": flipped,
            }
        )
    return result


def create_session(
    user: model.User,
    started_at: Any,
    utc_offset: Any,
    session_type: Any,
    title: Any,
    settings: Any,
    poses: Any,
    peeks: Any = 0,
) -> model.PracticeSession:
    try:
        started = rfc3339_parser.parse(str(started_at), utc=True).replace(
            tzinfo=None
        )
    except ValueError as ex:
        raise InvalidPracticeSessionError(
            "The start time must be an RFC 3339 date and time."
        ) from ex
    if not 2000 <= started.year <= 2100:
        raise InvalidPracticeSessionError("The start time is out of range.")
    if not _whole(utc_offset, -MAX_UTC_OFFSET, MAX_UTC_OFFSET):
        raise InvalidPracticeSessionError("Invalid UTC offset.")
    if session_type not in SESSION_TYPES:
        raise InvalidPracticeSessionError(
            "Unknown session type %r." % session_type
        )
    title = (title or "").strip() if isinstance(title, str) else ""
    if not title or util.value_exceeds_column_size(
        title, model.PracticeSession.title
    ):
        raise InvalidPracticeSessionError(
            "The title cannot be empty or too long."
        )
    if (
        not isinstance(settings, dict)
        or len(json.dumps(settings)) > MAX_SETTINGS_BYTES
    ):
        raise InvalidPracticeSessionError("Invalid settings.")
    checked = _validate_poses(poses)
    if not _whole(peeks, 0, MAX_PEEKS):
        raise InvalidPracticeSessionError(
            "Peeks must be a whole number from 0 to %d." % MAX_PEEKS
        )

    existing = {
        item_id
        for (item_id,) in db.session.query(model.Item.item_id).filter(
            model.Item.item_id.in_({p["itemId"] for p in checked})
        )
    }
    session = model.PracticeSession()
    session.user_id = user.user_id
    session.started_at = started
    session.utc_offset = utc_offset
    session.day = (started + timedelta(minutes=utc_offset)).date()
    session.type = session_type
    session.title = title
    session.settings = settings
    session.drawn_seconds = sum(p["seconds"] for p in checked)
    session.pose_count = len(checked)
    session.peeks = peeks
    for position, pose in enumerate(checked):
        row = model.PracticePose()
        row.position = position
        # an item deleted while the session ran still counts
        row.item_id = pose["itemId"] if pose["itemId"] in existing else None
        row.seconds = pose["seconds"]
        row.flipped = pose["flipped"]
        session.poses.append(row)
    db.session.add(session)
    db.session.flush()
    return session


def delete_session(session: model.PracticeSession) -> None:
    db.session.delete(session)


def streaks(days: List[date], today: date) -> Tuple[int, int]:
    """(current, longest) runs of consecutive days among `days`. The current
    run may end today or yesterday: today isn't over yet, so it doesn't
    break the run."""
    unique = sorted(set(days))
    longest = 0
    run = 0
    previous: Optional[date] = None
    ends: Dict[date, int] = {}
    for day in unique:
        run = run + 1 if previous == day - timedelta(days=1) else 1
        ends[day] = run
        longest = max(longest, run)
        previous = day
    current = ends.get(today) or ends.get(today - timedelta(days=1)) or 0
    return current, longest


def get_stats(
    user: model.User, first: date, last: date, today: date
) -> Dict[str, Any]:
    """Per-day totals and totals for the period, and the streaks over the
    user's whole history."""
    days = (
        _in_period(
            db.session.query(
                model.PracticeSession.day,
                sa.func.count(),
                sa.func.sum(model.PracticeSession.pose_count),
                sa.func.sum(model.PracticeSession.drawn_seconds),
            ).filter(model.PracticeSession.user_id == user.user_id),
            first,
            last,
        )
        .group_by(model.PracticeSession.day)
        .order_by(model.PracticeSession.day)
        .all()
    )
    every_day = [
        day
        for (day,) in db.session.query(model.PracticeSession.day)
        .filter(model.PracticeSession.user_id == user.user_id)
        .distinct()
    ]
    current, longest = streaks(every_day, today)
    return {
        "days": [
            {
                "day": day.isoformat(),
                "sessions": sessions,
                "poses": int(poses),
                "seconds": int(seconds),
            }
            for day, sessions, poses, seconds in days
        ],
        "sessions": sum(d[1] for d in days),
        "poses": sum(int(d[2]) for d in days),
        "seconds": sum(int(d[3]) for d in days),
        "currentStreak": current,
        "longestStreak": longest,
    }
