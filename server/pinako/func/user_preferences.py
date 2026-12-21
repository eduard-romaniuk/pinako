"""Each user's client preferences, kept on the server.

The values are opaque JSON to the server: the client decides what they
mean. A change merges into what is there; None removes a key.
"""

import json
from typing import Any, Dict

from pinako import errors, model

MAX_KEYS = 200
MAX_KEY_LENGTH = 100
MAX_BYTES = 64 * 1024


def get_preferences(user: model.User) -> Dict[str, Any]:
    return dict(user.preferences or {})


def update_preferences(
    user: model.User, changes: Dict[str, Any]
) -> Dict[str, Any]:
    merged = get_preferences(user)
    for key, value in changes.items():
        if not isinstance(key, str) or not key or len(key) > MAX_KEY_LENGTH:
            raise errors.InvalidParameterError(
                "Preference names must have 1 to %d characters."
                % MAX_KEY_LENGTH
            )
        if value is None:
            merged.pop(key, None)
        else:
            merged[key] = value
    if len(merged) > MAX_KEYS:
        raise errors.InvalidParameterError(
            "Too many preferences (at most %d)." % MAX_KEYS
        )
    if len(json.dumps(merged).encode("utf-8")) > MAX_BYTES:
        raise errors.InvalidParameterError(
            "Preferences are too large (at most %d KB)." % (MAX_BYTES // 1024)
        )
    # a new object, so SQLAlchemy sees the change
    user.preferences = merged
    return merged
