from urllib.parse import parse_qs, urlsplit

import pytest

from pinako import api, db, errors, model
from pinako.func import file_access


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "secret": "test",
            "privileges": {
                "items:view": model.User.RANK_REGULAR,
                "items:reverse_search": model.User.RANK_REGULAR,
            },
        }
    )


def _set_cookie(ctx):
    ((name, value),) = ctx.response_headers
    assert name == "set-cookie"
    return value


@pytest.fixture
def signed_in(context_factory, user_token_factory):
    def factory(**kwargs):
        ctx = context_factory(**kwargs)
        ctx.user_token = user_token_factory(token="tok")
        ctx.user = ctx.user_token.user
        return ctx

    return factory


def test_opening_until_the_browser_closes(signed_in):
    ctx = signed_in()
    api.file_access_api.open_file_access(ctx)
    cookie = _set_cookie(ctx)
    assert "HttpOnly" in cookie
    assert "SameSite=Lax" in cookie
    assert "Max-Age" not in cookie
    assert "Secure" not in cookie
    assert file_access.read_cookie(cookie.split(";")[0]) == (
        ctx.user.name,
        "tok",
    )


def test_opening_for_longer_over_https(signed_in):
    ctx = signed_in(
        params={"remember": True}, headers={"X-Forwarded-Proto": "https"}
    )
    api.file_access_api.open_file_access(ctx)
    assert "Max-Age=31536000" in _set_cookie(ctx)
    assert _set_cookie(ctx).endswith("; Secure")


def test_opening_with_a_password(context_factory, user_factory):
    with pytest.raises(errors.ValidationError):
        api.file_access_api.open_file_access(
            context_factory(user=user_factory())
        )


def test_closing(context_factory):
    ctx = context_factory()
    api.file_access_api.close_file_access(ctx)
    assert "pinako_files=;" in _set_cookie(ctx)
    assert "Max-Age=0" in _set_cookie(ctx)


@pytest.mark.parametrize(
    "header",
    ["", "other=1", "pinako_files=", "pinako_files=%%", "pinako_files=YWJj"],
)
def test_reading_bad_cookies(header):
    assert file_access.read_cookie(header) is None


def test_checking(context_factory, signed_in):
    assert api.file_access_api.check_file_access(signed_in()) == {}
    with pytest.raises(errors.NotSignedInError):
        api.file_access_api.check_file_access(context_factory())


def _check_link(context_factory, url, path=None):
    parts = urlsplit(url)
    query = parse_qs(parts.query)
    ctx = context_factory(
        headers={
            "X-File-Path": path or "/" + parts.path,
            "X-File-Expires": query["expires"][0],
            "X-File-Signature": query["signature"][0],
        }
    )
    return api.file_access_api.check_file_access(ctx)


def test_search_link(
    context_factory, user_factory, item_factory, fake_datetime
):
    item = item_factory(id=1)
    item.mime_type = "image/png"
    db.session.add(item)
    db.session.flush()
    with fake_datetime("2026-01-01 12:00:00"):
        url = api.item_api.create_item_search_link(
            context_factory(user=user_factory()), {"item_id": "1"}
        )["url"]
        assert url.startswith("data/items/1_")
        assert _check_link(context_factory, url) == {}
        with pytest.raises(errors.NotSignedInError):
            _check_link(context_factory, url, "/data/items/2_abc.png")
        with pytest.raises(errors.NotSignedInError):
            _check_link(context_factory, url.replace("signature=", "signature=0"))
        later = url.replace("expires=", "expires=9")
        with pytest.raises(errors.NotSignedInError):
            _check_link(context_factory, later)
    with fake_datetime("2026-01-01 12:00:59"):
        assert _check_link(context_factory, url) == {}
    with fake_datetime("2026-01-01 12:01:01"):
        with pytest.raises(errors.NotSignedInError):
            _check_link(context_factory, url)


def test_search_link_without_privileges(context_factory, user_factory):
    with pytest.raises(errors.AuthError):
        api.item_api.create_item_search_link(
            context_factory(
                user=user_factory(rank=model.User.RANK_RESTRICTED)
            ),
            {"item_id": "1"},
        )
