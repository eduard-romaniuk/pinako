"""
Access to the image files nginx serves from /data/.

Image tags can't send the API's Authorization header, so the web client also
gets a cookie holding its token. nginx asks GET /file-access about every file;
that accepts the cookie, the header, or a link signed for that one file.
"""

import base64
import hashlib
import hmac
import secrets
import time
from http.cookies import CookieError, SimpleCookie
from typing import Optional, Tuple

from pinako.func import files

COOKIE_NAME = "pinako_files"
COOKIE_MAX_AGE = 365 * 24 * 60 * 60
LINK_SECONDS = 60

# Links are so short-lived that they may as well end with the server process;
# that way they don't depend on the configured secret being a good one.
_link_key = secrets.token_bytes(32)


def make_cookie(
    user_name: str, token: str, remember: bool, secure: bool
) -> str:
    """The Set-Cookie value; without `remember` it ends with the browser."""
    value = base64.urlsafe_b64encode(
        ("%s:%s" % (user_name, token)).encode("utf-8")
    ).decode("ascii")
    return _cookie(
        value.rstrip("="), COOKIE_MAX_AGE if remember else None, secure
    )


def make_expired_cookie(secure: bool) -> str:
    return _cookie("", 0, secure)


def _cookie(value: str, max_age: Optional[int], secure: bool) -> str:
    parts = ["%s=%s" % (COOKIE_NAME, value), "Path=/"]
    if max_age is not None:
        parts.append("Max-Age=%d" % max_age)
    parts += ["HttpOnly", "SameSite=Lax"]
    if secure:
        parts.append("Secure")
    return "; ".join(parts)


def read_cookie(header: str) -> Optional[Tuple[str, str]]:
    """The user name and token in a Cookie header, if there are any."""
    try:
        morsel = SimpleCookie(header).get(COOKIE_NAME)
        if morsel is None or not morsel.value:
            return None
        value = morsel.value + "=" * (-len(morsel.value) % 4)
        user_name, token = (
            base64.urlsafe_b64decode(value.encode("ascii"))
            .decode("utf-8")
            .split(":", 1)
        )
        return user_name, token
    except (CookieError, ValueError):
        return None


def _sign(path: str, expires: int) -> str:
    return hmac.new(
        _link_key,
        msg=("%d:%s" % (expires, path)).encode("utf-8"),
        digestmod=hashlib.sha256,
    ).hexdigest()


def make_link(url: str) -> str:
    """A link to one file that works without signing in, for a minute."""
    url = url.split("?", 1)[0]
    expires = int(time.time()) + LINK_SECONDS
    return "%s?expires=%d&signature=%s" % (
        url,
        expires,
        _sign(url[len(files.BASE_URL) :], expires),
    )


def is_valid_link(uri: str, expires: str, signature: str) -> bool:
    """Check a signed link; `uri` is the file's path as nginx serves it."""
    prefix = "/" + files.BASE_URL
    if not signature or not expires.isdecimal() or not uri.startswith(prefix):
        return False
    if int(expires) < time.time():
        return False
    return hmac.compare_digest(
        _sign(uri[len(prefix) :], int(expires)).encode("ascii"),
        signature.encode("utf-8"),
    )
