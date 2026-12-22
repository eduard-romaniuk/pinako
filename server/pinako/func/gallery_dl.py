"""Uploads from page URLs (a Danbooru or Gelbooru post, ...) via gallery-dl.

gallery-dl runs as a separate process. It is loaded from the update folder
(a persistent volume, config gallery_dl.dir) when an update has been
installed there, otherwise from the copy pinned in the image. Updating runs
`pip install --target` into a fresh folder of the volume and switches to it
once it works, so no new Pinako release is needed when a site changes.
"""

import base64
import fnmatch
import html
import importlib.util
import json
import logging
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from io import BytesIO
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image as PILImage

import pinako.func.images  # noqa: F401 (registers HEIF/AVIF)
from pinako import config, errors, model
from pinako.func import autotag, mime, net, pixiv, util

logger = logging.getLogger(__name__)

# the copy of gallery-dl installed in the image (see server/Dockerfile)
PINNED_DIR = os.environ.get("GALLERY_DL_PINNED", "/opt/gallery-dl")
STATE_FILE = "state.json"
USER_CONFIG = "config.json"
UNSUPPORTED_URL = 64  # gallery-dl's exit code bit for "no extractor"
UPDATE_EVERY = timedelta(days=7)
THUMBNAIL_SIZE = 240

# gallery-dl metadata keys with typed tag lists, per Pinako tag type
TYPED_KEYS = (
    ("tags_artist", model.Tag.TYPE_ARTIST),
    ("tags_copyright", model.Tag.TYPE_SERIES),
    ("tags_character", model.Tag.TYPE_CHARACTER),
    ("tags_general", model.Tag.TYPE_GENERAL),
    ("tags_meta", model.Tag.TYPE_META),
    ("tags_metadata", model.Tag.TYPE_META),
)
# the prefix that sets a new tag's type (see tags.TYPE_PREFIXES)
TYPE_PREFIX = {
    model.Tag.TYPE_ARTIST: "artist:",
    model.Tag.TYPE_SERIES: "series:",
    model.Tag.TYPE_CHARACTER: "char:",
    model.Tag.TYPE_GENERAL: "",
    model.Tag.TYPE_META: "meta:",
}
# sites whose plain "tags" field is a booru tag list
BOORU_FAMILIES = {"booru", "danbooru", "moebooru", "gelbooru", "szurubooru"}
POST_URLS = {
    "danbooru": "https://danbooru.donmai.us/posts/%s",
    "gelbooru": "https://gelbooru.com/index.php?page=post&s=view&id=%s",
    "safebooru": "https://safebooru.org/index.php?page=post&s=view&id=%s",
    "yandere": "https://yande.re/post/show/%s",
    "konachan": "https://konachan.com/post/show/%s",
}
# options Pinako needs; the user's config.json in the update folder is
# loaded after these, so it can add logins and override them
BUILTIN_OPTIONS = {
    "extractor": {
        # fetch the post page to split Gelbooru tags by type
        "gelbooru": {"tags": True},
        "gelbooru_v02": {"tags": True},
        "moebooru": {"tags": True},
        # artist commentary for the description
        "danbooru": {"ugoira": False, "metadata": ["artist_commentary"]},
        # image_url tells an artwork's images apart
        "pixiv": {
            "ugoira": False,
            "captions": True,
            "metadata-url": "image_url",
        },
    }
}
# where sites keep the artist's own text: (title key, text key, is HTML)
COMMENTARY_KEYS = {
    "pixiv": ("title", "caption", True),
    "twitter": (None, "content", False),
    "deviantart": ("title", "description", True),
    "artstation": ("title", "description", True),
    "newgrounds": ("title", "description", True),
    "tumblr": (None, "body", True),
    "bluesky": (None, "text", False),
}
DEFAULT_SKIP_TAGS = [
    "*commentary*",
    "*_request",
    "bad_id",
    "bad_*_id",
    "md5_mismatch",
    "check_*",
    "duplicate",
    "tagme",
]

_update_lock = threading.Lock()


class GalleryDlError(errors.ProcessingError):
    pass


class UnsupportedUrlError(GalleryDlError):
    pass


