from datetime import datetime, timedelta

import pytest

from pinako import errors
from pinako.func import util

dt = datetime


def test_parsing_empty_date_time():
    with pytest.raises(errors.ValidationError):
        util.parse_time_range("")


END = timedelta(days=1) - timedelta(microseconds=1)


@pytest.mark.parametrize(
    "output,input",
    [
        ((dt(1997, 1, 2), dt(1997, 1, 2) + END), "today"),
        ((dt(1997, 1, 1), dt(1997, 1, 1) + END), "yesterday"),
        ((dt(1997, 1, 2), dt(1997, 1, 2) + END), "1d"),
        ((dt(1996, 12, 27), dt(1997, 1, 2) + END), "7d"),
        ((dt(1996, 12, 4), dt(1997, 1, 2) + END), "30d"),
        ((dt(1997, 1, 1), dt(1997, 12, 31) + END), "this-year"),
        ((dt(1999, 1, 1), dt(1999, 12, 31) + END), "1999"),
        ((dt(1999, 2, 1), dt(1999, 2, 28) + END), "1999-2"),
        ((dt(1999, 2, 1), dt(1999, 2, 28) + END), "1999-02"),
        ((dt(1999, 12, 1), dt(1999, 12, 31) + END), "1999-12"),
        ((dt(1999, 2, 6), dt(1999, 2, 6) + END), "1999-2-6"),
        ((dt(1999, 2, 6), dt(1999, 2, 6) + END), "1999-02-6"),
        ((dt(1999, 2, 6), dt(1999, 2, 6) + END), "1999-2-06"),
        ((dt(1999, 2, 6), dt(1999, 2, 6) + END), "1999-02-06"),
        ((dt(1999, 1, 31), dt(1999, 1, 31) + END), "1999-01-31"),
        ((dt(1999, 12, 31), dt(1999, 12, 31) + END), "1999-12-31"),
    ],
)
def test_parsing_date_time(fake_datetime, input, output):
    with fake_datetime("1997-01-02 03:04:05"):
        assert util.parse_time_range(input) == output


@pytest.mark.parametrize(
    "input", ["0d", "1999-13", "1999-02-30", "1999-0-1", "last-week"]
)
def test_parsing_invalid_date_time(input):
    with pytest.raises(errors.ValidationError):
        util.parse_time_range(input)


def test_parsing_date_time_in_time_zone(fake_datetime):
    util.set_time_zone("Europe/Warsaw")
    try:
        # 23:30 UTC on 2 Jan is already 3 Jan in Warsaw (UTC+1).
        with fake_datetime("1997-01-02 23:30:00"):
            assert util.parse_time_range("today") == (
                dt(1997, 1, 2, 23, 0, 0),
                dt(1997, 1, 3, 23, 0, 0) - timedelta(microseconds=1),
            )
        # Summer time: midnight in Warsaw is 22:00 UTC the day before.
        assert util.parse_time_range("1999-07-01")[0] == dt(1999, 6, 30, 22)
    finally:
        util.set_time_zone(None)


def test_unknown_time_zone_falls_back_to_utc(fake_datetime):
    util.set_time_zone("Mars/Olympus")
    with fake_datetime("1997-01-02 03:04:05"):
        assert util.parse_time_range("today")[0] == dt(1997, 1, 2)


@pytest.mark.parametrize(
    "input,output",
    [
        ([], []),
        (["a", "b", "c"], ["a", "b", "c"]),
        (["a", "b", "a"], ["a", "b"]),
        (["a", "a", "b"], ["a", "b"]),
        (["a", "A", "b"], ["a", "b"]),
        (["a", "A", "b", "B"], ["a", "b"]),
    ],
)
def test_icase_unique(input, output):
    assert util.icase_unique(input) == output
