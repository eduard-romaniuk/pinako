from datetime import timedelta
from typing import Any, Callable, Dict, List, Optional

import pytz
import sqlalchemy as sa
from pyrfc3339 import parser as rfc3339_parser

from pinako import db, errors, model, rest
from pinako.func import auth, serialization, users, util


class InvalidExpirationError(errors.ValidationError):
    pass


class InvalidNoteError(errors.ValidationError):
    pass


# last use and IP are written at most this often per sign-in
USAGE_WRITE_EVERY = timedelta(minutes=5)


class UserTokenSerializer(serialization.BaseSerializer):
    def __init__(
        self,
        user_token: model.UserToken,
        auth_user: model.User,
        current_token: Optional[model.UserToken] = None,
    ) -> None:
        self.user_token = user_token
        self.auth_user = auth_user
        self.current_token = current_token

    def _serializers(self) -> Dict[str, Callable[[], Any]]:
        return {
            "user": self.serialize_user,
            "token": self.serialize_token,
            "note": self.serialize_note,
            "enabled": self.serialize_enabled,
            "expirationTime": self.serialize_expiration_time,
            "creationTime": self.serialize_creation_time,
            "lastEditTime": self.serialize_last_edit_time,
            "lastUsageTime": self.serialize_last_usage_time,
            "version": self.serialize_version,
            "userAgent": self.serialize_user_agent,
            "lastIp": self.serialize_last_ip,
            "current": self.serialize_current,
        }

    def serialize_user_agent(self) -> Any:
        return self.user_token.user_agent

    def serialize_last_ip(self) -> Any:
        return self.user_token.last_ip

    def serialize_current(self) -> Any:
        return (
            self.current_token is not None
            and self.current_token.user_token_id
            == self.user_token.user_token_id
        )

    def serialize_user(self) -> Any:
        return users.serialize_micro_user(self.user_token.user, self.auth_user)

    def serialize_creation_time(self) -> Any:
        return self.user_token.creation_time

    def serialize_last_edit_time(self) -> Any:
        return self.user_token.last_edit_time

    def serialize_last_usage_time(self) -> Any:
        return self.user_token.last_usage_time

    def serialize_token(self) -> Any:
        return self.user_token.token

    def serialize_note(self) -> Any:
        return self.user_token.note

    def serialize_enabled(self) -> Any:
        return self.user_token.enabled

    def serialize_expiration_time(self) -> Any:
        return self.user_token.expiration_time

    def serialize_version(self) -> Any:
        return self.user_token.version


def serialize_user_token(
    user_token: Optional[model.UserToken],
    auth_user: model.User,
    options: List[str] = [],
    current_token: Optional[model.UserToken] = None,
) -> Optional[rest.Response]:
    if not user_token:
        return None
    return UserTokenSerializer(user_token, auth_user, current_token).serialize(
        options
    )


def get_by_user_and_token(user: model.User, token: str) -> model.UserToken:
    return (
        db.session.query(model.UserToken)
        .filter(model.UserToken.user_id == user.user_id)
        .filter(model.UserToken.token == token)
        .one_or_none()
    )


def get_user_tokens(user: model.User) -> List[model.UserToken]:
    assert user
    return (
        db.session.query(model.UserToken)
        .filter(model.UserToken.user_id == user.user_id)
        .all()
    )


def create_user_token(user: model.User, enabled: bool) -> model.UserToken:
    assert user
    user_token = model.UserToken()
    user_token.user = user
    user_token.token = auth.generate_authorization_token()
    user_token.enabled = enabled
    user_token.creation_time = util.utcnow()
    user_token.last_usage_time = util.utcnow()
    return user_token


def update_user_token_enabled(
    user_token: model.UserToken, enabled: bool
) -> None:
    assert user_token
    user_token.enabled = enabled
    update_user_token_edit_time(user_token)


def update_user_token_edit_time(user_token: model.UserToken) -> None:
    assert user_token
    user_token.last_edit_time = util.utcnow()


def update_user_token_expiration_time(
    user_token: model.UserToken, expiration_time_str: str
) -> None:
    assert user_token
    try:
        expiration_time = rfc3339_parser.parse(expiration_time_str, utc=True)
        expiration_time = expiration_time.astimezone(pytz.UTC)
        if expiration_time < util.utcnow().replace(tzinfo=pytz.UTC):
            raise InvalidExpirationError(
                "Expiration cannot happen in the past"
            )
        user_token.expiration_time = expiration_time
        update_user_token_edit_time(user_token)
    except ValueError as ex:
        raise InvalidExpirationError(
            "Expiration is in an invalid format {}".format(expiration_time_str)
        ) from ex


def update_user_token_note(user_token: model.UserToken, note: str) -> None:
    assert user_token
    note = note.strip() if note is not None else ""
    note = None if len(note) == 0 else note
    if util.value_exceeds_column_size(note, model.UserToken.note):
        raise InvalidNoteError("Note is too long.")
    user_token.note = note
    update_user_token_edit_time(user_token)


def bump_usage_time(user_token: model.UserToken) -> None:
    assert user_token
    user_token.last_usage_time = util.utcnow()


def client_ip(ctx: rest.Context) -> Optional[str]:
    """The address a request came from.

    Behind Pinako's nginx that is the last X-Forwarded-For entry (nginx
    appends the address it saw; earlier ones are whatever the client sent).
    """
    forwarded = ctx.env.get("HTTP_X_FORWARDED_FOR") or ""
    parts = [p.strip() for p in forwarded.split(",") if p.strip()]
    ip = parts[-1] if parts else ctx.env.get("REMOTE_ADDR")
    return ip[:45] if ip else None


def record_client(user_token: model.UserToken, ctx: rest.Context) -> None:
    """Store what signed in and from where (at sign-in)."""
    agent = ctx.env.get("HTTP_USER_AGENT") or None
    user_token.user_agent = agent[:512] if agent else None
    user_token.last_ip = client_ip(ctx)


def touch(user_token: model.UserToken, ctx: rest.Context) -> bool:
    """Note a use of the sign-in; True when it changed (at most every 5 min)."""
    now = util.utcnow()
    ip = client_ip(ctx)
    last = user_token.last_usage_time
    if last is not None and now - last < USAGE_WRITE_EVERY:
        return False
    user_token.last_usage_time = now
    if ip:
        user_token.last_ip = ip
    return True


def sign_in_days() -> int:
    from pinako import config

    return int(config.config.get("sign_in_days") or 30)


def is_stale(user_token: model.UserToken) -> bool:
    """Not used for sign_in_days: the sign-in has ended."""
    last = user_token.last_usage_time or user_token.creation_time
    return last is not None and last < util.utcnow() - timedelta(
        days=sign_in_days()
    )


def delete_other_tokens(
    user: model.User, keep: Optional[model.UserToken] = None
) -> int:
    """End all of a user's sign-ins but `keep`; returns how many ended."""
    query = db.session.query(model.UserToken).filter(
        model.UserToken.user_id == user.user_id
    )
    if keep is not None and keep.user_token_id is not None:
        query = query.filter(
            model.UserToken.user_token_id != keep.user_token_id
        )
    return query.delete(synchronize_session=False)


def delete_stale_tokens() -> int:
    """Remove sign-ins nobody used for sign_in_days (the worker runs this)."""
    cutoff = util.utcnow() - timedelta(days=sign_in_days())
    return (
        db.session.query(model.UserToken)
        .filter(
            sa.func.coalesce(
                model.UserToken.last_usage_time,
                model.UserToken.creation_time,
            )
            < cutoff
        )
        .delete(synchronize_session=False)
    )