@dataclass
class FetchedFile:
    content: bytes
    name: str
    tags: List[str] = field(default_factory=list)
    sources: List[str] = field(default_factory=list)
    site: Optional[str] = None
    # tag names without prefix -> type, for creating the tags on upload
    tag_types: Dict[str, str] = field(default_factory=dict)
    # the artist's commentary or the post's caption, as plain text
    description: str = ""
    # the file's name on the site, without extension ("12345678_p0"), to
    # tell which of a post's files someone picked in the browser
    site_name: str = ""

    @property
    def saved_from(self) -> Optional[str]:
        """The source that tells whether this file was saved before: the
        post's page, or on Pixiv the image's own address, since an artwork
        can have many images."""
        if self.site == "pixiv":
            return self.sources[-1]
        return self.sources[0] if self.sources else None


def _cfg() -> Dict[str, Any]:
    return config.config.get("gallery_dl") or {}


def update_dir() -> str:
    return _cfg().get("dir") or "/gallery-dl"


def _read_state() -> Dict[str, Any]:
    try:
        with open(os.path.join(update_dir(), STATE_FILE)) as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return {}


def _write_state(state: Dict[str, Any]) -> None:
    path = os.path.join(update_dir(), STATE_FILE)
    with open(path + ".tmp", "w") as handle:
        json.dump(state, handle, indent=2)
    os.replace(path + ".tmp", path)


def _has_package(path: str) -> bool:
    return os.path.isfile(os.path.join(path, "gallery_dl", "__init__.py"))


def _installed() -> Tuple[Optional[str], str]:
    """(library folder or None for site-packages, "volume"/"pinned"/...)."""
    lib = _read_state().get("lib")
    if lib:
        path = os.path.join(update_dir(), lib)
        if _has_package(path):
            return path, "volume"
    if _has_package(PINNED_DIR):
        return PINNED_DIR, "pinned"
    return None, "system"


def _env(lib: Optional[str]) -> Dict[str, str]:
    env = dict(os.environ)
    env.pop("PYTHONPATH", None)
    if lib:
        env["PYTHONPATH"] = lib
    # gallery-dl keeps logins (e.g. OAuth tokens) in a cache file: keep it
    # in the update folder so it survives restarts
    base = update_dir()
    if not (os.path.isdir(base) and os.access(base, os.W_OK)):
        base = os.path.join(tempfile.gettempdir(), "gdl-cache")
    env["XDG_CACHE_HOME"] = base
    return env


def command(args: List[str]) -> Tuple[List[str], Dict[str, str]]:
    """argv and environment to run the gallery-dl in use by hand, with
    Pinako's options and the user's config.json (e.g. oauth:pixiv)."""
    lib, _ = _installed()
    folder = tempfile.mkdtemp(prefix="pinako-gdl-")
    argv = [sys.executable, "-m", "gallery_dl"] + _config_args(folder)
    return argv + args, _env(lib)


def _config_args(folder: str) -> List[str]:
    args = ["--config-ignore", "--config-json", _builtin_config(folder)]
    user_config = os.path.join(update_dir(), USER_CONFIG)
    if os.path.isfile(user_config):
        args += ["--config-json", user_config]
    return args


def _run(
    args: List[str], lib: Optional[str], timeout: float, cwd: str = None
) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, "-m", "gallery_dl"] + args,
        env=_env(lib),
        cwd=cwd,
        capture_output=True,
        timeout=timeout,
        text=True,
    )


def get_version(
    lib: Optional[str] = None, check: bool = True
) -> Optional[str]:
    if check:
        lib, _ = _installed()
    try:
        result = _run(["--version"], lib, timeout=30)
    except (OSError, subprocess.SubprocessError):
        return None
    if result.returncode != 0:
        return None
    return result.stdout.strip() or None


def get_status() -> Dict[str, Any]:
    lib, origin = _installed()
    state = _read_state()
    version = get_version(lib, check=False)
    return {
        "version": version,
        "installed": origin if version else None,
        "pinnedVersion": state.get("pinnedVersion")
        or (
            get_version(PINNED_DIR, check=False)
            if origin != "pinned"
            else version
        ),
        "lastUpdate": state.get("lastUpdate"),
        "lastCheck": state.get("lastCheck"),
        "lastError": state.get("lastError"),
        "autoUpdate": _auto_update_mode(),
        "updating": _update_lock.locked(),
        "configFile": os.path.join(update_dir(), USER_CONFIG),
    }


