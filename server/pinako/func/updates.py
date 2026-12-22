"""Which version of Pinako runs here, and whether a newer one is out.

The version is set when the images are built (APP_VERSION). Once a day the
server asks GitHub for the public list of releases and keeps the answer in
worker_state; nothing about the library or its users is sent. The release
notes are written by scripts/release.py.
"""

import html
import json
import logging
import os
import re
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple

from pinako import config, errors
from pinako.func import autotag, net, util

logger = logging.getLogger(__name__)

STATE = "updates"
RELEASES_URL = (
    "https://api.github.com/repos/eduard-romaniuk/pinako/releases?per_page=100"
)
CHECK_EVERY = timedelta(days=1)
NOTE_PREFIX = "**Before you update:** "
_VERSION = re.compile(r"^v?(\d+)\.(\d+)\.(\d+)")


class ChecksOffError(errors.ValidationError):
    pass


def get_version() -> Optional[str]:
    """This server's version, or None for a development build.

    A build from source can pass `git describe --tags`, which gives e.g.
    1.2.0-3-g1a2b3c4 for a build three commits after 1.2.0.
    """
    version = os.environ.get("APP_VERSION", "").strip()
    return re.sub("^v", "", version) if _VERSION.match(version) else None


def _parse(version: str) -> Tuple[int, ...]:
    match = _VERSION.match(version)
    return tuple(int(n) for n in match.groups()) if match else ()


def is_enabled() -> bool:
    return bool(config.config["updates"]["check"])


def parse_releases(content: bytes) -> List[Dict[str, Any]]:
    """What About shows of each release, from GitHub's answer, newest first."""
    ret = []
    answer = json.loads(content)
    if not isinstance(answer, list):
        raise ValueError("Not a list of releases.")
    for release in answer:
        tag = release["tag_name"]
        if release["draft"] or release["prerelease"]:
            continue
        if not re.fullmatch(r"v\d+\.\d+\.\d+", tag):
            continue
        lines = [
            html.unescape(line.strip())
            for line in (release["body"] or "").splitlines()
        ]
        ret.append(
            {
                "version": tag[1:],
                "time": release["published_at"],
                "changes": [x[2:] for x in lines if x.startswith("- ")],
                "upgradeNotes": [
                    x[len(NOTE_PREFIX) :]
                    for x in lines
                    if x.startswith(NOTE_PREFIX)
                ],
            }
        )
    return sorted(ret, key=lambda r: _parse(r["version"]), reverse=True)


def _get_state() -> Dict[str, Any]:
    state = autotag.get_state(STATE)
    return dict(state.value) if state else {}


def check() -> None:
    """Ask GitHub now. When that fails, the last good answer stays."""
    if not is_enabled():
        raise ChecksOffError("Checking for updates is turned off.")
    error = None
    releases = None
    try:
        releases = parse_releases(
            net.download(RELEASES_URL, user_agent="Pinako")
        )
    except net.DownloadError as ex:
        error = str(ex)
    except (ValueError, KeyError, TypeError, AttributeError):
        error = "GitHub's answer couldn't be read."
    value = _get_state()
    value["triedAt"] = util.utcnow().isoformat()
    value["error"] = error
    if error:
        logger.warning("Could not check for updates: %s", error)
    else:
        value["checkedAt"] = value["triedAt"]
        value["releases"] = releases
    autotag.set_state(STATE, value)


def check_if_due(now: Optional[datetime] = None) -> bool:
    """The server's daily check."""
    if not is_enabled():
        return False
    tried = _get_state().get("triedAt")
    if tried and datetime.fromisoformat(tried) > (
        (now or util.utcnow()) - CHECK_EVERY
    ):
        return False
    check()
    return True


def get_status() -> Dict[str, Any]:
    version = get_version()
    enabled = is_enabled()
    value = _get_state()
    releases = value.get("releases") or []
    current = next(
        (r for r in releases if version and r["version"] == version), None
    )
    missing = [
        r
        for r in releases
        if enabled and version and _parse(r["version"]) > _parse(version)
    ]
    return {
        "enabled": enabled,
        "version": version,
        "releaseTime": current["time"] if current else None,
        "latest": releases[0]["version"] if enabled and releases else None,
        "missing": missing,
        "checkedAt": value.get("checkedAt"),
        "triedAt": value.get("triedAt"),
        "error": value.get("error"),
    }
