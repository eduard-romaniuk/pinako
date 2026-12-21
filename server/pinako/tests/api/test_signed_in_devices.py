from datetime import datetime, timedelta

import pytest

from pinako import api, db, errors, model
from pinako.func import auth, user_tokens
from pinako.middleware import authenticator


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "secret": "test",
            "sign_in_days": 30,
            "password_regex": ".{3,}",
            "privileges": {
                "user_tokens:list:self": model.User.RANK_REGULAR,
                "user_tokens:create:self": model.User.RANK_REGULAR,
                "user_tokens:delete:self": model.User.RANK_REGULAR,
                "user_tokens:delete:any": model.User.RANK_ADMINISTRATOR,
                "users:edit:self:pass": model.User.RANK_REGULAR,
                "users:edit:any:pass": model.User.RANK_MODERATOR,
            },
            "thumbnails": {"avatar_width": 200},
        }
    )


@pytest.fixture
def user(user_factory):
    password_hash = auth.get_password_hash("salt", "pass")
    user = user_factory(
        name="ann", password_salt="salt", password_hash=password_hash
    )
    db.session.add(user)
    db.session.flush()
    return user


def _token(user_token_factory, user, token, **kwargs):
    t = user_token_factory(user=user, token=token, **kwargs)
    db.session.add(t)
    db.session.flush()
    return t


def _ctx(context_factory, user, token=None, params=None, env=None):
    ctx = context_factory(params=params or {}, user=user)
    ctx.user_token = token
    ctx.env.update(env or {})
    return ctx


def test_sign_in_stores_agent_and_ip(user, context_factory):
    ctx = _ctx(
        context_factory,
        user,
        params={"enabled": True},
        env={
            "HTTP_USER_AGENT": "Mozilla/5.0 Firefox/130.0",
            "HTTP_X_FORWARDED_FOR": "6.6.6.6, 192.168.1.20",
            "REMOTE_ADDR": "172.18.0.5",
        },
    )
    result = api.user_token_api.create_user_token(ctx, {"user_name": "ann"})
    assert result["userAgent"] == "Mozilla/5.0 Firefox/130.0"
    # the last entry is the one our nginx added
    assert result["lastIp"] == "192.168.1.20"


def test_ip_falls_back_to_the_socket_address(context_factory, user):
    ctx = _ctx(context_factory, user, env={"REMOTE_ADDR": "10.1.1.1"})
    assert user_tokens.client_ip(ctx) == "10.1.1.1"


def test_use_is_written_at_most_every_five_minutes(
    user, user_token_factory, context_factory
):
    old = datetime.utcnow() - timedelta(minutes=10)
    token = _token(user_token_factory, user, "t", last_usage_time=old)
    ctx = _ctx(context_factory, user, env={"REMOTE_ADDR": "10.0.0.2"})
    assert user_tokens.touch(token, ctx) is True
    assert token.last_ip == "10.0.0.2"
    assert token.last_usage_time > old
    ctx = _ctx(context_factory, user, env={"REMOTE_ADDR": "10.0.0.3"})
    assert user_tokens.touch(token, ctx) is False
    assert token.last_ip == "10.0.0.2"


def test_list_marks_the_current_sign_in(
    user, user_token_factory, context_factory
):
    mine = _token(user_token_factory, user, "a")
    _token(user_token_factory, user, "b")
    result = api.user_token_api.get_user_tokens(
        _ctx(context_factory, user, token=mine), {"user_name": "ann"}
    )
    current = {r["token"]: r["current"] for r in result["results"]}
    assert current == {"a": True, "b": False}


def test_sign_out_all_other_devices(user, user_token_factory, context_factory):
    mine = _token(user_token_factory, user, "a")
    _token(user_token_factory, user, "b")
    _token(user_token_factory, user, "c")
    result = api.user_token_api.delete_user_tokens(
        _ctx(
            context_factory,
            user,
            token=mine,
            params={"except-current": "true"},
        ),
        {"user_name": "ann"},
    )
    assert result == {"deleted": 2}
    left = [t.token for t in db.session.query(model.UserToken).all()]
    assert left == ["a"]


def test_sign_out_others_needs_privilege_for_someone_else(
    user, user_factory, user_token_factory, context_factory
):
    other = user_factory(name="bob")
    db.session.add(other)
    db.session.flush()
    with pytest.raises(errors.AuthError):
        api.user_token_api.delete_user_tokens(
            _ctx(context_factory, user), {"user_name": "bob"}
        )


def test_password_change_signs_out_other_devices(
    user, user_token_factory, context_factory
):
    mine = _token(user_token_factory, user, "a")
    _token(user_token_factory, user, "b")
    api.user_api.update_user(
        _ctx(
            context_factory,
            user,
            token=mine,
            params={
                "version": 1,
                "password": "secret",
                "currentPassword": "pass",
            },
        ),
        {"user_name": "ann"},
    )
    left = [t.token for t in db.session.query(model.UserToken).all()]
    assert left == ["a"]


def test_unused_sign_ins_end_and_are_removed(
    user, user_token_factory, context_factory
):
    stale = _token(
        user_token_factory,
        user,
        "old",
        last_usage_time=datetime.utcnow() - timedelta(days=31),
    )
    _token(user_token_factory, user, "new")
    with pytest.raises(errors.NotSignedInError):
        authenticator._authenticate_token("ann", "old")
    assert user_tokens.is_stale(stale)
    assert user_tokens.delete_stale_tokens() == 1
    left = [t.token for t in db.session.query(model.UserToken).all()]
    assert left == ["new"]
