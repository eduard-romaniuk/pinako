"""
Files of drawing programs (Photoshop, Krita, OpenRaster, Clip Studio).

Pinako never draws layers. It shows the flattened image the program saved
inside the file, and keeps the file itself for download.
"""

import io
import os
import sqlite3
import struct
import tempfile
import zipfile
from typing import NamedTuple, Optional

from PIL import Image as PILImage

from pinako import errors
from pinako.func import mime


class FlatImage(NamedTuple):
    # PNG bytes of the flattened image; None if the file holds none
    preview: Optional[bytes]
    # the size of the canvas, which may be larger than the preview
    width: Optional[int]
    height: Optional[int]


class NoFlatImageError(errors.ProcessingError):
    pass


# the zip entry both Krita and OpenRaster write the merged image to
_MERGED_IMAGE = "mergedimage.png"
# a flattened image can't be larger than this many pixels (decompression
# bomb guard, about a 16000 x 16000 canvas)
_MAX_PIXELS = 260_000_000


def extract_flat_image(content: bytes, mime_type: str) -> FlatImage:
    """Read the flattened image out of an art program file.

    Raises ProcessingError if the file is broken. A Photoshop file that was
    saved without a flattened image gives a FlatImage with no preview.
    """
    if mime_type == mime.PSD:
        return _from_psd(content)
    if mime_type in (mime.KRITA, mime.OPENRASTER):
        return _from_zip(content)
    if mime_type == mime.CLIP_STUDIO:
        return _from_clip(content)
    raise errors.ProcessingError("Not an art program file: %r." % mime_type)


def _to_png(data: bytes) -> bytes:
    """The image as PNG, unchanged if it already is one."""
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return data
    image = PILImage.open(io.BytesIO(data))
    return _save_png(image)


def _save_png(image: PILImage.Image) -> bytes:
    if image.mode not in ("RGB", "RGBA", "L", "LA"):
        image = image.convert("RGBA" if "A" in image.getbands() else "RGB")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG", compress_level=3)
    return buffer.getvalue()


def _check_size(width: int, height: int) -> None:
    if width <= 0 or height <= 0 or width * height > _MAX_PIXELS:
        raise errors.ProcessingError("The canvas size is not supported.")


# Photoshop ---------------------------------------------------------------

_PSD_VERSION_INFO = 1057


def psd_has_merged_data(content: bytes) -> bool:
    """Whether Photoshop saved a real flattened image ("Maximize
    Compatibility"). Without it the image section is empty or a stand-in.

    Files without the version info resource are old enough to always have
    one.
    """
    try:
        # header: 26 bytes; then the colour mode data section
        position = 26
        (length,) = struct.unpack_from(">I", content, position)
        position += 4 + length
        (resources_length,) = struct.unpack_from(">I", content, position)
        position += 4
        end = position + resources_length
        while position + 12 <= end:
            if content[position : position + 4] != b"8BIM":
                break
            (resource_id,) = struct.unpack_from(">H", content, position + 4)
            name_length = content[position + 6]
            # a Pascal string padded to an even size, including its length
            position += 6 + ((1 + name_length + 1) & ~1)
            (size,) = struct.unpack_from(">I", content, position)
            position += 4
            if resource_id == _PSD_VERSION_INFO:
                return content[position + 4] != 0
            position += (size + 1) & ~1
    except (struct.error, IndexError):
        pass
    return True


def _from_psd(content: bytes) -> FlatImage:
    try:
        image = PILImage.open(io.BytesIO(content))
        width, height = image.size
    except Exception as ex:  # noqa: BLE001
        raise errors.ProcessingError("Unreadable Photoshop file.") from ex
    _check_size(width, height)
    if not psd_has_merged_data(content):
        return FlatImage(None, width, height)
    try:
        image.load()
        return FlatImage(_save_png(image), width, height)
    except Exception:  # noqa: BLE001
        # e.g. a bit depth Pillow can't read
        return FlatImage(None, width, height)


# Krita and OpenRaster ----------------------------------------------------


def _from_zip(content: bytes) -> FlatImage:
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            info = archive.getinfo(_MERGED_IMAGE)
            if info.file_size > 1_000_000_000:
                raise errors.ProcessingError("The flattened image is huge.")
            data = archive.read(info)
        image = PILImage.open(io.BytesIO(data))
        width, height = image.size
    except (KeyError, zipfile.BadZipFile) as ex:
        raise NoFlatImageError(
            "Couldn't find a flattened image in this file."
        ) from ex
    except errors.ProcessingError:
        raise
    except Exception as ex:  # noqa: BLE001
        raise errors.ProcessingError("Unreadable flattened image.") from ex
    _check_size(width, height)
    return FlatImage(_to_png(data), width, height)


# Clip Studio -------------------------------------------------------------


def _clip_database(content: bytes) -> bytes:
    """The SQLite database chunk of a .clip file."""
    position = 24
    try:
        while position + 16 <= len(content):
            if content[position : position + 4] != b"CHNK":
                break
            name = content[position + 4 : position + 8]
            (size,) = struct.unpack_from(">I", content, position + 12)
            body = content[position + 16 : position + 16 + size]
            if name == b"SQLi":
                return body
            position += 16 + size
    except struct.error:
        pass
    raise NoFlatImageError("Couldn't find a flattened image in this file.")


def _from_clip(content: bytes) -> FlatImage:
    database = _clip_database(content)
    handle, path = tempfile.mkstemp(suffix=".sqlite")
    try:
        with os.fdopen(handle, "wb") as out:
            out.write(database)
        connection = sqlite3.connect("file:%s?mode=ro" % path, uri=True)
        try:
            preview_row = connection.execute(
                "SELECT ImageData FROM CanvasPreview "
                "ORDER BY ImageWidth * ImageHeight DESC LIMIT 1"
            ).fetchone()
            canvas_row = connection.execute(
                "SELECT CanvasWidth, CanvasHeight FROM Canvas LIMIT 1"
            ).fetchone()
        finally:
            connection.close()
    except sqlite3.Error as ex:
        raise NoFlatImageError(
            "Couldn't find a flattened image in this file."
        ) from ex
    finally:
        os.unlink(path)
    if not preview_row or not preview_row[0]:
        raise NoFlatImageError("Couldn't find a flattened image in this file.")
    try:
        data = bytes(preview_row[0])
        image = PILImage.open(io.BytesIO(data))
        width, height = image.size
    except Exception as ex:  # noqa: BLE001
        raise errors.ProcessingError("Unreadable flattened image.") from ex
    _check_size(width, height)
    if canvas_row and canvas_row[0] and canvas_row[1]:
        # the preview is smaller than the canvas, so say how large it is
        width, height = int(canvas_row[0]), int(canvas_row[1])
    return FlatImage(_to_png(data), width, height)
