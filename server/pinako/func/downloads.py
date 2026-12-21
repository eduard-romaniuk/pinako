"""
Zip export: download many items as one zip with readable file names.

Browsers can only save a streamed download by following a link, and links
can't carry the API's Authorization header. So an export takes two steps:
an authenticated POST stores what goes into the zip under a random token,
then a plain GET of /items/zip/<token>, which takes the file access cookie,
streams the zip. Tokens expire after MAX_MINUTES.
"""

import json
import os
import re
import secrets
import zipfile
from datetime import datetime, timedelta
from typing import Any, Dict, Iterator, List, Tuple

import sqlalchemy as sa

from pinako import config, db, errors, model
from pinako.func import files, items

MAX_MINUTES = 60
DEFAULT_MAX_ITEMS = 5000
_DIR = "temporary-downloads"
_CHUNK = 1024 * 1024


class ZipExportError(errors.ValidationError):
    pass


class ZipExportNotFoundError(errors.NotFoundError):
    pass


def get_max_items() -> int:
    value = (config.config.get("downloads") or {}).get("max_zip_items")
    return int(value) if value else DEFAULT_MAX_ITEMS


def _get_path(token: str) -> str:
    return "%s/%s.json" % (_DIR, token)


def purge_old_exports() -> None:
    now = datetime.now()
    for file in files.scan(_DIR):
        file_time = datetime.fromtimestamp(file.stat().st_ctime)
        if now - file_time > timedelta(minutes=MAX_MINUTES):
            files.delete("%s/%s" % (_DIR, file.name))


def clean_archive_name(name: str) -> str:
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f\x7f]+', "_", name or "")
    name = re.sub(r"\s+", " ", name).strip("._ ")[:100].rstrip("._ ")
    return name or "pinako"


def create_export(item_list: List[model.Item], name: str) -> Dict[str, Any]:
    """Store what goes into a zip; returns the token to stream it with."""
    if not item_list:
        raise ZipExportError("There are no items to download.")
    if len(item_list) > get_max_items():
        raise ZipExportError(
            "A zip can hold up to %d items; this one would have %d."
            % (get_max_items(), len(item_list))
        )
    token = secrets.token_hex(24)
    manifest = {
        "name": clean_archive_name(name),
        "items": [item.item_id for item in item_list],
    }
    files.save(_get_path(token), json.dumps(manifest).encode("utf-8"))
    return {
        "token": token,
        "name": manifest["name"] + ".zip",
        "count": len(item_list),
        "size": sum(item.file_size or 0 for item in item_list),
    }


def _read_manifest(token: str) -> Dict[str, Any]:
    if not re.fullmatch(r"[0-9a-f]{48}", token or ""):
        raise ZipExportNotFoundError("This download has expired.")
    content = files.get(_get_path(token))
    if content is None:
        raise ZipExportNotFoundError("This download has expired.")
    return json.loads(content.decode("utf-8"))


def get_export_entries(token: str) -> Tuple[str, List[Tuple[str, str]]]:
    """
    The zip's file name and its (path on disk, name in the zip) pairs.
    Items deleted since the export was made are left out.
    """
    manifest = _read_manifest(token)
    found = {
        item.item_id: item
        for item in db.session.query(model.Item)
        .filter(model.Item.item_id.in_(manifest["items"]))
        .options(
            sa.orm.selectinload(model.Item.tags).selectinload(model.Tag.names)
        )
        .all()
    }
    ordered = [found[i] for i in manifest["items"] if i in found]
    entries = []  # type: List[Tuple[str, str]]
    used = set()  # type: set
    for item in ordered:
        name = _unique(items.get_item_download_name(item), used)
        path = os.path.join(
            config.config["data_dir"], items.get_item_content_path(item)
        )
        entries.append((path, name))
    return manifest["name"] + ".zip", entries


def _unique(name: str, used: set) -> str:
    base, dot, ext = name.rpartition(".")
    if not dot:
        base, ext = name, ""
    candidate = name
    n = 2
    while candidate.lower() in used:
        candidate = "%s (%d)%s%s" % (base, n, dot, ext)
        n += 1
    used.add(candidate.lower())
    return candidate


class _Pipe:
    """A write-only, unseekable file whose writes are collected for yield."""

    def __init__(self) -> None:
        self.chunks = []  # type: List[bytes]
        self.offset = 0

    def write(self, data: bytes) -> int:
        if data:
            self.chunks.append(bytes(data))
            self.offset += len(data)
        return len(data)

    def tell(self) -> int:
        return self.offset

    def flush(self) -> None:
        pass

    def take(self) -> bytes:
        data = b"".join(self.chunks)
        self.chunks = []
        return data


def stream_zip(entries: List[Tuple[str, str]]) -> Iterator[bytes]:
    """
    Yield a zip of the files, without compression (images are already
    compressed) and without holding whole files in memory.
    """
    pipe = _Pipe()
    with zipfile.ZipFile(
        pipe, mode="w", compression=zipfile.ZIP_STORED, allowZip64=True
    ) as archive:
        for path, name in entries:
            if not os.path.exists(path):
                continue
            info = zipfile.ZipInfo.from_file(path, arcname=name)
            info.compress_type = zipfile.ZIP_STORED
            with open(path, "rb") as source, archive.open(
                info, mode="w", force_zip64=True
            ) as target:
                while True:
                    block = source.read(_CHUNK)
                    if not block:
                        break
                    target.write(block)
                    data = pipe.take()
                    if data:
                        yield data
            data = pipe.take()
            if data:
                yield data
    data = pipe.take()
    if data:
        yield data
