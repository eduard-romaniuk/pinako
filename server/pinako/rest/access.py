"""Marks for routes that don't follow the usual rule: signed in, by header."""

from typing import TypeVar

T = TypeVar("T")


def public(handler: T) -> T:
    """Let a route answer people who aren't signed in."""
    setattr(handler, "public", True)
    return handler


def is_public(handler: object) -> bool:
    return getattr(handler, "public", False)


def cookie_auth(handler: T) -> T:
    """
    Let a route accept the file access cookie as a sign-in. Only for reading
    files: browsers send cookies on their own, also with requests that other
    sites make.
    """
    setattr(handler, "cookie_auth", True)
    return handler


def accepts_cookie(handler: object) -> bool:
    return getattr(handler, "cookie_auth", False)
