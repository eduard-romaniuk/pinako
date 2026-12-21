"""SauceNAO lookups: source URL, artist and booru tags for an image.

Stays under the free account's limits: a few requests per 30 seconds and
about 100 per 24 hours. Request times are kept in worker_state, so the
limits hold across restarts and the API can show the quota.
"""

import json
import logging
import urllib.error
import urllib.parse
import urllib.request
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from io import BytesIO
from typing import Any, Dict, List, Optional, Tuple

from PIL import Image as PILImage

import pinako.func.images  # noqa: F401 (registers HEIF/AVIF)
from pinako import model
from pinako.func import autotag, util
from pinako.func.autotag import Suggestion
from pinako.worker import net

logger = logging.getLogger(__name__)

API_URL = "https://saucenao.com/search.php"
DANBOORU_POST = "https://danbooru.donmai.us/posts/%d.json"
USER_AGENT = "pinako-worker"
# SauceNAO index ids of boorus whose results carry creator/material tags
BOORU_INDEXES = {9, 12, 25, 26, 27, 29}
STATE_KEY = "saucenao"


class QuotaExceeded(Exception):
    def __init__(self, until: datetime, reason: str) -> None:
        super().__init__(reason)
        self.until = until
        self.reason = reason


class LookupError_(Exception):
    """A lookup that failed; retry says whether trying later may help."""

    def __init__(self, message: str, retry: bool) -> None:
        super().__init__(message)
        self.retry = retry


@dataclass
class Match:
    similarity: float
    urls: List[str] = field(default_factory=list)
    suggestions: List[Suggestion] = field(default_factory=list)
    index: str = ""
    danbooru_id: Optional[int] = None


def prepare_image(content: bytes, max_side: int = 1200) -> bytes:
    """A smaller JPEG to upload; SauceNAO doesn't need the original."""
    image = PILImage.open(BytesIO(content))
    image.seek(0)
    image = image.convert("RGBA")
    background = PILImage.new("RGBA", image.size, (255, 255, 255, 255))
    background.alpha_composite(image)
    image = background.convert("RGB")
    image.thumbnail((max_side, max_side))
    out = BytesIO()
    image.save(out, format="JPEG", quality=90)
    return out.getvalue()


def _multipart(
    field_name: str, filename: str, data: bytes
) -> Tuple[bytes, str]:
    boundary = uuid.uuid4().hex
    body = (
        (
            (
                '--%s\r\nContent-Disposition: form-data; name="%s"; '
                'filename="%s"\r\nContent-Type: image/jpeg\r\n\r\n'
            )
            % (boundary, field_name, filename)
        ).encode()
        + data
        + ("\r\n--%s--\r\n" % boundary).encode()
    )
    return body, "multipart/form-data; boundary=%s" % boundary


def _parse_time(value: Any) -> Optional[datetime]:
    try:
        return datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None


