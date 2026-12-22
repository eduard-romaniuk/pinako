"""Server settings admins change in the app.

A value saved here wins over the config file's value at the same key path;
settings nobody changed keep following the file. Only the keys in the
registry can be set, and only settings that apply without a restart belong
in it. The server and the worker reload the values when a shared version
in worker_state changes, so changes apply without a restart.
"""

import re
import uuid
from typing import Any, Callable, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import sqlalchemy as sa

from pinako import config, db, errors, model
from pinako.func import util

STATE_KEY = "server_settings"

Validator = Callable[[Any], Any]


class Setting:
    def __init__(
        self,
        key: str,
        validate: Validator,
        secret: bool = False,
        on_save: Optional[Callable[[Any], None]] = None,
    ) -> None:
        self.key = key
        self.validate = validate
        self.secret = secret
        # called with the new value before it is saved; may refuse it
        self.on_save = on_save


_registry = {}  # type: Dict[str, Setting]


def register(
    key: str,
    validate: Validator,
    secret: bool = False,
    on_save: Optional[Callable[[Any], None]] = None,
) -> None:
    _registry[key] = Setting(key, validate, secret, on_save)


def get_registry() -> Dict[str, Setting]:
    return _registry


# --- validators ------------------------------------------------------------
# Each takes the value from the request and returns the value to store, or
# raises InvalidParameterError with a message the person can act on.


def _invalid(message: str) -> errors.InvalidParameterError:
    return errors.InvalidParameterError(message)


def boolean(value: Any) -> bool:
    if not isinstance(value, bool):
        raise _invalid("Expected on or off.")
    return value


def text(max_length: int = 200, allow_empty: bool = True) -> Validator:
    def validate(value: Any) -> str:
        if not isinstance(value, str):
            raise _invalid("Expected text.")
        value = value.strip()
        if not value and not allow_empty:
            raise _invalid("This can't be empty.")
        if len(value) > max_length:
            raise _invalid("Use at most %d characters." % max_length)
        return value

    return validate


_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def email(value: Any) -> str:
    value = text(128)(value)
    if value and not _EMAIL_RE.match(value):
        raise _invalid("Enter a full email address.")
    return value


def url(value: Any) -> str:
    value = text(1000, allow_empty=False)(value)
    if not re.match(r"^https?://[^\s/]+", value):
        raise _invalid("Enter an address starting with http:// or https://.")
    return value


def url_list(value: Any) -> List[str]:
    if not isinstance(value, list):
        raise _invalid("Expected a list of addresses.")
    return [url(v) for v in value]


def text_list(max_items: int = 500, max_length: int = 200) -> Validator:
    def validate(value: Any) -> List[str]:
        if not isinstance(value, list):
            raise _invalid("Expected a list.")
        if len(value) > max_items:
            raise _invalid("Use at most %d entries." % max_items)
        ret = []  # type: List[str]
        for v in value:
            v = text(max_length, allow_empty=False)(v)
            if v not in ret:
                ret.append(v)
        return ret

    return validate


def number(low: float, high: float, integer: bool = False) -> Validator:
    def validate(value: Any) -> Any:
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise _invalid("Expected a number.")
        if integer and value != int(value):
            raise _invalid("Expected a whole number.")
        if value < low or value > high:
            raise _invalid(
                "Use a number from %s to %s." % (_fmt(low), _fmt(high))
            )
        return int(value) if integer else float(value)

    return validate


def _fmt(n: float) -> str:
    return str(int(n)) if n == int(n) else str(n)


def choice(*choices: str) -> Validator:
    def validate(value: Any) -> str:
        if value not in choices:
            raise _invalid("Use one of: %s." % ", ".join(choices))
        return value

    return validate


def secret_text(value: Any) -> str:
    return text(500)(value)


# --- the base set (General) ------------------------------------------------

register("name", text(100, allow_empty=False))
register("contact_email", email)
register("allow_broken_uploads", boolean)
register("webhooks", url_list)
register("updates.check", boolean)


# --- Import & downloads ----------------------------------------------------


def _import_user(value: Any) -> str:
    value = text(50)(value)
    if not value:
        return ""
    user = (
        db.session.query(model.User)
        .filter(sa.func.lower(model.User.name) == value.lower())
        .one_or_none()
    )
    if user is None:
        raise _invalid("There is no user named %s." % value)
    return user.name


def skip_tags(value: Any) -> List[str]:
    """Lower case, trimmed, spaces as _, no duplicates."""
    if not isinstance(value, list):
        raise _invalid("Expected a list of tags.")
    ret = []  # type: List[str]
    for v in value:
        v = re.sub(r"\s+", "_", text(200)(v).lower())
        if v and v not in ret:
            ret.append(v)
    return ret


def _name_format(value: Any) -> str:
    from pinako.func import items

    value = text(200)(value)
    items.check_download_name_format(value)
    return value


