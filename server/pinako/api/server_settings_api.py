from datetime import timedelta
from typing import Dict

from pinako import rest
from pinako.func import auth, items, server_settings


@rest.routes.get("/server-settings/?")
def get_server_settings(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "server_settings:edit")
    return {"settings": server_settings.serialize_all()}


@rest.routes.patch("/server-settings/?")
def update_server_settings(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "server_settings:edit")
    server_settings.update(dict(ctx._params), ctx.user)
    ctx.session.commit()
    server_settings.reload()
    return {"settings": server_settings.serialize_all()}


@rest.routes.get("/server-settings/download-name-preview/?")
def preview_download_name(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """File names two real items would get with a name format."""
    auth.verify_privilege(ctx.user, "server_settings:edit")
    name_format = ctx.get_param_as_string("format", default="")
    items.check_download_name_format(name_format)
    examples = items.get_download_name_examples()
    return {
        "results": [
            {
                "id": item.item_id,
                "name": items.get_item_download_name(item, name_format),
            }
            for item in examples
        ]
    }


@rest.routes.get("/server-settings/trash-preview/?")
def preview_trash_days(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """How many Trash items a shorter trash_days would delete for good."""
    auth.verify_privilege(ctx.user, "server_settings:edit")
    days = ctx.get_param_as_int("days", min=1, max=365)
    return {
        "count": len(items.get_expired_trash(timedelta(days=days))),
    }
