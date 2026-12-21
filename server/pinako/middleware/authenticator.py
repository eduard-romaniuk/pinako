import base64
from typing import Optional, Tuple

from pinako import errors, model, rest
from pinako.func import auth, file_access, user_tokens, users
from pinako.rest import access
from pinako.rest.errors import HttpBadRequest


def _authenticate_basic_auth(username: str, password: str) -> model.User:
    """Try to authenticate user. Throw NotSignedInError for invalid users."""
    user = users.try_get_user_by_name(username)
    if user is None:
        # take as long as for a wrong password
        auth.get_password_hash("", password)
    if user is None or not auth.is_valid_password(user, password):
        # one message for both, so it doesn't tell which names exist
        raise errors.NotSignedInError("Wrong user name or password.")
    return user


def _authenticate_token(
    username: str, token: str
) -> Tuple[model.User, model.UserToken]:
    """Try to authenticate user. Throw NotSignedInError for invalid users."""
    user = users.try_get_user_by_name(username)
    user_token = (
        user_tokens.get_by_user_and_token(user, token) if user else None
    )
    if not auth.is_valid_token(user_token) or user_tokens.is_stale(user_token):
        raise errors.NotSignedInError(
            "This sign-in has ended. Please sign in again."
        )
    return user, user_token


def _authenticate_cookie(ctx: rest.Context) -> None:
    credentials = file_access.read_cookie(ctx.get_header("Cookie"))
    if credentials is None:
        return
    try:
        ctx.user, ctx.user_token = _authenticate_token(*credentials)
    except errors.NotSignedInError:
        # an old cookie is the same as none: a signed link may still be good
        pass


def _authenticate_header(ctx: rest.Context) -> None:
    try:
        auth_type, credentials = ctx.get_header("Authorization").split(" ", 1)
        if auth_type.lower() not in ("basic", "token"):
            raise HttpBadRequest(
                "ValidationError",
                "Only basic or token HTTP authentication is supported.",
            )
        username, secret = (
            base64.decodebytes(credentials.encode("ascii"))
            .decode("utf8")
            .split(":", 1)
        )
    except ValueError as err:
        msg = (
            "Authorization header values are not properly formed. "
            "Supplied header {0}. Got error: {1}"
        )
        raise HttpBadRequest(
            "ValidationError",
            msg.format(ctx.get_header("Authorization"), str(err)),
        ) from err
    if auth_type.lower() == "basic":
        ctx.user = _authenticate_basic_auth(username, secret)
    else:
        ctx.user, ctx.user_token = _authenticate_token(username, secret)
        # last use and IP for Signed-in devices, at most every 5 minutes
        if user_tokens.touch(ctx.user_token, ctx):
            ctx.session.commit()


def _bump_login(ctx: rest.Context, user_token: Optional[model.UserToken]):
    users.bump_user_login_time(ctx.user)
    if user_token is not None:
        user_tokens.bump_usage_time(user_token)
    ctx.session.commit()


def process_request(ctx: rest.Context) -> None:
    """
    Bind the user to request. Update last login time if needed. Nobody gets
    past this without signing in, except on routes marked as public.
    """
    if ctx.has_header("Authorization"):
        _authenticate_header(ctx)
    elif access.accepts_cookie(ctx.handler):
        _authenticate_cookie(ctx)

    if not ctx.signed_in and not access.is_public(ctx.handler):
        raise errors.NotSignedInError("Sign in first.")

    if ctx.signed_in and ctx.get_param_as_bool("bump-login", default=False):
        _bump_login(ctx, ctx.user_token)


@rest.middleware.pre_hook
def process_request_hook(ctx: rest.Context) -> None:
    process_request(ctx)