# ---------------------------------------------------------------- update


def _pip_install(target: str, spec: str, timeout: float) -> None:
    result = subprocess.run(
        [
            sys.executable,
            "-m",
            "pip",
            "install",
            "--no-cache-dir",
            "--disable-pip-version-check",
            "--upgrade",
            "--target",
            target,
            spec,
        ],
        capture_output=True,
        timeout=timeout,
        text=True,
        env={**os.environ, "PIP_BREAK_SYSTEM_PACKAGES": "1"},
    )
    if result.returncode != 0:
        lines = (result.stderr or result.stdout or "").strip().splitlines()
        raise GalleryDlError(
            "pip could not install gallery-dl: %s"
            % (lines[-1] if lines else "exit code %d" % result.returncode)
        )


def update(version: Optional[str] = None) -> Dict[str, Any]:
    """Install the newest (or the given) gallery-dl into the update folder.

    The previous copy stays until the new one has started successfully.
    """
    if version and not re.match(r"^\d+(\.\d+)*$", version):
        raise GalleryDlError("Not a valid version: %r." % version)
    if not _update_lock.acquire(blocking=False):
        raise GalleryDlError("An update is already running.")
    try:
        base = update_dir()
        os.makedirs(base, exist_ok=True)
        state = _read_state()
        now = util.utcnow().replace(microsecond=0)
        state["lastCheck"] = now.isoformat()
        name = "lib-%s" % now.strftime("%Y%m%d%H%M%S")
        target = os.path.join(base, name)
        spec = "gallery-dl==%s" % version if version else "gallery-dl"
        try:
            _pip_install(target, spec, timeout=600)
            new_version = get_version(target, check=False)
            if not new_version:
                raise GalleryDlError("The new gallery-dl doesn't start.")
        except (GalleryDlError, OSError, subprocess.SubprocessError) as ex:
            shutil.rmtree(target, ignore_errors=True)
            state["lastError"] = str(ex)
            _write_state(state)
            raise GalleryDlError(str(ex)) from ex
        old = state.get("lib")
        if old and get_version(os.path.join(base, old), check=False) == (
            new_version
        ):
            # nothing new: keep the copy we have
            shutil.rmtree(target, ignore_errors=True)
        else:
            state["lib"] = name
            state["lastUpdate"] = now.isoformat()
        state["lastError"] = None
        _write_state(state)
        _cleanup(base, keep={state["lib"], old})
        logger.info("gallery-dl %s is ready", new_version)
        return state
    finally:
        _update_lock.release()


def _cleanup(base: str, keep: set) -> None:
    for entry in os.listdir(base):
        if entry.startswith("lib-") and entry not in keep:
            shutil.rmtree(os.path.join(base, entry), ignore_errors=True)


def _auto_update_mode() -> str:
    mode = str(_cfg().get("auto_update") or "off").lower()
    return mode if mode in ("off", "start", "weekly") else "off"


def _update_quietly() -> None:
    try:
        update()
    except Exception as ex:  # noqa: BLE001
        logger.warning("gallery-dl update failed: %s", ex)


def _update_due(now: Optional[datetime] = None) -> bool:
    now = now or util.utcnow()
    try:
        last = datetime.fromisoformat(_read_state().get("lastCheck") or "")
    except ValueError:
        return True
    return now - last >= UPDATE_EVERY


def maybe_auto_update(on_start: bool = False) -> Optional[threading.Thread]:
    """Start a background update when the config asks for one."""
    mode = _auto_update_mode()
    if mode == "off" or _update_lock.locked():
        return None
    if not os.path.isdir(update_dir()) or not os.access(update_dir(), os.W_OK):
        return None
    if not (
        (mode == "start" and on_start) or (mode == "weekly" and _update_due())
    ):
        return None
    thread = threading.Thread(target=_update_quietly, daemon=True)
    thread.start()
    return thread


# ---------------------------------------------------------------- fetch


