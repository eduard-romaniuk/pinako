import json
from datetime import datetime, timedelta
from typing import Any, Dict, Optional

from pinako.func import files, util

MAX_MINUTES = 60


def _get_path(checksum: str) -> str:
    return "temporary-uploads/%s.dat" % checksum


def purge_old_uploads() -> None:
    now = datetime.now()
    for file in files.scan("temporary-uploads"):
        file_time = datetime.fromtimestamp(file.stat().st_ctime)
        if now - file_time > timedelta(minutes=MAX_MINUTES):
            files.delete("temporary-uploads/%s" % file.name)


def is_token(checksum: Any) -> bool:
    """Tokens are SHA-1 sums; anything else must not become a file path."""
    return (
        isinstance(checksum, str)
        and len(checksum) == 40
        and all(c in "0123456789abcdef" for c in checksum)
    )


def get(checksum: str) -> Optional[bytes]:
    if not is_token(checksum):
        return None
    return files.get(_get_path(checksum))


def save(content: bytes) -> str:
    checksum = util.get_sha1(content)
    path = _get_path(checksum)
    if not files.has(path):
        files.save(path, content)
    return checksum


def _meta_path(checksum: str) -> str:
    return "temporary-uploads/%s.json" % checksum


def save_metadata(checksum: str, metadata: Dict[str, Any]) -> None:
    """Remember where an upload came from (e.g. tags from gallery-dl)."""
    files.save(_meta_path(checksum), json.dumps(metadata).encode("utf-8"))


def get_metadata(checksum: str) -> Optional[Dict[str, Any]]:
    if not is_token(checksum):
        return None
    content = files.get(_meta_path(checksum))
    if not content:
        return None
    try:
        return json.loads(content.decode("utf-8"))
    except ValueError:
        return None