register("import_folder.enabled", boolean)
register("import_folder.similar", choice("import", "fail"))
register("import_folder.autotag", boolean)
register("import_folder.saucenao", boolean)
register("import_folder.user", _import_user)
register("gallery_dl.auto_update", choice("off", "start", "weekly"))
register("gallery_dl.skip_tags", skip_tags)
register("gallery_dl.include_meta", boolean)
register("gallery_dl.import_description", boolean)
register("downloads.name_format", _name_format)
register("trash_days", number(1, 365, integer=True))


# --- Users -----------------------------------------------------------------

register("registration", boolean)
# self-registration never hands out Administrator
register("default_rank", choice("restricted", "regular", "power", "moderator"))


# --- Auto-tagging and SauceNAO ---------------------------------------------
# The model settings need a worker restart and stay in the config file.


def _limit(value: Any, what: str) -> float:
    try:
        return number(0, 1)(value)
    except errors.ValidationError as ex:
        raise _invalid("%s must be from 0 to 100 %%." % what) from ex


def _min_confirm(value: Any, label: str) -> Dict[str, float]:
    if not isinstance(value, dict) or set(value) - {"min", "confirm"}:
        raise _invalid("Expected drop and confirm values for %s." % label)
    if "min" not in value or "confirm" not in value:
        raise _invalid("Give both drop and confirm values for %s." % label)
    low = _limit(value["min"], "Drop under")
    high = _limit(value["confirm"], "Confirm from")
    if high < low:
        raise _invalid(
            "%s: Confirm from can't be lower than Drop under." % label
        )
    return {"min": low, "confirm": high}


def tagger_thresholds(value: Any) -> Dict[str, Dict[str, float]]:
    if not isinstance(value, dict) or set(value) != {"general", "character"}:
        raise _invalid("Expected general and character thresholds.")
    return {
        "general": _min_confirm(value["general"], "General tags"),
        "character": _min_confirm(value["character"], "Character tags"),
    }


def category_thresholds(value: Any) -> Dict[str, Dict[str, float]]:
    if not isinstance(value, dict):
        raise _invalid("Expected thresholds by category.")
    if len(value) > 200:
        raise _invalid("Use at most 200 categories.")
    ret = {}  # type: Dict[str, Dict[str, float]]
    for name, limits in value.items():
        name = text(100, allow_empty=False)(name)
        ret[name] = _min_confirm(limits, name)
    return ret


def tag_aliases(value: Any) -> Dict[str, str]:
    """Tagger tag -> tag to add; the target must be a valid tag name."""
    from pinako.func import autotag

    if not isinstance(value, dict):
        raise _invalid("Expected renames.")
    if len(value) > 1000:
        raise _invalid("Use at most 1000 renames.")
    regex = config.config["tag_name_regex"]
    ret = {}  # type: Dict[str, str]
    for source, target in value.items():
        source = autotag.normalize_name(text(200, allow_empty=False)(source))
        target = autotag.normalize_name(text(200, allow_empty=False)(target))
        if not re.fullmatch(regex, target):
            raise _invalid("%s isn't a valid tag name." % target)
        ret[source] = target
    return ret


def _check_saucenao_key(value: str) -> None:
    """A new key makes one test search and is saved only if it works."""
    if not value:
        return
    from pinako.worker import saucenao

    saucenao.check_key(value)


register("autotag.thresholds", tagger_thresholds)
register("autotag.category_thresholds", category_thresholds)
register("autotag.allow", text_list(1000, 200))
register("autotag.block", text_list(1000, 200))
register("autotag.aliases", tag_aliases)
register("saucenao.enabled", boolean)
register(
    "saucenao.api_key", secret_text, secret=True, on_save=_check_saucenao_key
)
register("saucenao.min_similarity", number(0, 100))
register("saucenao.confirm_similarity", number(0, 100))
register("saucenao.daily_limit", number(1, 100000, integer=True))
register("saucenao.short_limit", number(1, 1000, integer=True))
register("saucenao.short_window", number(1, 3600, integer=True))


# --- backups ---------------------------------------------------------------


def _backup_schedule(value: Any) -> Dict[str, Any]:
    if not isinstance(value, dict):
        raise _invalid("Expected every, weekday, time and time_zone.")
    every = value.get("every")
    if every not in ("day", "week"):
        raise _invalid("Every must be day or week.")
    weekday = value.get("weekday", 0)
    if (
        isinstance(weekday, bool)
        or not isinstance(weekday, int)
        or not (0 <= weekday <= 6)
    ):
        raise _invalid("Weekday must be 0 (Monday) to 6 (Sunday).")
    when = value.get("time")
    match = re.match(r"^(\d{1,2}):(\d{2})$", str(when or ""))
    if not match or int(match.group(1)) > 23 or int(match.group(2)) > 59:
        raise _invalid("Enter the time as HH:MM, e.g. 03:00.")
    zone = value.get("time_zone") or "UTC"
    try:
        ZoneInfo(str(zone))
    except (ZoneInfoNotFoundError, ValueError) as ex:
        raise _invalid("Unknown time zone %r." % zone) from ex
    return {
        "every": every,
        "weekday": weekday,
        "time": "%02d:%s" % (int(match.group(1)), match.group(2)),
        "time_zone": str(zone),
    }


