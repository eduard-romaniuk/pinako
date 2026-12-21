from typing import Dict

from pinako import rest
from pinako.func import auth, user_preferences


@rest.routes.get("/user-preferences/?")
def get_user_preferences(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "users:edit:self:preferences")
    return user_preferences.get_preferences(ctx.user)


@rest.routes.patch("/user-preferences/?")
def update_user_preferences(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "users:edit:self:preferences")
    result = user_preferences.update_preferences(ctx.user, dict(ctx._params))
    ctx.session.commit()
    return result
