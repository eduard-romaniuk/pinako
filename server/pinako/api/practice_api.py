from typing import Dict

from pinako import model, rest
from pinako.func import auth, practice, practice_drawings, util, versions


def _get_plan(ctx: rest.Context, params: Dict[str, str]) -> model.PracticePlan:
    try:
        plan_id = int(params["plan_id"])
    except (TypeError, ValueError) as ex:
        raise practice.InvalidPracticePlanIdError(
            "Invalid plan ID: %r." % params["plan_id"]
        ) from ex
    return practice.get_plan(ctx.user, plan_id)


@rest.routes.get("/practice/plans/?")
def get_plans(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """The signed-in user's saved plans, by name."""
    auth.verify_privilege(ctx.user, "practice:use")
    return {
        "results": [
            practice.serialize_plan(plan)
            for plan in practice.get_plans(ctx.user)
        ]
    }


@rest.routes.post("/practice/plans/?")
def create_plan(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "practice:use")
    plan = practice.create_plan(
        ctx.user,
        ctx.get_param_as_string("name"),
        ctx.get_param_as_object("steps"),
    )
    ctx.session.commit()
    return practice.serialize_plan(plan)


@rest.routes.get("/practice/plan/(?P<plan_id>[^/]+)/?")
def get_plan(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "practice:use")
    return practice.serialize_plan(_get_plan(ctx, params))


@rest.routes.put("/practice/plan/(?P<plan_id>[^/]+)/?")
def update_plan(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "practice:use")
    plan = _get_plan(ctx, params)
    versions.verify_version(plan, ctx)
    versions.bump_version(plan)
    practice.update_plan(
        ctx.user,
        plan,
        name=(
            ctx.get_param_as_string("name") if ctx.has_param("name") else None
        ),
        steps=(
            ctx.get_param_as_object("steps")
            if ctx.has_param("steps")
            else None
        ),
    )
    ctx.session.flush()
    ctx.session.commit()
    return practice.serialize_plan(plan)


@rest.routes.delete("/practice/plan/(?P<plan_id>[^/]+)/?")
def delete_plan(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "practice:use")
    plan = _get_plan(ctx, params)
    versions.verify_version(plan, ctx)
    practice.delete_plan(plan)
    ctx.session.commit()
    return {}


def _session_id(params: Dict[str, str]) -> int:
    try:
        return int(params["session_id"])
    except (TypeError, ValueError) as ex:
        raise practice.InvalidPracticeSessionIdError(
            "Invalid session ID: %r." % params["session_id"]
        ) from ex


def _optional_day(ctx: rest.Context, name: str):  # type: ignore
    if not ctx.has_param(name):
        return None
    return practice.parse_day(ctx.get_param_as_string(name), name)


@rest.routes.get("/practice/sessions/?")
def get_sessions(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """The signed-in user's past sessions, newest first, optionally only
    those on days from `from` to `to` (YYYY-MM-DD)."""
    auth.verify_privilege(ctx.user, "practice:use")
    offset = ctx.get_param_as_int("offset", default=0, min=0)
    limit = ctx.get_param_as_int("limit", default=50, min=1, max=100)
    total, results = practice.get_sessions(
        ctx.user,
        _optional_day(ctx, "from"),
        _optional_day(ctx, "to"),
        offset,
        limit,
    )
    return {
        "query": "",
        "offset": offset,
        "limit": limit,
        "total": total,
        "results": results,
    }


@rest.routes.post("/practice/sessions/?")
def create_session(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "practice:use")
    session = practice.create_session(
        ctx.user,
        ctx.get_param_as_string("startedAt"),
        ctx.get_param_as_int("utcOffset"),
        ctx.get_param_as_string("type"),
        ctx.get_param_as_string("title"),
        ctx.get_param_as_object("settings"),
        ctx.get_param_as_object("poses"),
        ctx.get_param_as_int("peeks", default=0),
    )
    ctx.session.commit()
    return practice.serialize_session(session)


@rest.routes.get("/practice/stats/?")
def get_stats(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Per-day totals from `from` to `to` (YYYY-MM-DD), the totals of that
    period and the user's streaks. `today` (default: today in UTC) is the
    user's local date, which a streak may end on."""
    auth.verify_privilege(ctx.user, "practice:use")
    first = practice.parse_day(ctx.get_param_as_string("from"), "from")
    last = practice.parse_day(ctx.get_param_as_string("to"), "to")
    today = (
        practice.parse_day(ctx.get_param_as_string("today"), "today")
        if ctx.has_param("today")
        else util.utcnow().date()
    )
    return practice.get_stats(ctx.user, first, last, today)


@rest.routes.get("/practice/session/(?P<session_id>[^/]+)/?")
def get_session(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "practice:use")
    return practice.serialize_session(
        practice.get_session(ctx.user, _session_id(params))
    )


@rest.routes.delete("/practice/session/(?P<session_id>[^/]+)/?")
def delete_session(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "practice:use")
    session = practice.get_session(ctx.user, _session_id(params))
    tokens = [drawing.token for drawing in session.drawings]
    practice.delete_session(session)
    ctx.session.commit()
    practice_drawings.delete_files(tokens)
    return {}


def _get_drawing(
    ctx: rest.Context, params: Dict[str, str]
) -> model.PracticeDrawing:
    try:
        drawing_id = int(params["drawing_id"])
    except (TypeError, ValueError) as ex:
        raise practice_drawings.InvalidPracticeDrawingIdError(
            "Invalid drawing ID: %r." % params["drawing_id"]
        ) from ex
    return practice_drawings.get_drawing(ctx.user, drawing_id)


@rest.routes.get("/practice/drawings/?")
def get_drawings(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """The signed-in user's drawings of one item, oldest session first."""
    auth.verify_privilege(ctx.user, "practice:use")
    return {
        "results": practice_drawings.get_drawings_of_item(
            ctx.user, ctx.get_param_as_int("item", min=1)
        )
    }


@rest.routes.post("/practice/session/(?P<session_id>[^/]+)/drawings/?")
def create_drawing(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    """Adds a drawing to a pose (replacing the one it has), or a sketchbook
    page to the session when no `position` is given."""
    auth.verify_privilege(ctx.user, "practice:use")
    session = practice.get_session(ctx.user, _session_id(params))
    drawing, old_token = practice_drawings.add_drawing(
        session,
        ctx.get_file("content"),
        (
            ctx.get_param_as_int("position")
            if ctx.has_param("position")
            else None
        ),
    )
    ctx.session.commit()
    if old_token:
        practice_drawings.delete_files([old_token])
    return practice_drawings.serialize_drawing(drawing)


@rest.routes.put("/practice/drawing/(?P<drawing_id>[^/]+)/?")
def update_drawing(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "practice:use")
    drawing = _get_drawing(ctx, params)
    old_token = drawing.token
    practice_drawings.set_content(drawing, ctx.get_file("content"))
    ctx.session.commit()
    practice_drawings.delete_files([old_token])
    return practice_drawings.serialize_drawing(drawing)


@rest.routes.post("/practice/drawing/(?P<drawing_id>[^/]+)/rotate/?")
def rotate_drawing(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    """Turns the drawing 90 degrees clockwise."""
    auth.verify_privilege(ctx.user, "practice:use")
    drawing = _get_drawing(ctx, params)
    old_token = drawing.token
    practice_drawings.rotate(drawing)
    ctx.session.commit()
    practice_drawings.delete_files([old_token])
    return practice_drawings.serialize_drawing(drawing)


@rest.routes.delete("/practice/drawing/(?P<drawing_id>[^/]+)/?")
def delete_drawing(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "practice:use")
    drawing = _get_drawing(ctx, params)
    token = drawing.token
    ctx.session.delete(drawing)
    ctx.session.commit()
    practice_drawings.delete_files([token])
    return {}
