"""Small drawing program files built for tests."""

import io
import os
import sqlite3
import struct
import tempfile
import zipfile
from typing import Optional

from PIL import Image


def png(width: int = 8, height: int = 6, color=(200, 30, 30)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", (width, height), color).save(buffer, format="PNG")
    return buffer.getvalue()


def psd(
    width: int = 8,
    height: int = 6,
    merged: bool = True,
    version_info: bool = True,
    color=(200, 30, 30),
) -> bytes:
    """An RGB, 8 bit Photoshop file with raw pixel data."""
    header = b"8BPS" + struct.pack(">H", 1) + b"\x00" * 6
    header += struct.pack(">HIIHH", 3, height, width, 8, 3)
    resources = b""
    if version_info:
        data = struct.pack(">I", 1) + (b"\x01" if merged else b"\x00")
        data += struct.pack(">I", 1) + b"\x00\x00"  # writer name
        data += struct.pack(">I", 1) + b"\x00\x00"  # reader name
        data += struct.pack(">I", 1)
        if len(data) % 2:
            data += b"\x00"
        resources = b"8BIM" + struct.pack(">H", 1057) + b"\x00\x00"
        resources += struct.pack(">I", len(data)) + data
    body = struct.pack(">I", 0)  # colour mode data
    body += struct.pack(">I", len(resources)) + resources
    body += struct.pack(">I", 0)  # layer and mask info
    body += struct.pack(">H", 0)  # raw image data
    for channel in color:
        body += bytes([channel]) * (width * height)
    return header + body


def zip_file(mime_type: str, merged: Optional[bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr(
            "mimetype", mime_type, compress_type=zipfile.ZIP_STORED
        )
        archive.writestr("stack.xml", "<image/>")
        if merged is not None:
            archive.writestr("mergedimage.png", merged)
    return buffer.getvalue()


def krita(merged: Optional[bytes] = None, with_merged: bool = True) -> bytes:
    return zip_file(
        "application/x-krita",
        (merged or png()) if with_merged else None,
    )


def openraster(merged: Optional[bytes] = None) -> bytes:
    return zip_file("image/openraster", merged or png())


def clip(
    preview: Optional[bytes] = None,
    canvas=(16, 12),
    with_preview: bool = True,
) -> bytes:
    """A Clip Studio file whose preview is half the canvas size."""
    preview = preview or png(canvas[0] // 2, canvas[1] // 2)
    handle, path = tempfile.mkstemp(suffix=".sqlite")
    os.close(handle)
    try:
        connection = sqlite3.connect(path)
        connection.execute(
            "CREATE TABLE Canvas (CanvasWidth REAL, CanvasHeight REAL)"
        )
        connection.execute(
            "CREATE TABLE CanvasPreview (ImageWidth INTEGER, "
            "ImageHeight INTEGER, ImageData BLOB)"
        )
        connection.execute("INSERT INTO Canvas VALUES (?, ?)", canvas)
        if with_preview:
            connection.execute(
                "INSERT INTO CanvasPreview VALUES (?, ?, ?)",
                (canvas[0] // 2, canvas[1] // 2, preview),
            )
        connection.commit()
        connection.close()
        with open(path, "rb") as source:
            database = source.read()
    finally:
        os.unlink(path)
    out = b"CSFCHUNK" + b"\x00" * 16
    out += b"CHNK" + b"Head" + b"\x00" * 4 + struct.pack(">I", 4) + b"abcd"
    out += (
        b"CHNK"
        + b"SQLi"
        + b"\x00" * 4
        + struct.pack(">I", len(database))
        + database
    )
    return out
