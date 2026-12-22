"""Saving from the browser extension: fetch a page or an image, skip what
the library already has, and create the items."""

import os
import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple
from urllib.parse import unquote, urlsplit

from pinako import db, errors, model
from pinako.func import (
    file_uploads,
    gallery_dl,
    items,
    net,
    pixiv,
    sites,
    util,
)

MAX_URLS = 200


class SiteFetchError(errors.ProcessingError):
    """Pinako couldn't download it; the browser may still be able to."""

    def __init__(self, message: str, can_send_from_browser: bool) -> None:
        super().__init__(
            message, {"canSendFromBrowser": can_send_from_browser}
        )


class TooManyUrlsError(errors.ValidationError):
    pass


class JobNotFoundError(errors.NotFoundError):
    pass


@dataclass
class Found:
    """The files to save, with what the library already has of them."""

    files: List[gallery_dl.FetchedFile] = field(default_factory=list)
    already: List[model.Item] = field(default_factory=list)
    same_file: bool = False


def _stem(url: str) -> str:
    """ "https://i.pximg.net/.../12345678_p0_master1200.jpg?x" ->
    "12345678_p0_master1200"."""
    try:
        path = urlsplit(url).path
    except ValueError:
        return ""
    base = unquote(path.rstrip("/").rsplit("/", 1)[-1])
    return os.path.splitext(base)[0].lower()


def pick_file(
    files: List[gallery_dl.FetchedFile], image: str
) -> Optional[gallery_dl.FetchedFile]:
    """The file of a post that the clicked image shows: the only one, or
    the one whose name on the site is part of the image's file name (pages
    show smaller copies such as 12345678_p0_master1200.jpg or
    sample-<md5>.jpg)."""
    if len(files) == 1:
        return files[0]
    stem = _stem(image)
    if not stem:
        return None
    for file in files:
        name = (file.site_name or os.path.splitext(file.name)[0]).lower()
        if name and name in stem:
            return file
    return None


def items_with_sources(urls: List[str]) -> Dict[str, model.Item]:
    """url -> an item (the oldest) that has it among its sources. For a
    Pixiv image of any size, one that has its original: a smaller copy
    saved earlier doesn't count."""
    keys = {}  # type: Dict[str, List[str]]
    for url in urls[:MAX_URLS]:
        found = [sites.url_key(u) for u in pixiv.originals(url) or [url]]
        if any(found):
            keys[url] = [key for key in found if key]
    if not keys:
        return {}
    rows = (
        db.session.query(model.ItemSource.match_key, model.Item)
        .join(model.Item, model.Item.item_id == model.ItemSource.item_id)
        .filter(model.ItemSource.match_key.in_({k for found in keys.values() for k in found}))
        .order_by(model.Item.item_id)
        .all()
    )
    by_key = {}  # type: Dict[str, model.Item]
    for key, item in rows:
        by_key.setdefault(key, item)
    return {
        url: by_key[key]
        for url, found in keys.items()
        for key in found
        if key in by_key
    }


def item_with_checksum(content: bytes) -> Optional[model.Item]:
    return (
        db.session.query(model.Item)
        .filter(model.Item.checksum == util.get_sha1(content))
        .first()
    )


# A file to save, with the address that tells whether it was saved before:
# the post's page for files gallery-dl found (see FetchedFile.saved_from),
# the image's own address for an image saved as it is (its page may hold many
# images).
Fetched = Tuple[gallery_dl.FetchedFile, Optional[str]]


def _image_itself(image: str, page: str) -> Fetched:
    if not image.lower().startswith(("http://", "https://")):
        raise SiteFetchError(
            "This image only exists in the browser.",
            can_send_from_browser=True,
        )
    try:
        file = gallery_dl._direct(image)
    except (gallery_dl.GalleryDlError, net.DownloadError) as ex:
        raise SiteFetchError(str(ex), can_send_from_browser=True) from ex
    file.sources = [page, image] if page != image else [image]
    return file, image


def is_small_copy(image: str) -> bool:
    """Whether the image's address alone tells there is a bigger one."""
    return image not in (pixiv.originals(image) or [image])


