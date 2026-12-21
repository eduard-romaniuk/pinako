from datetime import datetime
from unittest.mock import ANY, patch

import pytest

from pinako import api, db, errors, model
from pinako.func import users


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector({"privileges": {"users:create:any": "regular"}})


def test_creating_user(user_factory, context_factory, fake_datetime):
    user = user_factory()
    with patch("pinako.func.users.create_user"), patch(
        "pinako.func.users.update_user_name"
    ), patch("pinako.func.users.update_user_password"), patch(
        "pinako.func.users.update_user_email"
    ), patch(
        "pinako.func.users.update_user_rank"
    ), patch(
        "pinako.func.users.update_user_avatar"
    ), patch(
        "pinako.func.users.serialize_user"
    ), fake_datetime(
        "1969-02-12"
    ):
        users.serialize_user.return_value = "serialized user"
        users.create_user.return_value = user
        result = api.user_api.create_user(
            context_factory(
                params={
                    "name": "chewie1",
                    "email": "asd@asd.asd",
                    "password": "oks",
                    "rank": "moderator",
                    "avatarStyle": "manual",
                },
                files={"avatar": b"..."},
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )
        assert result == "serialized user"
        users.create_user.assert_called_once_with(
            "chewie1", "oks", "asd@asd.asd"
        )
        assert not users.update_user_name.called
        assert not users.update_user_password.called
        assert not users.update_user_email.called
        users.update_user_rank.assert_called_once_with(user, "moderator", ANY)
        users.update_user_avatar.assert_called_once_with(user, "manual", b"...")


@pytest.mark.parametrize("field", ["name", "password"])
def test_trying_to_omit_mandatory_field(user_factory, context_factory, field):
    params = {
        "name": "chewie",
        "email": "asd@asd.asd",
        "password": "oks",
    }
    user = user_factory()
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    del params[field]
    with patch("pinako.func.users.create_user"), pytest.raises(
        errors.MissingRequiredParameterError
    ):
        users.create_user.return_value = user
        api.user_api.create_user(
            context_factory(params=params, user=auth_user)
        )


@pytest.mark.parametrize("field", ["rank", "email", "avatarStyle"])
def test_omitting_optional_field(user_factory, context_factory, field):
    params = {
        "name": "chewie",
        "email": "asd@asd.asd",
        "password": "oks",
        "rank": "moderator",
        "avatarStyle": "gravatar",
    }
    del params[field]
    user = user_factory()
    auth_user = user_factory(rank=model.User.RANK_MODERATOR)
    with patch("pinako.func.users.create_user"), patch(
        "pinako.func.users.update_user_avatar"
    ), patch("pinako.func.users.serialize_user"):
        users.create_user.return_value = user
        api.user_api.create_user(
            context_factory(params=params, user=auth_user)
        )


def test_trying_to_create_user_without_privileges(
    context_factory, user_factory
):
    with pytest.raises(errors.AuthError):
        api.user_api.create_user(
            context_factory(
                params="whatever",
                user=user_factory(rank=model.User.RANK_RESTRICTED),
            )
        )


REGISTRATION = {
    "name": "chewie",
    "password": "oks",
}


def _register(context_factory, **params):
    with patch("pinako.func.users.create_user") as create_user, patch(
        "pinako.func.users.serialize_user"
    ), patch("pinako.func.users.update_user_rank"):
        create_user.side_effect = lambda *_args: _new_user()
        api.user_api.create_user(
            context_factory(params={**REGISTRATION, **params})
        )
        return create_user.called


def _new_user():
    user = model.User()
    user.name = "chewie"
    user.password_salt = user.password_hash = "dummy"
    user.rank = model.User.RANK_REGULAR
    user.creation_time = datetime(1997, 1, 1)
    return user


def test_registering_first_account(context_factory):
    assert _register(context_factory)


def test_registering_while_closed(context_factory, user_factory):
    db.session.add(user_factory())
    db.session.flush()
    with pytest.raises(errors.AuthError):
        _register(context_factory)


def test_registering_while_open(
    context_factory, user_factory, config_injector
):
    config_injector({"registration": True, "privileges": {}})
    db.session.add(user_factory())
    db.session.flush()
    assert _register(context_factory)


def test_registering_with_rank(context_factory):
    with pytest.raises(errors.AuthError):
        _register(context_factory, rank="administrator")