def _as_list(value: Any) -> List[str]:
    if not value:
        return []
    if isinstance(value, (list, tuple)):
        return [str(v) for v in value if v]
    return str(value).split()


def _skipped(name: str, patterns: List[str]) -> bool:
    return any(fnmatch.fnmatchcase(name, p.lower()) for p in patterns)


def tags_from_metadata(meta: Dict[str, Any]) -> Dict[str, str]:
    """Tag name -> Pinako tag type, from one file's gallery-dl metadata."""
    cfg = _cfg()
    skip = cfg.get("skip_tags")
    skip = DEFAULT_SKIP_TAGS if skip is None else skip
    include_meta = cfg.get("include_meta", True)
    found = {}  # type: Dict[str, str]
    typed = False
    for key, tag_type in TYPED_KEYS:
        if key not in meta:
            continue
        typed = True
        if tag_type == model.Tag.TYPE_META and not include_meta:
            continue
        for raw in _as_list(meta[key]):
            name = autotag.normalize_name(raw)
            if not name or _skipped(name, skip):
                continue
            if tag_type == model.Tag.TYPE_SERIES and name == "original":
                continue
            found.setdefault(name, tag_type)
    family = {meta.get("category"), meta.get("basecategory")}
    if not typed and family & BOORU_FAMILIES:
        for raw in _as_list(meta.get("tags")):
            name = autotag.normalize_name(raw)
            if name and not _skipped(name, skip):
                found.setdefault(name, model.Tag.TYPE_GENERAL)
    return found


def sources_from_metadata(meta: Dict[str, Any], url: str) -> List[str]:
    """The post's page first, then the original source it names."""
    ret = []
    category = meta.get("category")
    if category == "pixiv" and meta.get("id") and meta.get("image_url"):
        return [pixiv.artwork_url(str(meta["id"])), meta["image_url"]]
    if category in POST_URLS and meta.get("id"):
        ret.append(POST_URLS[category] % meta["id"])
    else:
        ret.append(url)
    for key in ("source", "post_url"):
        value = meta.get(key)
        if isinstance(value, str) and value.startswith("http"):
            ret.append(value)
    return [u for i, u in enumerate(ret) if u not in ret[:i]]


def _dtext_to_plain(value: str) -> str:
    """Danbooru DText -> plain text: links become "text (url)"."""
    value = re.sub(r'"([^"\n]+)":\[([^\]\s]+)\]', r"\1 (\2)", value)
    value = re.sub(r'"([^"\n]+)":(https?://[^\s<>]+)', r"\1 (\2)", value)
    value = re.sub(r"<(https?://[^>\s]+)>", r"\1", value)
    value = re.sub(r"\[url=([^\]]+)\]([^\[]*)\[/url\]", r"\2 (\1)", value)
    value = re.sub(
        r"\[/?(b|i|u|s|tn|spoilers?|quote|expand[^\]]*|code|nodtext)\]",
        "",
        value,
        flags=re.IGNORECASE,
    )
    value = re.sub(r"^h[1-6]\.\s*", "", value, flags=re.MULTILINE)
    return value


def _html_to_plain(value: str) -> str:
    """Captions with <br> and links -> plain text, keeping the link URLs."""
    value = re.sub(r"<br\s*/?>", "\n", value, flags=re.IGNORECASE)
    value = re.sub(r"</p>\s*", "\n\n", value, flags=re.IGNORECASE)

    def _link(match: "re.Match") -> str:
        href, label = match.group(1), re.sub(r"<[^>]+>", "", match.group(2))
        label = label.strip()
        if not label or label == href or href.endswith(label.rstrip("…")):
            return href
        return "%s (%s)" % (label, href)

    value = re.sub(
        r'<a\b[^>]*?href="([^"]+)"[^>]*>(.*?)</a>',
        _link,
        value,
        flags=re.IGNORECASE | re.DOTALL,
    )
    value = re.sub(r"<[^>]+>", "", value)
    return html.unescape(value)


