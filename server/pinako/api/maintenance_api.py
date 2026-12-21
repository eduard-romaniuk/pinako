from typing import Dict

from pinako import rest
from pinako.func import auth, maintenance


@rest.routes.get("/maintenance/?")
def get_maintenance(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Worker, disk space, thumbnail rebuild and worker notices."""
    auth.verify_privilege(ctx.user, "maintenance:manage")
    return maintenance.get_status()


@rest.routes.post("/maintenance/disk-usage/?")
def recount_disk_usage(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "maintenance:manage")
    maintenance.queue_recount(ctx.user)
    ctx.session.commit()
    return maintenance.get_status()


@rest.routes.post("/maintenance/thumbnails/?")
def rebuild_thumbnails(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "maintenance:manage")
    missing_only = ctx.get_param_as_bool("missingOnly", default=False)
    maintenance.rebuild_thumbnails(ctx.user, missing_only)
    ctx.session.commit()
    return maintenance.get_status()


@rest.routes.delete("/maintenance/thumbnails/?")
def cancel_thumbnail_rebuild(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "maintenance:manage")
    maintenance.cancel_rebuild()
    ctx.session.commit()
    return maintenance.get_status()
