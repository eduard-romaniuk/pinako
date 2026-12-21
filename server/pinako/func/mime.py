import io
import re
import zipfile
from typing import Optional

PSD = "image/vnd.adobe.photoshop"
KRITA = "application/x-krita"
OPENRASTER = "image/openraster"
CLIP_STUDIO = "application/x-clip-studio-paint"

ART_FILES = (PSD, KRITA, OPENRASTER, CLIP_STUDIO)


def get_mime_type(content: bytes) -> str:
    if not content:
        return "application/octet-stream"

    if content[0:3] == b"\xFF\xD8\xFF":
        return "image/jpeg"

    if content[0:6] == b"\x89PNG\x0D\x0A":
        return "image/png"

    if content[0:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"

    if content[8:12] == b"WEBP":
        return "image/webp"

    if content[0:2] == b"BM":
        return "image/bmp"

    if content[4:12] in (b"ftypavif", b"ftypavis"):
        return "image/avif"

    if content[4:12] == b"ftypmif1":
        return "image/heif"

    if content[4:12] in (b"ftypheic", b"ftypheix"):
        return "image/heic"

    if content[0:4] == b"8BPS" and content[4:6] == b"\x00\x01":
        return PSD

    if content[0:8] == b"CSFCHUNK":
        return CLIP_STUDIO

    if content[0:4] == b"PK\x03\x04":
        return _get_zip_art_mime_type(content)

    return "application/octet-stream"


def _get_zip_art_mime_type(content: bytes) -> str:
    """Krita and OpenRaster files are zips with a `mimetype` entry."""
    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            declared = archive.read("mimetype")[:64].decode("ascii").strip()
    except (zipfile.BadZipFile, KeyError, UnicodeDecodeError, ValueError):
        return "application/octet-stream"
    if declared == KRITA:
        return KRITA
    if declared == OPENRASTER:
        return OPENRASTER
    return "application/octet-stream"


def get_extension(mime_type: str) -> Optional[str]:
    extension_map = {
        "image/gif": "gif",
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/bmp": "bmp",
        "image/avif": "avif",
        "image/heif": "heif",
        "image/heic": "heic",
        PSD: "psd",
        KRITA: "kra",
        OPENRASTER: "ora",
        CLIP_STUDIO: "clip",
        "application/octet-stream": "dat",
    }
    return extension_map.get((mime_type or "").strip().lower(), None)


def is_image(mime_type: str) -> bool:
    return mime_type.lower() in (
        "image/jpeg",
        "image/png",
        "image/gif",
        "image/webp",
        "image/bmp",
        "image/avif",
        "image/heif",
        "image/heic",
    )


def is_art_file(mime_type: str) -> bool:
    """A drawing program's file, shown by the flat image stored inside it."""
    return (mime_type or "").lower() in ART_FILES


def is_supported(mime_type: str) -> bool:
    return is_image(mime_type) or is_art_file(mime_type)


def is_animated_gif(content: bytes) -> bool:
    pattern = b"\x21\xF9\x04[\x00-\xFF]{4}\x00[\x2C\x21]"
    return (
        get_mime_type(content) == "image/gif"
        and len(re.findall(pattern, content)) > 1
    )


def is_heif(mime_type: str) -> bool:
    return mime_type.lower() in (
        "image/heif",
        "image/heic",
        "image/avif",
    )