def _pixiv_original(image: str) -> Optional[gallery_dl.FetchedFile]:
    """The original of a Pixiv artwork's image: with the artwork's details,
    else worked out from the image's address."""
    artwork, index = pixiv.image_of(image)
    try:
        files = gallery_dl.fetch(
            pixiv.artwork_url(artwork), indexes=[index + 1]
        )[0]
        if files:
            return files[0]
    except (gallery_dl.GalleryDlError, net.DownloadError):
        pass
    try:
        return gallery_dl.pixiv_original(image)
    except (pixiv.PixivError, net.DownloadError):
        return None


def fetch(page: str, image: str, link: str = "") -> Tuple[List[Fetched], bool]:
    """The files to save of one image, and whether the image itself had to
    be saved though the page is one gallery-dl knows (a list of posts it
    couldn't match the image to, so likely a small copy). Tries the link
    around the image first (the post a list's thumbnail leads to), then
    the page, then the image itself, with the page as its source. A Pixiv
    image's address tells which artwork it is, wherever it's shown."""
    if pixiv.image_of(image):
        original = _pixiv_original(image)
        if original:
            return [(original, original.saved_from)], False
        return [_image_itself(image, page)], is_small_copy(image)
    recognised = False
    for url in dict.fromkeys(u for u in (link, page) if u):
        if pixiv.artwork_of(url):
            continue  # not one of the artwork's images: an avatar, an ad
        try:
            files = gallery_dl.fetch(url)[0]
        except (gallery_dl.GalleryDlError, net.DownloadError):
            continue
        recognised = recognised or any(
            f.site and f.site != "directlink" for f in files
        )
        picked = pick_file(files, image)
        if picked:
            return [(picked, picked.saved_from)], False
    return [_image_itself(image, page)], recognised


def fetch_page(
    page: str, first: int, count: int, indexes: Optional[List[int]] = None
) -> List[Fetched]:
    """Images first..first+count-1 that gallery-dl finds on a page, or the
    ones at indexes."""
    try:
        files = gallery_dl.fetch(
            page, first=first, count=count, indexes=indexes
        )[0]
    except (gallery_dl.GalleryDlError, net.DownloadError) as ex:
        raise SiteFetchError(str(ex), can_send_from_browser=False) from ex
    return [(f, f.saved_from) for f in files]


def from_token(token: str, page: str, image: str) -> Fetched:
    content = file_uploads.get(token)
    if not content:
        raise errors.MissingOrExpiredRequiredFileError(
            "The sent file has expired. Please send it again."
        )
    web_image = image.lower().startswith(("http://", "https://"))
    name = _stem(image) if web_image else ""
    sources = [page, image] if web_image and image != page else [page]
    file = gallery_dl.FetchedFile(
        content=content, name=name or "image", sources=sources
    )
    return file, image if web_image else None


def known_entries(
    entries: List[gallery_dl.Entry], force: bool
) -> Dict[int, model.Item]:
    """index -> item, for the images of a page the library has already:
    the same file (by MD5) always, the same post unless forced. A post
    with several images on the page counts by MD5 only, since saving one
    of them doesn't mean the others are saved."""
    found = {}  # type: Dict[int, model.Item]
    md5s = {e.md5 for e in entries if e.md5}
    if md5s:
        by_md5 = {
            item.checksum_md5: item
            for item in db.session.query(model.Item)
            .filter(model.Item.checksum_md5.in_(md5s))
            .all()
        }
        for e in entries:
            if e.md5 in by_md5:
                found[e.index] = by_md5[e.md5]
    if not force:
        per_post = {}  # type: Dict[str, int]
        for e in entries:
            if e.post:
                per_post[e.post] = per_post.get(e.post, 0) + 1
        single = [p for p, n in per_post.items() if n == 1]
        by_post = items_with_sources(single)
        for e in entries:
            if e.index not in found and e.post in by_post:
                found[e.index] = by_post[e.post]
    return found


def split_already_saved(fetched: List[Fetched], force: bool) -> Found:
    """Drop files the library already has: the same file always (Pinako
    keeps one copy of a file), one saved from the same address unless
    forced."""
    found = Found()
    for file, check_url in fetched:
        same = item_with_checksum(file.content)
        if same:
            found.already.append(same)
            found.same_file = True
            continue
        if not force and check_url:
            matches = items_with_sources([check_url])
            if matches:
                found.already.append(matches[check_url])
                continue
        found.files.append(file)
    return found


def name_for(file: gallery_dl.FetchedFile) -> Optional[str]:
    return items.name_from_file_name(re.sub(r"\.json$", "", file.name))
