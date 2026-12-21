import base64
from datetime import datetime

import pytest

from pinako import api, db, errors, rest
from pinako.func import auth, file_access
from pinako.middleware import authenticator
from pinako.rest import access
from pinako.rest.errors import HttpBadRequest


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector({"secret": "test"})


@pytest.fixture
def user(user_factory):
    password_hash = auth.get_password_hash("salt", "pass")
    user = user_factory(
        name="Ann", password_salt="salt", password_hash=password_hash
    )
    db.session.add(user)
    db.session.flush()
    return user


@pytest.fixture
def user_token(user, user_token_factory):
    user_token = user_token_factory(user=user, token="tok")
    db.session.add(user_token)
    db.session.flush()
    return user_token


def _header(kind, credentials):
    encoded = base64.b64encode(credentials.encode()).decode()
    return {"Authorization": "%s %s" % (kind, encoded)}


def _cookie(user_name, token):
    header = file_access.make_cookie(user_name, token, False, False)
    return {"Cookie": "other=1; " + header.split(";")[0]}


def test_no_header(context_factory):
    with pytest.raises(errors.NotSignedInError):
        authenticator.process_request(context_factory())


def test_no_header_on_public_route(context_factory):
    ctx = context_factory()
    ctx.handler = api.info_api.get_info
    authenticator.process_request(ctx)
    assert not ctx.signed_in


def test_password(context_factory, user):
    ctx = context_factory(headers=_header("Basic", "ann:pass"))
    authenticator.process_request(ctx)
    assert ctx.signed_in
    assert ctx.user == user
    assert ctx.user_token is None


def test_token(context_factory, user, user_token):
    ctx = context_factory(headers=_header("Token", "ann:tok"))
    authenticator.process_request(ctx)
    assert ctx.user == user
    assert ctx.user_token == user_token


def test_bump_login(context_factory, user, user_token):
    ctx = context_factory(
        headers=_header("Token", "ann:tok"), params={"bump-login": "true"}
    )
    authenticator.process_request(ctx)
    assert user.last_login_time is not None
    assert user_token.last_usage_time is not None


@pytest.mark.parametrize("public", [True, False])
@pytest.mark.parametrize(
    "kind,credentials",
    [
        ("Basic", "ann:wrong"),
        ("Basic", "bob:pass"),
        ("Token", "ann:wrong"),
        ("Token", "bob:tok"),
    ],
)
def test_wrong_credentials(
    context_factory, user_token, kind, credentials, public
):
    ctx = context_factory(headers=_header(kind, credentials))
    ctx.handler = api.info_api.get_info if public else None
    with pytest.raises(errors.NotSignedInError):
        authenticator.process_request(ctx)


def test_wrong_name_looks_like_wrong_password(context_factory, user):
    messages = set()
    for credentials in ("ann:wrong", "bob:pass"):
        with pytest.raises(errors.NotSignedInError) as ex:
            authenticator.process_request(
                context_factory(headers=_header("Basic", credentials))
            )
        messages.add(str(ex.value))
    assert len(messages) == 1


def test_expired_token(context_factory, user_token):
    user_token.expiration_time = datetime(1998, 1, 1)
    with pytest.raises(errors.NotSignedInError):
        authenticator.process_request(
            context_factory(headers=_header("Token", "ann:tok"))
        )


@pytest.mark.parametrize("value", ["Secret SuperSecretValue", "Basic", "?"])
def test_bad_header(context_factory, value):
    with pytest.raises(HttpBadRequest):
        authenticator.process_request(
            context_factory(headers={"Authorization": value})
        )


def test_cookie_opens_files_and_zips(context_factory, user, user_token):
    for handler in (
        api.file_access_api.check_file_access,
        api.download_api.get_zip_export,
    ):
        ctx = context_factory(headers=_cookie("Ann", "tok"))
        ctx.handler = handler
        authenticator.process_request(ctx)
        assert ctx.user == user


def test_cookie_opens_nothing_else(context_factory, user_token):
    accepting = [
        handler
        for methods in rest.routes.routes.values()
        for handler in methods.values()
        if access.accepts_cookie(handler)
    ]
    assert set(accepting) == {
        api.file_access_api.check_file_access,
        api.download_api.get_zip_export,
    }
    ctx = context_factory(headers=_cookie("Ann", "tok"))
    ctx.handler = api.item_api.get_items
    with pytest.raises(errors.NotSignedInError):
        authenticator.process_request(ctx)


def test_revoked_cookie(context_factory, user):
    ctx = context_factory(headers=_cookie("Ann", "tok"))
    ctx.handler = api.download_api.get_zip_export
    with pytest.raises(errors.NotSignedInError):
        authenticator.process_request(ctx)


def test_every_other_route_needs_signing_in(context_factory):
    public = set()
    for url, methods in rest.routes.routes.items():
        for method, handler in methods.items():
            ctx = context_factory()
            ctx.handler = handler
            try:
                authenticator.process_request(ctx)
                public.add((method, url))
            except errors.NotSignedInError:
                pass
    assert public == {
        ("GET", "/info/?"),
        ("POST", "/users/?"),
        ("POST", "/password-reset/?"),
        ("GET", "/password-reset/(?P<token>[^/]+)/?"),
        ("POST", "/password-reset/(?P<token>[^/]+)/?"),
        ("GET", "/file-access/?"),
        ("DELETE", "/file-access/?"),
    }
