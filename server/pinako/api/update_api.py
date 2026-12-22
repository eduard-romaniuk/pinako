from typing import Dict

from pinako import rest
from pinako.func import auth, updates


@rest.routes.get("/updates/?")
def get_updates(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """This version, and the newer ones found by the last check."""
    auth.verify_privilege(ctx.user, "updates:view")
    return updates.get_status()


@rest.routes.post("/updates/check/?")
def check_for_updates(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "updates:view")
    updates.check()
    ctx.session.commit()
    return updates.get_status()