class Quota:
    """Request times and SauceNAO's reported limits, in worker_state.

    Without a fixed cfg (tests pass one) the limits are read fresh from the
    config each time, so a change in Settings applies without a restart.
    """

    def __init__(self, cfg: Optional[Dict[str, Any]] = None) -> None:
        self._cfg = cfg

    @property
    def cfg(self) -> Dict[str, Any]:
        if self._cfg is not None:
            return self._cfg
        return autotag.saucenao_config()

    def _value(self) -> Dict[str, Any]:
        state = autotag.get_state(STATE_KEY)
        return dict(state.value) if state else {}

    def _limits(self, value: Dict[str, Any]) -> Tuple[int, int, int]:
        daily = int(
            value.get("dailyLimit") or self.cfg.get("daily_limit", 100)
        )
        short = int(value.get("shortLimit") or self.cfg.get("short_limit", 4))
        window = int(self.cfg.get("short_window", 30))
        return daily, short, window

    def next_allowed(self, now: datetime) -> Tuple[Optional[datetime], str]:
        """(None, "") when a request may go now, else (when, why)."""
        value = self._value()
        daily, short, window = self._limits(value)
        blocked = _parse_time(value.get("blockedUntil"))
        if blocked and blocked > now:
            return blocked, value.get("blockedReason") or "quota"
        times = sorted(
            t for t in map(_parse_time, value.get("requests", [])) if t
        )
        day = [t for t in times if t > now - timedelta(days=1)]
        if len(day) >= daily:
            return day[len(day) - daily] + timedelta(days=1), "daily quota"
        recent = [t for t in times if t > now - timedelta(seconds=window)]
        if len(recent) >= short:
            return (
                recent[len(recent) - short] + timedelta(seconds=window),
                "rate limit",
            )
        return None, ""

    def record(
        self,
        now: datetime,
        header: Optional[Dict[str, Any]] = None,
        blocked_until: Optional[datetime] = None,
        reason: str = "",
        error: Optional[str] = None,
        counted: bool = True,
    ) -> None:
        """Note a request; counted=False for one SauceNAO never answered."""
        value = self._value()
        times = [
            t
            for t in map(_parse_time, value.get("requests", []))
            if t and t > now - timedelta(days=1)
        ]
        if counted:
            times.append(now)
        value["requests"] = [t.isoformat() for t in times[-500:]]
        if header:
            for src, dst in (
                ("long_limit", "dailyLimit"),
                ("short_limit", "shortLimit"),
                ("long_remaining", "dailyRemaining"),
            ):
                try:
                    value[dst] = int(header[src])
                except (KeyError, TypeError, ValueError):
                    pass
            value["reportedAt"] = now.isoformat()
            if value.get("dailyRemaining") == 0 and not blocked_until:
                daily, _, _ = self._limits(value)
                first = sorted(times)[max(0, len(times) - daily)]
                blocked_until = max(
                    first + timedelta(days=1), now + timedelta(hours=1)
                )
                reason = "daily quota"
        if blocked_until:
            value["blockedUntil"] = blocked_until.isoformat()
            value["blockedReason"] = reason
        value["lastError"] = error
        autotag.set_state(STATE_KEY, value)


def _get_json(
    url: str, data: Optional[bytes] = None, content_type: str = ""
) -> Any:
    request = urllib.request.Request(url, data=data)
    request.add_header("User-Agent", USER_AGENT)
    if content_type:
        request.add_header("Content-Type", content_type)
    with net.urlopen(request, timeout=60) as response:
        return json.loads(response.read().decode("utf-8"))


def search(cfg: Dict[str, Any], image: bytes) -> Dict[str, Any]:
    query = urllib.parse.urlencode(
        {
            "output_type": 2,
            "api_key": cfg.get("api_key") or "",
            "db": 999,
            "numres": 8,
        }
    )
    body, content_type = _multipart("file", "image.jpg", image)
    try:
        return _get_json(API_URL + "?" + query, body, content_type)
    except urllib.error.HTTPError as ex:
        text = ""
        try:
            text = ex.read().decode("utf-8", "replace")
        except Exception:  # noqa: BLE001
            pass
        now = util.utcnow()
        if ex.code == 429:
            if "daily" in text.lower():
                raise QuotaExceeded(
                    now + timedelta(hours=6), "daily quota"
                ) from ex
            raise QuotaExceeded(
                now + timedelta(seconds=40), "rate limit"
            ) from ex
        if ex.code == 403:
            raise LookupError_(
                "SauceNAO refused the API key.", retry=False
            ) from ex
        raise LookupError_(
            "SauceNAO returned HTTP %d." % ex.code, retry=True
        ) from ex
    except (urllib.error.URLError, OSError, ValueError) as ex:
        raise LookupError_(
            "Could not reach SauceNAO (%s)." % ex, retry=True
        ) from ex


def _names(value: Any) -> List[str]:
    if not value:
        return []
    if isinstance(value, list):
        items = value
    else:
        items = str(value).split(",")
    return [
        autotag.normalize_name(item)
        for item in items
        if str(item).strip() and str(item).strip().lower() != "unknown"
    ]