def _backup_keep(value: Any) -> Dict[str, int]:
    if not isinstance(value, dict):
        raise _invalid("Expected daily, weekly and monthly.")
    limits = {"daily": (1, 365), "weekly": (0, 520), "monthly": (0, 240)}
    ret = {}
    for key, (low, high) in limits.items():
        n = value.get(key)
        if (
            isinstance(n, bool)
            or not isinstance(n, int)
            or not (low <= n <= high)
        ):
            raise _invalid(
                "%s copies must be a whole number from %d to %d."
                % (key.capitalize(), low, high)
            )
        ret[key] = n
    return ret


register("backup.enabled", boolean)
register("backup.schedule", _backup_schedule)
register("backup.keep", _backup_keep)
register("backup.copy_files", boolean)


def _similarity_order(get: Callable[[str], Any]) -> Optional[Tuple[str, str]]:
    low = get("saucenao.min_similarity")
    high = get("saucenao.confirm_similarity")
    if low is not None and high is not None and float(high) < float(low):
        return (
            "saucenao.confirm_similarity",
            "Confirm from can't be lower than Ignore under.",
        )
    return None


# checks across keys: given the value each key would have after the save,
# return (key, message) to refuse it
_checks = [
    _similarity_order
]  # type: List[Callable[[Callable[[str], Any]], Optional[Tuple[str, str]]]]


# --- loading -----------------------------------------------------------------

# "unloaded" until the first look, so the first sync always loads
_seen_version = "unloaded"  # type: Optional[str]


def _bump_version() -> None:
    state = db.session.get(model.WorkerState, STATE_KEY)
    if not state:
        state = model.WorkerState(STATE_KEY)
        db.session.add(state)
    state.value = {"version": uuid.uuid4().hex}
    state.update_time = util.utcnow()


def _current_version() -> Optional[str]:
    state = db.session.get(model.WorkerState, STATE_KEY)
    return (state.value or {}).get("version") if state else None


def reload() -> None:
    """Rebuild config.config from the file config and the saved values."""
    global _seen_version
    _seen_version = _current_version()
    values = {
        row.key: row.value
        for row in db.session.query(model.ServerSetting).all()
        if row.key in _registry
    }
    config.apply_overlay(values)


def sync() -> None:
    """Reload when another process changed a setting since the last look."""
    if _current_version() != _seen_version:
        reload()


# --- reading and saving ----------------------------------------------------


def _public(setting: Setting, value: Any) -> Any:
    if setting.secret:
        return {"set": bool(value)}
    return value


def serialize_all() -> Dict[str, Any]:
    rows = {
        row.key: row for row in db.session.query(model.ServerSetting).all()
    }
    ret = {}  # type: Dict[str, Any]
    for key, setting in _registry.items():
        row = rows.get(key)
        file_value = config.get_path(config.file_config, key)
        ret[key] = {
            "value": _public(setting, row.value if row else file_value),
            "configValue": _public(setting, file_value),
            "changed": row is not None,
            "updatedBy": row.user.name if row and row.user else None,
            "updateTime": row.update_time if row else None,
        }
    return ret


def update(values: Dict[str, Any], user: Optional[model.User]) -> None:
    """Save {key: value}; None resets a key to the config file's value.

    Every value is checked before any is saved.
    """
    cleaned = {}  # type: Dict[str, Any]
    for key, value in values.items():
        setting = _registry.get(key)
        if setting is None:
            raise errors.InvalidParameterError(
                "%r can't be changed in the app." % key,
                extra_fields={"key": key},
            )
        if value is None:
            cleaned[key] = None
            continue
        try:
            cleaned[key] = setting.validate(value)
        except errors.ValidationError as ex:
            raise errors.InvalidParameterError(
                str(ex), extra_fields={"key": key}
            ) from ex

    def _after(key: str) -> Any:
        if key in cleaned:
            if cleaned[key] is not None:
                return cleaned[key]
            return config.get_path(config.file_config, key)
        return config.get_path(config.config, key)

    for check in _checks:
        problem = check(_after)
        if problem:
            raise errors.InvalidParameterError(
                problem[1], extra_fields={"key": problem[0]}
            )
    for key, value in cleaned.items():
        setting = _registry[key]
        if value is not None and setting.on_save:
            try:
                setting.on_save(value)
            except errors.ValidationError as ex:
                raise errors.InvalidParameterError(
                    str(ex), extra_fields={"key": key}
                ) from ex
    now = util.utcnow()
    for key, value in cleaned.items():
        row = db.session.get(model.ServerSetting, key)
        if value is None:
            if row:
                db.session.delete(row)
            continue
        if not row:
            row = model.ServerSetting(key=key)
            db.session.add(row)
        row.value = value
        row.user_id = user.user_id if user and user.user_id else None
        row.update_time = now
    _bump_version()
    db.session.flush()


def reset(key: Optional[str] = None) -> int:
    """Remove app values (all, or one key); returns how many were removed."""
    query = db.session.query(model.ServerSetting)
    if key:
        query = query.filter(model.ServerSetting.key == key)
    count = query.delete(synchronize_session=False)
    _bump_version()
    db.session.flush()
    return count
