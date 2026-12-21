"""Which site a source comes from, so the Filters panel can group by site."""

from typing import List, Optional, Tuple
from urllib.parse import urlsplit

# Sources that aren't web addresses, such as a book title.
OTHER = "other"

# (key, name, hosts). Subdomains of a host count as the same site. Keep the
# keys in step with the client's list in features/artists/sites.ts.
KNOWN: List[Tuple[str, str, List[str]]] = [
    ("pixiv", "Pixiv", ["pixiv.net", "pixiv.me", "pximg.net"]),
    ("fanbox", "Fanbox", ["fanbox.cc"]),
    ("x", "X", ["x.com", "twitter.com", "twimg.com"]),
    ("bluesky", "Bluesky", ["bsky.app"]),
    ("danbooru", "Danbooru", ["donmai.us"]),
    ("gelbooru", "Gelbooru", ["gelbooru.com"]),
    ("deviantart", "DeviantArt", ["deviantart.com"]),
    ("artstation", "ArtStation", ["artstation.com"]),
    ("instagram", "Instagram", ["instagram.com"]),
    ("tumblr", "Tumblr", ["tumblr.com"]),
    ("patreon", "Patreon", ["patreon.com"]),
    ("fantia", "Fantia", ["fantia.jp"]),
    ("skeb", "Skeb", ["skeb.jp"]),
    ("youtube", "YouTube", ["youtube.com", "youtu.be"]),
]

_NAMES = {key: name for key, name, _hosts in KNOWN}


def _host(text: str) -> Optional[str]:
    if any(c.isspace() for c in text):
        return None
    try:
        parts = urlsplit(text)
        host = parts.hostname
    except ValueError:
        return None
    if parts.scheme.lower() not in ("http", "https") or not host:
        return None
    return host.lower().rstrip(".") or None


def site_of(text: str) -> str:
    """The site key of a source: a known site's key, the host of any other
    address without "www." or "m.", or "other" for text that isn't a link."""
    host = _host(text)
    if not host:
        return OTHER
    for key, _name, hosts in KNOWN:
        for known in hosts:
            if host == known or host.endswith("." + known):
                return key
    for prefix in ("www.", "m."):
        if host.startswith(prefix) and len(host) > len(prefix):
            host = host[len(prefix) :]
            break
    return host


def url_key(text: str) -> Optional[str]:
    """What two addresses of the same page share, to find items saved from
    it: host without "www." or "m.", path without a trailing "/", and the
    query. None for text that isn't a link."""
    host = _host(text)
    if not host:
        return None
    parts = urlsplit(text.strip())
    for prefix in ("www.", "m."):
        if host.startswith(prefix) and len(host) > len(prefix):
            host = host[len(prefix) :]
            break
    key = host + parts.path.rstrip("/")
    if parts.query:
        key += "?" + parts.query
    return key


def site_name(key: str) -> str:
    """What to call a site in lists: the known site's name, else the host."""
    if key == OTHER:
        return "Other"
    return _NAMES.get(key, key)
