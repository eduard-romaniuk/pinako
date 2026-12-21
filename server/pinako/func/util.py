import hashlib
import os
import re
import tempfile
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, Generator, List, Optional, Tuple, TypeVar, Union

import pytz

from pinako import errors

T = TypeVar("T")


def utcnow() -> datetime:
    """The time now in UTC, without a time zone: what the database keeps."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def snake_case_to_lower_camel_case(text: str) -> str:
    components = text.split("_")
    return components[0].lower() + "".join(
        word[0].upper() + word[1:].lower() for word in components[1:]
    )


def snake_case_to_upper_train_case(text: str) -> str:
    return "-".join(
        word[0].upper() + word[1:].lower() for word in text.split("_")
    )


def snake_case_to_lower_camel_case_keys(
    source: Dict[str, Any],
) -> Dict[str, Any]:
    target = {}
    for key, value in source.items():
        target[snake_case_to_lower_camel_case(key)] = value
    return target


@contextmanager
def create_temp_file(**kwargs: Any) -> Generator:
    descriptor, path = tempfile.mkstemp(**kwargs)
    os.close(descriptor)
    try:
        with open(path, "r+b") as handle:
            yield handle
    finally:
        os.remove(path)


def unalias_dict(source: List[Tuple[List[str], T]]) -> Dict[str, T]:
    output_dict = {}  # type: Dict[str, T]
    for aliases, value in source:
        for alias in aliases:
            output_dict[alias] = value
    return output_dict


def get_md5(source: Union[str, bytes]) -> str:
    if not isinstance(source, bytes):
        source = source.encode("utf-8")
    md5 = hashlib.md5()
    md5.update(source)
    return md5.hexdigest()


def get_sha1(source: Union[str, bytes]) -> str:
    if not isinstance(source, bytes):
        source = source.encode("utf-8")
    sha1 = hashlib.sha1()
    sha1.update(source)
    return sha1.hexdigest()


def flip(source: Dict[Any, Any]) -> Dict[Any, Any]:
    return {v: k for k, v in source.items()}


def is_valid_email(email: Optional[str]) -> bool:
    """Return whether given email address is valid or empty."""
    return (
        not email or re.fullmatch(r"^[^@]*@[^@]*\.[^@]*$", email) is not None
    )


_time_zone: ContextVar[Any] = ContextVar("time_zone", default=pytz.utc)


def set_time_zone(name: Optional[str]) -> None:
    """Count days in this IANA time zone (UTC when empty or unknown)."""
    try:
        zone = pytz.timezone(name) if name else pytz.utc
    except pytz.UnknownTimeZoneError:
        zone = pytz.utc
    _time_zone.set(zone)


def _add_months(day: date, months: int) -> date:
    index = day.year * 12 + day.month - 1 + months
    return date(index // 12, index % 12 + 1, 1)


def parse_time_range(value: str) -> Tuple[datetime, datetime]:
    """
    Return the first and last moment (naive UTC) of a period given as text:
    today, yesterday, Nd (today and the N-1 days before), this-year, YYYY,
    YYYY-MM or YYYY-MM-DD. Days follow the time zone set by set_time_zone.
    """
    value = value.lower()
    if not value:
        raise errors.ValidationError("Empty date format.")

    zone = _time_zone.get()
    today = datetime.now(pytz.utc).astimezone(zone).date()
    one_day = timedelta(days=1)

    try:
        if value == "today":
            first, after = today, today + one_day
        elif value == "yesterday":
            first, after = today - one_day, today
        elif value == "this-year":
            first, after = date(today.year, 1, 1), date(today.year + 1, 1, 1)
        elif match := re.fullmatch(r"(\d{1,4})d", value):
            days = int(match.group(1))
            if days < 1:
                raise ValueError
            first, after = today - (days - 1) * one_day, today + one_day
        elif match := re.fullmatch(r"(\d{4})", value):
            year = int(match.group(1))
            first, after = date(year, 1, 1), date(year + 1, 1, 1)
        elif match := re.fullmatch(r"(\d{4})-(\d{1,2})", value):
            first = date(int(match.group(1)), int(match.group(2)), 1)
            after = _add_months(first, 1)
        elif match := re.fullmatch(r"(\d{4})-(\d{1,2})-(\d{1,2})", value):
            first = date(*(int(g) for g in match.groups()))
            after = first + one_day
        else:
            raise ValueError
    except (ValueError, OverflowError) as ex:
        raise errors.ValidationError(
            "Invalid date format: %r." % value
        ) from ex

    def to_utc(day: date) -> datetime:
        local = zone.localize(datetime(day.year, day.month, day.day))
        return local.astimezone(pytz.utc).replace(tzinfo=None)

    return to_utc(first), to_utc(after) - timedelta(microseconds=1)


def icase_unique(source: List[str]) -> List[str]:
    target = []  # type: List[str]
    target_low = []  # type: List[str]
    for source_item in source:
        if source_item.lower() not in target_low:
            target.append(source_item)
            target_low.append(source_item.lower())
    return target


def value_exceeds_column_size(value: Optional[str], column: Any) -> bool:
    if not value:
        return False
    max_length = column.property.columns[0].type.length
    if max_length is None:
        return False
    return len(value) > max_length


def get_column_size(column: Any) -> Optional[int]:
    if not column:
        return None
    return column.property.columns[0].type.length


def chunks(source_list: List[Any], part_size: int) -> Generator:
    for i in range(0, len(source_list), part_size):
        yield source_list[i : i + part_size]
