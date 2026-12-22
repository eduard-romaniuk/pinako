"""Pixiv artworks without a Pixiv login.

gallery-dl only reads Pixiv with an account's refresh token. The website
itself tells anyone the details of most artworks, and the image server
gives out the original files to requests that say they come from Pixiv, so
Pinako can get the originals by itself when gallery-dl can't.
"""

import json
import re
import time
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import unquote

from pinako import errors
from pinako.func import mime, net

SITE = "https://www.pixiv.net/"
# the image server refuses requests from anywhere else
REFERER = SITE
# the website turns away anything that doesn't look like a browser
BROWSER = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) "
    "Gecko/20100101 Firefox/140.0"
)
ANIMATION = 2  # the website's illustType of an ugoira
EXTENSIONS = ("jpg", "png", "gif")

_ARTWORK = re.compile(
    r"https?://(?:www\.|touch\.)?pixiv\.net/"
    r"(?:(?:en/)?artworks/|i/|member_illust\.php\?(?:[^#]*&)?illust_id=)"
    r"(\d+)",
    re.IGNORECASE,
)
# every size of an image has the same date and name in its address:
# .../c/250x250_80_a2/img-master/img/2024/01/02/03/04/05/123_p0_square1200.jpg
# .../img-original/img/2024/01/02/03/04/05/123_p0.png
_IMAGE = re.compile(
    r"https?://i\.pximg\.net/(?P<size>.*?)/?"
    r"img/(?P<date>\d{4}(?:/\d\d){5})/"
    r"(?P<name>(?P<id>\d+)(?:-[0-9a-z]+)?)_p(?P<page>\d+)"
    r"[^/?#]*\.(?P<ext>\w+)",
    re.IGNORECASE,
)


class PixivError(errors.ProcessingError):
    pass


@dataclass
class PixivFile:
    content: bytes
    url: str  # the original's address
    meta: Dict[str, Any]  # named as gallery-dl names them


def artwork_url(artwork: str) -> str:
    return SITE + "artworks/" + artwork


def artwork_of(url: str) -> Optional[str]:
    """The id of the artwork whose page this is."""
    match = _ARTWORK.match(url)
    return match.group(1) if match else None


def image_of(url: str) -> Optional[Tuple[str, int]]:
    """(artwork id, page counted from 0) of an artwork's image, at any
    size."""
    match = _IMAGE.match(url)
    return (match.group("id"), int(match.group("page"))) if match else None


def is_pixiv_image(url: str) -> bool:
    return re.match(r"https?://i\.pximg\.net/", url, re.I) is not None


def originals(url: str, page: Optional[int] = None) -> List[str]:
    """The addresses the original of an image can have (its file type isn't
    known from a smaller copy), or of another page of the same artwork.
    Empty for anything but an artwork's image."""
    match = _IMAGE.match(url)
    if not match:
        return []
    if page is None:
        page = int(match.group("page"))
    base = "https://i.pximg.net/img-original/img/%s/%s_p%d." % (
        match.group("date"),
        match.group("name"),
        page,
    )
    extensions = list(EXTENSIONS)
    if match.group("size").lower() == "img-original":
        # the likely one first
        known = match.group("ext").lower()
        extensions = [known] + [e for e in extensions if e != known]
    return [base + ext for ext in extensions]


def download_original(url: str, page: Optional[int] = None) -> PixivFile:
    """The original of an image, given the address of any size of it."""
    error = None  # type: Optional[net.DownloadError]
    for candidate in originals(url, page):
        try:
            content = net.download(candidate, referer=REFERER)
        except net.DownloadTooLargeError:
            raise
        except net.DownloadError as ex:
            error = ex
            continue
        if mime.is_image(mime.get_mime_type(content)):
            return PixivFile(content, candidate, {"category": "pixiv"})
    raise error or PixivError("Pixiv has no original of this image.")


def _ask(path: str) -> Any:
    try:
        answer = json.loads(
            net.download(
                SITE + "ajax/illust/" + path,
                referer=REFERER,
                user_agent=BROWSER,
            )
        )
        if not answer.get("error"):
            return answer["body"]
    except (net.DownloadError, ValueError, KeyError, AttributeError) as ex:
        raise PixivError("Pixiv didn't show this artwork. (%s)" % ex) from ex
    raise PixivError(
        "Pixiv didn't show this artwork. (%s)"
        % (answer.get("message") or "no reason given")
    )


def _caption(value: str) -> str:
    """Links in captions go through /jump.php?<address>."""
    return re.sub(
        r'href="/jump\.php\?([^"]+)"',
        lambda m: 'href="%s"' % unquote(m.group(1)),
        value,
    )


def _addresses(artwork: str, body: Dict[str, Any]) -> List[str]:
    """An address of each page of an artwork: its original where the site
    tells it. It leaves them out for artworks only shown to signed-in
    people, though a thumbnail among the artist's works may remain."""
    count = int(body.get("pageCount") or 1)
    try:
        pages = [(p.get("urls") or {}) for p in _ask(artwork + "/pages")]
    except PixivError:
        pages = []
    found = [p.get("original") or p.get("regular") for p in pages]
    if len(found) == count and all(image_of(u or "") for u in found):
        return found
    urls = dict(body.get("urls") or {})
    listed = (body.get("userIllusts") or {}).get(artwork) or {}
    for url in (urls.get("original"), *urls.values(), listed.get("url")):
        if url and image_of(url):
            return [originals(url, page)[0] for page in range(count)]
    raise PixivError(
        "Pixiv only shows this artwork to people who are signed in."
    )


def _artwork(url: str) -> Tuple[str, Dict[str, Any], List[str]]:
    image = image_of(url)
    artwork = image[0] if image else artwork_of(url)
    if not artwork:
        raise PixivError("Not a Pixiv artwork.")
    body = _ask(artwork)
    if body.get("illustType") == ANIMATION:
        raise PixivError(
            "This Pixiv artwork is an animation, which Pinako can't save."
        )
    return artwork, body, _addresses(artwork, body)


def count_images(url: str) -> int:
    return len(_artwork(url)[2])


def fetch(url: str, indexes: List[int], timeout: float) -> List[PixivFile]:
    """The originals of an artwork's images at indexes, counted from 1 (ones
    it doesn't have are left out)."""
    deadline = time.monotonic() + timeout
    artwork, body, addresses = _artwork(url)
    ret = []
    error = None  # type: Optional[Exception]
    for index in indexes:
        if not 1 <= index <= len(addresses):
            continue
        if time.monotonic() > deadline:
            raise PixivError("Pixiv took too long for this artwork.")
        try:
            file = download_original(addresses[index - 1])
        except (net.DownloadError, PixivError) as ex:
            error = ex
            continue
        file.meta.update(
            {
                "id": artwork,
                "title": body.get("illustTitle") or "",
                "caption": _caption(body.get("illustComment") or ""),
            }
        )
        ret.append(file)
    if error and not ret:
        raise error
    return ret
