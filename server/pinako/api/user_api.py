from typing import Any, Dict

from pinako import errors, model, rest, search
from pinako.func import (
    auth,
    practice_drawings,
    serialization,
    user_tokens,
    users,
    versions,
)

_search_executor = search.Executor(search.configs.UserSearchConfig())


def _serialize(
    ctx: rest.Context, user: model.User, **kwargs: Any
) -> rest.Response:
    return users.serialize_user(
        user,
        ctx.user,
        options=serialization.get_serialization_options(ctx),
        **kwargs
    )


@rest.routes.get("/users/?")
def get_users(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "users:list")
    return _search_executor.execute_and_serialize(
        ctx, lambda user: _serialize(ctx, user)
    )


@rest.routes.post("/users/?")
@rest.public
def create_user(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    if ctx.signed_in:
        auth.verify_privilege(ctx.user, "users:create:any")
    elif not users.is_registration_open():
        raise errors.AuthError(
            "Registration is closed. Ask an administrator for an account."
        )
    elif ctx.has_param("rank"):
        raise errors.AuthError("You can't pick the rank of your own account.")

    name = ctx.get_param_as_string("name")
    password = ctx.get_param_as_string("password")
    email = ctx.get_param_as_string("email", default="")
    user = users.create_user(name, password, email)
    if ctx.has_param("rank"):
        users.update_user_rank(user, ctx.get_param_as_string("rank"), ctx.user)
    if ctx.has_param("avatarStyle"):
        users.update_user_avatar(
            user,
            ctx.get_param_as_string("avatarStyle"),
            ctx.get_file("avatar", default=b""),
        )
    ctx.session.add(user)
    ctx.session.commit()

    return _serialize(ctx, user, force_show_email=True)


@rest.routes.get("/user/(?P<user_name>[^/]+)/?")
def get_user(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    user = users.get_user_by_name(params["user_name"])
    if ctx.user.user_id != user.user_id:
        auth.verify_privilege(ctx.user, "users:view")
    return _serialize(ctx, user)


@rest.routes.put("/user/(?P<user_name>[^/]+)/?")
def update_user(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    user = users.get_user_by_name(params["user_name"])
    versions.verify_version(user, ctx)
    versions.bump_version(user)
    infix = "self" if ctx.user.user_id == user.user_id else "any"
    if ctx.has_param("name"):
        auth.verify_privilege(ctx.user, "users:edit:%s:name" % infix)
        users.update_user_name(user, ctx.get_param_as_string("name"))
    own = infix == "self"
    changes_email = ctx.has_param("email") and (
        (ctx.get_param_as_string("email") or "").strip() or None
    ) != (user.email or None)
    if own and (ctx.has_param("password") or changes_email):
        # your own password and email (which resets the password) need the
        # current password; admins changing someone else's don't
        users.verify_password(
            user, ctx.get_param_as_string("currentPassword", default="")
        )
    if ctx.has_param("password"):
        auth.verify_privilege(ctx.user, "users:edit:%s:pass" % infix)
        if not own:
            users.verify_rank_not_above(user, ctx.user)
        users.update_user_password(user, ctx.get_param_as_string("password"))
        # a new password signs out every other device
        user_tokens.delete_other_tokens(
            user, ctx.user_token if infix == "self" else None
        )
    if ctx.has_param("email"):
        auth.verify_privilege(ctx.user, "users:edit:%s:email" % infix)
        users.update_user_email(user, ctx.get_param_as_string("email"))
    if ctx.has_param("rank"):
        auth.verify_privilege(ctx.user, "users:edit:%s:rank" % infix)
        users.update_user_rank(user, ctx.get_param_as_string("rank"), ctx.user)
        if user.rank == model.User.RANK_STATS:
            # it can't sign in, so devices already signed in end too
            user_tokens.delete_other_tokens(user)
    if ctx.has_param("avatarStyle"):
        auth.verify_privilege(ctx.user, "users:edit:%s:avatar" % infix)
        users.update_user_avatar(
            user,
            ctx.get_param_as_string("avatarStyle"),
            ctx.get_file("avatar", default=b""),
        )
    ctx.session.commit()
    return _serialize(ctx, user)


@rest.routes.delete("/user/(?P<user_name>[^/]+)/?")
def delete_user(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    user = users.get_user_by_name(params["user_name"])
    versions.verify_version(user, ctx)
    infix = "self" if ctx.user.user_id == user.user_id else "any"
    auth.verify_privilege(ctx.user, "users:delete:%s" % infix)
    if infix == "self":
        try:
            users.verify_password(
                user, ctx.get_param_as_string("password", default="")
            )
        except errors.ValidationError as ex:
            raise errors.ValidationError("Your password is wrong.") from ex
    if infix != "self":
        users.verify_rank_not_above(user, ctx.user)
    users.verify_not_last_administrator(user, own=infix == "self")
    drawing_tokens = practice_drawings.get_tokens_of_user(user)
    ctx.session.delete(user)
    ctx.session.commit()
    practice_drawings.delete_files(drawing_tokens)
    return {}