def best_match(
    response: Dict[str, Any], min_similarity: float
) -> Optional[Match]:
    """The most similar result at or above min_similarity (in %)."""
    candidates = []  # type: List[Match]
    for result in response.get("results") or []:
        header = result.get("header") or {}
        data = result.get("data") or {}
        try:
            similarity = float(header.get("similarity"))
        except (TypeError, ValueError):
            continue
        if similarity < min_similarity:
            continue
        confidence = similarity / 100
        match = Match(
            similarity=similarity, index=header.get("index_name", "")
        )
        match.urls = [
            u for u in data.get("ext_urls") or [] if isinstance(u, str)
        ]
        source = data.get("source")
        if isinstance(source, str) and source.startswith("http"):
            match.urls.append(source)
        if data.get("danbooru_id"):
            try:
                match.danbooru_id = int(data["danbooru_id"])
            except (TypeError, ValueError):
                pass
        if header.get("index_id") in BOORU_INDEXES:
            for name in _names(data.get("creator")):
                match.suggestions.append(
                    Suggestion(name, model.Tag.TYPE_ARTIST, confidence)
                )
            for name in _names(data.get("material")):
                if name not in ("original",):
                    match.suggestions.append(
                        Suggestion(name, model.Tag.TYPE_SERIES, confidence)
                    )
            for name in _names(data.get("characters")):
                match.suggestions.append(
                    Suggestion(name, model.Tag.TYPE_CHARACTER, confidence)
                )
        candidates.append(match)
    if not candidates:
        return None
    best = max(candidates, key=lambda m: m.similarity)
    # a Danbooru result nearly as close brings the full tag list
    on_danbooru = [
        m
        for m in candidates
        if m.danbooru_id and m.similarity >= best.similarity - 2
    ]
    if on_danbooru and not best.danbooru_id:
        chosen = max(on_danbooru, key=lambda m: m.similarity)
        chosen.urls += [u for u in best.urls if u not in chosen.urls]
        return chosen
    return best


def add_danbooru_tags(cfg: Dict[str, Any], match: Match) -> None:
    """Replace a match's tags with the Danbooru post's full tag list."""
    if not match.danbooru_id:
        return
    try:
        post = _get_json(DANBOORU_POST % match.danbooru_id)
    except Exception as ex:  # noqa: BLE001
        logger.warning("Danbooru post %s: %s", match.danbooru_id, ex)
        return
    confidence = match.similarity / 100
    groups = [
        ("tag_string_artist", model.Tag.TYPE_ARTIST),
        ("tag_string_copyright", model.Tag.TYPE_SERIES),
        ("tag_string_character", model.Tag.TYPE_CHARACTER),
        ("tag_string_general", model.Tag.TYPE_GENERAL),
    ]
    if cfg.get("include_meta"):
        groups.append(("tag_string_meta", model.Tag.TYPE_META))
    suggestions = []
    for key, tag_type in groups:
        for name in (post.get(key) or "").split():
            if name == "original" and tag_type == model.Tag.TYPE_SERIES:
                continue
            suggestions.append(Suggestion(name, tag_type, confidence))
    if suggestions:
        match.suggestions = suggestions
    url = "https://danbooru.donmai.us/posts/%d" % match.danbooru_id
    urls = [u for u in match.urls if "danbooru.donmai.us" not in u]
    source = post.get("source")
    if isinstance(source, str) and source.startswith("http"):
        urls.insert(0, source)
    match.urls = [url] + [u for i, u in enumerate(urls) if u not in urls[:i]]


KEY_CHECK_STATE = "saucenao_key_check"


def _test_image() -> bytes:
    """A tiny built-in image for checking an API key."""
    image = PILImage.new("RGB", (64, 64), (128, 128, 128))
    out = BytesIO()
    image.save(out, format="JPEG", quality=80)
    return out.getvalue()


def check_key(api_key: str) -> Dict[str, Any]:
    """Make one test search with a new API key; raise ValidationError with
    SauceNAO's message when it refuses the key.

    The search counts against the daily quota like any other, and what
    SauceNAO reports is stored for the Settings row.
    """
    from pinako import errors

    now = util.utcnow()
    quota = Quota()
    try:
        response = search({"api_key": api_key}, _test_image())
    except QuotaExceeded as ex:
        raise errors.ValidationError(
            "SauceNAO's search limit is reached, so the key can't be "
            "checked now. Try again later."
        ) from ex
    except LookupError_ as ex:
        raise errors.ValidationError(str(ex)) from ex
    header = response.get("header") or {}
    status = int(header.get("status") or 0)
    if status < 0:
        raise errors.ValidationError(
            header.get("message") or "SauceNAO refused the API key."
        )
    quota.record(now, header=header)
    try:
        remaining = int(header["long_remaining"])  # type: Optional[int]
    except (KeyError, TypeError, ValueError):
        remaining = None
    value = {"checkedAt": now.isoformat(), "dailyRemaining": remaining}
    autotag.set_state(KEY_CHECK_STATE, value)
    return value
