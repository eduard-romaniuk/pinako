from typing import Dict

from pinako import rest
from pinako.func import auth, backups


@rest.routes.get("/backups/?")
def get_backups(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Last and next backup, the folder and the database copies in it."""
    auth.verify_privilege(ctx.user, "backups:manage")
    return backups.get_status()


@rest.routes.post("/backups/?")
def back_up_now(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "backups:manage")
    backups.queue_now(ctx.user)
    ctx.session.commit()
    return backups.get_status()


@rest.routes.delete("/backups/running/?")
def cancel_backup(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "backups:manage")
    backups.cancel()
    ctx.session.commit()
    return backups.get_status()