def _tidy(value: str) -> str:
    lines = [line.rstrip() for line in value.replace("\r\n", "\n").split("\n")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()


def _join(*parts: str) -> str:
    return "\n\n".join(p for p in (_tidy(p or "") for p in parts) if p)


def description_from_metadata(meta: Dict[str, Any]) -> str:
    """The artist's commentary (title and text), for the description."""
    if not _cfg().get("import_description", True):
        return ""
    commentary = meta.get("artist_commentary")
    if isinstance(commentary, dict):

        def part(prefix: str) -> str:
            return _join(
                _dtext_to_plain(commentary.get(prefix + "_title") or ""),
                _dtext_to_plain(commentary.get(prefix + "_description") or ""),
            )

        original, translated = part("original"), part("translated")
        if translated and translated != original:
            return _join(original, "Translation:\n" + translated)
        return original
    keys = COMMENTARY_KEYS.get(meta.get("category") or "")
    if not keys:
        return ""
    title_key, text_key, is_html = keys
    title = meta.get(title_key) if title_key else ""
    body = meta.get(text_key)
    title = title if isinstance(title, str) else ""
    body = body if isinstance(body, str) else ""
    if is_html:
        title, body = _html_to_plain(title), _html_to_plain(body)
    if title and _tidy(title) == _tidy(body):
        title = ""
    return _join(title, body)


def _builtin_config(folder: str) -> str:
    path = os.path.join(folder, "pinako.json")
    with open(path, "w") as handle:
        json.dump(BUILTIN_OPTIONS, handle)
    return path


def _clean(line: str) -> str:
    """ "[danbooru][error] HttpError: ..." -> "danbooru: HttpError: ..."."""
    if line.startswith("[") and "][" in line:
        site, _, rest = line[1:].partition("][")
        _level, _, message = rest.partition("] ")
        return "%s: %s" % (site, message) if message else line
    return line


def _error_from(result: subprocess.CompletedProcess) -> str:
    lines = [
        line.strip()
        for line in (result.stderr or "").splitlines()
        if line.strip()
    ]
    errors_ = [line for line in lines if "][error] " in line]
    warnings = [line for line in lines if "][warning] " in line]
    if errors_:
        message = _clean(errors_[-1])
        if errors_[-1].startswith("[download]") and warnings:
            # "Failed to download x" says less than the HTTP warning before it
            message = "Download failed: %s" % _clean(warnings[-1])
        return message
    return _clean((lines or ["exit code %d" % result.returncode])[-1])


def _usable_lib() -> Optional[str]:
    """Where the gallery-dl to run is (None: the system's own), or an
    error when there is none at all."""
    lib, origin = _installed()
    if origin == "system" and importlib.util.find_spec("gallery_dl") is None:
        raise GalleryDlError("gallery-dl isn't installed on the server.")
    return lib


def max_files() -> int:
    return int(_cfg().get("max_files") or 20)


def _range(first: int, count: int, indexes: Optional[List[int]]) -> str:
    if indexes:
        return ",".join(str(i) for i in indexes)
    return "%d-%d" % (first, first + count - 1)


def _run_gallery_dl(
    url: str,
    folder: str,
    first: int,
    count: int,
    indexes: Optional[List[int]] = None,
) -> subprocess.CompletedProcess:
    cfg = _cfg()
    lib = _usable_lib()
    args = _config_args(folder)
    max_size = int(float(config.config["max_dl_filesize"]))
    args += [
        "--directory",
        os.path.join(folder, "files"),
        "--write-metadata",
        "--range",
        _range(first, count, indexes),
        "--filesize-max",
        str(max_size),
        "--no-part",
        "--no-mtime",
        "--",
        url,
    ]
    try:
        return _run(
            args, lib, timeout=float(cfg.get("timeout") or 120), cwd=folder
        )
    except subprocess.TimeoutExpired as ex:
        raise GalleryDlError("gallery-dl took too long for this URL.") from ex
    except OSError as ex:
        raise GalleryDlError("Could not start gallery-dl (%s)." % ex) from ex


def _read_files(folder: str, url: str) -> Tuple[List[FetchedFile], int]:
    files_dir = os.path.join(folder, "files")
    if not os.path.isdir(files_dir):
        return [], 0
    ret = []
    skipped = 0
    for name in sorted(os.listdir(files_dir)):
        path = os.path.join(files_dir, name)
        if name.endswith(".json") or not os.path.isfile(path):
            continue
        meta = {}  # type: Dict[str, Any]
        for candidate in (path + ".json", os.path.splitext(path)[0] + ".json"):
            if os.path.isfile(candidate):
                try:
                    with open(candidate, encoding="utf-8") as handle:
                        meta = json.load(handle)
                except (OSError, ValueError):
                    pass
                break
        with open(path, "rb") as handle:
            content = handle.read()
        if not mime.is_image(mime.get_mime_type(content)):
            skipped += 1
            continue
        tag_types = tags_from_metadata(meta)
        ret.append(
            FetchedFile(
                content=content,
                name=name,
                tags=[TYPE_PREFIX[t] + n for n, t in tag_types.items()],
                tag_types=tag_types,
                sources=sources_from_metadata(meta, url),
                site=meta.get("category"),
                description=description_from_metadata(meta),
                site_name=str(meta.get("filename") or ""),
            )
        )
    return ret, skipped


def _from_pixiv(file: pixiv.PixivFile) -> FetchedFile:
    name = file.url.rsplit("/", 1)[-1]
    artwork = pixiv.image_of(file.url)[0]
    meta = {"id": artwork, **file.meta, "image_url": file.url}
    return FetchedFile(
        content=file.content,
        name=name,
        sources=sources_from_metadata(meta, file.url),
        site="pixiv",
        description=description_from_metadata(meta),
        site_name=os.path.splitext(name)[0],
    )


def pixiv_original(image: str) -> FetchedFile:
    """The original of a Pixiv image, from the address of a smaller copy
    alone."""
    return _from_pixiv(pixiv.download_original(image))


def _direct(url: str) -> FetchedFile:
    # Pixiv's image server only answers requests that come from Pixiv
    referer = pixiv.REFERER if pixiv.is_pixiv_image(url) else None
    content = net.download(url, referer=referer)
    if not mime.is_image(mime.get_mime_type(content)):
        raise UnsupportedUrlError(
            "This link is neither an image nor a page gallery-dl supports."
        )
    name = url.split("?")[0].rstrip("/").rsplit("/", 1)[-1] or "image"
    return FetchedFile(content=content, name=name, sources=[url])


# file types sites list that aren't images
NOT_IMAGES = {
    "mp4",
    "webm",
    "mkv",
    "mov",
    "avi",
    "m4v",
    "zip",
    "rar",
    "7z",
    "swf",
    "mp3",
    "ogg",
    "wav",
    "flac",
    "m4a",
    "pdf",
    "txt",
}


@dataclass
class Entry:
    """One image of a page, as gallery-dl lists it before downloading."""

    index: int  # counted from 1 in the site's order
    post: Optional[str]  # the post's page on a known booru
    md5: Optional[str]  # the file's MD5, where the site tells it


def list_entries(url: str, first: int, count: int) -> Tuple[List[Entry], int]:
    """The images first..first+count-1 of a page, without downloading
    them, and how many files it listed, videos it leaves out included."""
    try:
        return _list_entries(url, first, count)
    except GalleryDlError:
        if not pixiv.artwork_of(url):
            raise
    try:
        total = pixiv.count_images(url)
    except pixiv.PixivError as ex:
        raise GalleryDlError(str(ex)) from ex
    indexes = range(first, min(first + count, total + 1))
    return [Entry(i, None, None) for i in indexes], len(indexes)


def _list_entries(
    url: str, first: int, count: int
) -> Tuple[List[Entry], int]:
    """list_entries with gallery-dl (--resolve-json)."""
    lib = _usable_lib()
    with tempfile.TemporaryDirectory(prefix="pinako-gdl-") as folder:
        args = _config_args(folder) + [
            # follow pages that only lead to others (an artist's page
            # leads to their posts), as downloading does
            "--resolve-json",
            "--range",
            _range(first, count, None),
            "--",
            url,
        ]
        try:
            result = _run(
                args, lib, timeout=float(_cfg().get("timeout") or 120)
            )
        except subprocess.TimeoutExpired as ex:
            raise GalleryDlError("gallery-dl took too long.") from ex
        except OSError as ex:
            raise GalleryDlError(
                "Could not start gallery-dl (%s)." % ex
            ) from ex
    try:
        messages = json.loads(result.stdout or "[]")
    except ValueError as ex:
        raise GalleryDlError("gallery-dl's list didn't parse.") from ex
    entries = []
    position = 0
    for message in messages:
        if not isinstance(message, list) or not message:
            continue
        if message[0] == -1:
            raise GalleryDlError(str(message[-1].get("message") or "error"))
        if message[0] == 6:
            # a page it didn't follow: the list can't be trusted
            raise GalleryDlError("gallery-dl couldn't list this page.")
        if message[0] != 3 or len(message) < 3:
            continue  # only files (gallery-dl's Message.Url)
        meta = message[2] if isinstance(message[2], dict) else {}
        index = first + position
        position += 1
        extension = str(meta.get("extension") or "").lower()
        if extension in NOT_IMAGES:
            continue  # a video: Pinako stores images only
        md5 = meta.get("md5")
        category = meta.get("category")
        entries.append(
            Entry(
                index=index,
                post=(
                    POST_URLS[category] % meta["id"]
                    if category in POST_URLS and meta.get("id")
                    else None
                ),
                md5=(
                    md5.lower()
                    if isinstance(md5, str)
                    and re.fullmatch(r"[0-9a-fA-F]{32}", md5)
                    else None
                ),
            )
        )
    if not position and result.returncode != 0:
        raise GalleryDlError(_error_from(result))
    return entries, position


def _fetch_pixiv(
    url: str, first: int, count: Optional[int], indexes: Optional[List[int]]
) -> List[FetchedFile]:
    wanted = indexes or list(range(first, first + (count or max_files())))
    try:
        files = pixiv.fetch(
            url, wanted, timeout=float(_cfg().get("timeout") or 120)
        )
    except (pixiv.PixivError, net.DownloadError) as ex:
        raise GalleryDlError(str(ex)) from ex
    if not files and first == 1:
        raise GalleryDlError("This Pixiv artwork has no such image.")
    return [_from_pixiv(file) for file in files]


def fetch(
    url: str,
    first: int = 1,
    count: Optional[int] = None,
    indexes: Optional[List[int]] = None,
) -> Tuple[List[FetchedFile], int]:
    """The images behind a URL: (files, number of skipped non-images).
    first and count pick which of a page's images, counted from 1 in the
    site's order (count defaults to gallery_dl.max_files); indexes picks
    single ones instead."""
    url = url.strip()
    if not url.lower().startswith(("http://", "https://")):
        raise GalleryDlError("Not a valid URL.")
    maybe_auto_update()
    with tempfile.TemporaryDirectory(prefix="pinako-gdl-") as folder:
        try:
            result = _run_gallery_dl(
                url, folder, max(1, first), count or max_files(), indexes
            )
        except GalleryDlError:
            if _installed()[1] != "system":
                raise
            # no gallery-dl at all: still take direct image links
            return [_direct(url)], 0
        found, skipped = _read_files(folder, url)
        if found:
            return found, skipped
        if first > 1 and result.returncode in (0, UNSUPPORTED_URL):
            return [], skipped  # the page has no more images
        if result.returncode & UNSUPPORTED_URL:
            return [_direct(url)], 0
        if skipped:
            raise GalleryDlError(
                "Nothing to import: Pinako stores images only."
            )
        if result.returncode != 0 and (
            pixiv.artwork_of(url) or pixiv.image_of(url)
        ):
            # most likely no Pixiv login in config.json
            return _fetch_pixiv(url, max(1, first), count, indexes), 0
        if result.returncode != 0:
            raise GalleryDlError(_error_from(result))
        raise GalleryDlError("gallery-dl found no images at this URL.")


def thumbnail(content: bytes) -> Tuple[Optional[str], int, int]:
    """(data URL of a small JPEG preview, width, height)."""
    try:
        image = PILImage.open(BytesIO(content))
        width, height = image.size
        image.seek(0)
        image = image.convert("RGB")
        image.thumbnail((THUMBNAIL_SIZE, THUMBNAIL_SIZE))
        out = BytesIO()
        image.save(out, format="JPEG", quality=80)
    except Exception:  # noqa: BLE001
        return None, 0, 0
    return (
        "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode(),
        width,
        height,
    )
