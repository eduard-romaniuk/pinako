from typing import Dict

from pinako import rest
from pinako.func import password_reset


@rest.routes.post("/password-reset/?")
@rest.public
def request_password_reset(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Mail a reset link; the answer is the same for every name."""
    password_reset.request_reset(ctx.get_param_as_string("user", default=""))
    ctx.session.commit()
    return {}


@rest.routes.get("/password-reset/(?P<token>[^/]+)/?")
@rest.public
def check_password_reset(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    user = password_reset.check_token(params["token"])
    return {"user": user.name}


@rest.routes.post("/password-reset/(?P<token>[^/]+)/?")
@rest.public
def finish_password_reset(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    user = password_reset.finish_reset(
        params["token"], ctx.get_param_as_string("password")
    )
    ctx.session.commit()
    return {"user": user.name}
