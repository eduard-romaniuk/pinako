from datetime import datetime, timedelta

import pytest

from pinako.func import auth


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector({"secret": "testSecret"})


def test_get_password_hash():
    result = auth.get_password_hash("testSalt", "pass")
    hash_parts = [part for part in result.split("$") if part]
    assert len(hash_parts) == 5
    assert hash_parts[0] == "argon2id"


def test_is_valid_password(user_factory):
    user = user_factory(
        password_salt="testSalt",
        password_hash=auth.get_password_hash("testSalt", "pass"),
    )
    assert auth.is_valid_password(user, "pass")
    assert not auth.is_valid_password(user, "other")


def test_hash_of_another_kind_is_no_password(user_factory):
    # e.g. a SHA-256 sum from a database that isn't Pinako's
    user = user_factory(password_salt="testSalt", password_hash="ab" * 32)
    assert not auth.is_valid_password(user, "pass")


def test_salts_differ():
    assert auth.create_salt() != auth.create_salt()
    assert len(auth.create_salt()) == 32


def test_is_valid_token(user_token_factory):
    user_token = user_token_factory()
    assert auth.is_valid_token(user_token)


def test_expired_token_is_invalid(user_token_factory):
    past_expiration = datetime.utcnow() - timedelta(minutes=30)
    user_token = user_token_factory(expiration_time=past_expiration)
    assert not auth.is_valid_token(user_token)


def test_disabled_token_is_invalid(user_token_factory):
    user_token = user_token_factory(enabled=False)
    assert not auth.is_valid_token(user_token)


def test_generate_authorization_token():
    result = auth.generate_authorization_token()
    assert result != auth.generate_authorization_token()
