from datetime import datetime, timedelta
from unittest.mock import patch

import pytest

from pinako import api, db, errors, model
from pinako.func import auth, password_reset, user_tokens


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "secret": "x",
            "domain": "http://example.com",
            "name": "Test instance",
            "password_regex": "^.{5,}$",
            "password_reset_expiry": 3600,
            "smtp": {
                "host": "mail.example.com",
                "from": "noreply@example.com",
            },
        }
    )


@pytest.fixture
def user(user_factory):
    user = user_factory(
        name="u1", rank=model.User.RANK_REGULAR, email="user@example.com"
    )
    db.session.add(user)
    db.session.flush()
    return user


def _request(context_factory, name):
    with patch("pinako.func.mailer.send_mail") as send:
        result = api.password_reset_api.request_password_reset(
            context_factory(params={"user": name})
        )
    assert result == {}
    return send


def test_request_sends_a_link(context_factory, user):
    send = _request(context_factory, "user@example.com")
    sender, to, subject, body = send.call_args[0]
    assert (sender, to) == ("noreply@example.com", "user@example.com")
    assert subject == "Reset your Test instance password"
    assert "http://example.com/reset-password/u1." in body
    assert "ignore this email" in body
    token = body.split("/reset-password/")[1].split()[0]
    assert password_reset.check_token(token) is user
    assert user.last_reset_mail_time is not None


def test_request_says_nothing_about_accounts(
    context_factory, user, user_factory
):
    db.session.add(user_factory(name="nomail", email=None))
    db.session.flush()
    for name in ("nobody", "nomail"):
        assert not _request(context_factory, name).called


def test_request_once_a_minute(context_factory, user):
    assert _request(context_factory, "u1").called
    assert not _request(context_factory, "u1").called
    user.last_reset_mail_time = datetime.utcnow() - timedelta(minutes=2)
    assert _request(context_factory, "u1").called


def test_request_without_mail(config_injector, context_factory, user):
    config_injector({"secret": "x", "smtp": {"host": ""}})
    with pytest.raises(password_reset.MailOffError):
        api.password_reset_api.request_password_reset(
            context_factory(params={"user": "u1"})
        )


def test_request_without_site_address(config_injector, context_factory, user):
    """The link is never built from the request's own headers."""
    config_injector(
        {
            "secret": "x",
            "domain": None,
            "smtp": {"host": "mail.example.com", "from": "a@example.com"},
        }
    )
    with patch("pinako.func.mailer.send_mail") as send:
        with pytest.raises(password_reset.MailOffError):
            api.password_reset_api.request_password_reset(
                context_factory(
                    params={"user": "u1"},
                    headers={"Origin": "http://evil.example"},
                )
            )
    assert not send.called


def test_request_mail_error(context_factory, user):
    with patch("pinako.func.mailer.send_mail", side_effect=OSError("refused")):
        with pytest.raises(password_reset.MailFailedError):
            api.password_reset_api.request_password_reset(
                context_factory(params={"user": "u1"})
            )
    # a failed send doesn't count against the minute
    assert user.last_reset_mail_time is None


def test_check_token(context_factory, user):
    token = password_reset.make_token(user)
    result = api.password_reset_api.check_password_reset(
        context_factory(), {"token": token}
    )
    assert result == {"user": "u1"}
    for bad in ("", "nonsense", token + "0", "u2" + token[2:]):
        with pytest.raises(password_reset.InvalidResetTokenError):
            api.password_reset_api.check_password_reset(
                context_factory(), {"token": bad}
            )


def test_token_expires(user):
    token = password_reset.make_token(user, now=1000)
    assert password_reset.check_token(token, now=4500) is user
    with pytest.raises(password_reset.InvalidResetTokenError):
        password_reset.check_token(token, now=4601)


def test_email_change_voids_links(user):
    token = password_reset.make_token(user)
    user.email = "other@example.com"
    with pytest.raises(password_reset.InvalidResetTokenError):
        password_reset.check_token(token)


def test_finish_sets_password_and_signs_out(
    context_factory, user, user_token_factory
):
    db.session.add_all([user_token_factory(user=user) for _ in range(2)])
    db.session.flush()
    token = password_reset.make_token(user)
    other = password_reset.make_token(user)
    with pytest.raises(errors.ValidationError):
        # the server's password rules
        api.password_reset_api.finish_password_reset(
            context_factory(params={"password": "abc"}), {"token": token}
        )
    result = api.password_reset_api.finish_password_reset(
        context_factory(params={"password": "new password"}),
        {"token": token},
    )
    assert result == {"user": "u1"}
    assert user_tokens.get_user_tokens(user) == []
    assert auth.is_valid_password(user, "new password")
    # used: this link and any other open one stop working
    for used in (token, other):
        with pytest.raises(password_reset.InvalidResetTokenError):
            api.password_reset_api.finish_password_reset(
                context_factory(params={"password": "again123"}),
                {"token": used},
            )
