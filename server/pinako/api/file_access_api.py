from typing import Dict

from pinako import errors, rest
from pinako.func import auth, file_access


def _is_https(ctx: rest.Context) -> bool:
    # set by the reverse proxy that ends https, if there is one
    proto = ctx.get_header("X-Forwarded-Proto").split(",")[0]
    return proto.strip().lower() == "https"


@rest.routes.get("/file-access/?")
@rest.any_accept
@rest.public
@rest.cookie_auth
def check_file_access(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Asked by nginx before it serves anything from /data/."""
    if file_access.is_valid_link(
        ctx.get_header("X-File-Path"),
        ctx.get_header("X-File-Expires"),
        ctx.get_header("X-File-Signature"),
    ):
        return {}
    if not ctx.signed_in:
        raise errors.NotSignedInError("Sign in to see this file.")
    auth.verify_privilege(ctx.user, "items:view")
    return {}


@rest.routes.post("/file-access/?")
def open_file_access(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Give the browser a cookie that opens files, for the token in use."""
    if ctx.user_token is None:
        raise errors.ValidationError(
            "File access needs a user token, not a password."
        )
    ctx.response_headers.append(
        (
            "set-cookie",
            file_access.make_cookie(
                ctx.user.name,
                ctx.user_token.token,
                remember=ctx.get_param_as_bool("remember", default=False),
                secure=_is_https(ctx),
            ),
        )
    )
    return {}


@rest.routes.delete("/file-access/?")
@rest.public
def close_file_access(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    ctx.response_headers.append(
        ("set-cookie", file_access.make_expired_cookie(_is_https(ctx)))
    )
    return {}
