import pytest

from pinako.func import mime


@pytest.mark.parametrize(
    "input_path,expected_mime_type",
    [
        # video and Flash are not supported
        ("mp4.mp4", "application/octet-stream"),
        ("mov.mov", "application/octet-stream"),
        ("webm.webm", "application/octet-stream"),
        ("flash.swf", "application/octet-stream"),
        ("png.png", "image/png"),
        ("jpeg.jpg", "image/jpeg"),
        ("gif.gif", "image/gif"),
        ("webp.webp", "image/webp"),
        ("bmp.bmp", "image/bmp"),
        ("avif.avif", "image/avif"),
        ("avif-avis.avif", "image/avif"),
        ("heif.heif", "image/heif"),
        ("heic.heic", "image/heic"),
        ("heic-heix.heic", "image/heic"),
        ("text.txt", "application/octet-stream"),
    ],
)
def test_get_mime_type(read_asset, input_path, expected_mime_type):
    assert mime.get_mime_type(read_asset(input_path)) == expected_mime_type


def test_get_mime_type_for_empty_file():
    assert mime.get_mime_type(b"") == "application/octet-stream"


@pytest.mark.parametrize(
    "mime_type,expected_extension",
    [
        ("image/png", "png"),
        ("image/jpeg", "jpg"),
        ("image/gif", "gif"),
        ("image/webp", "webp"),
        ("image/bmp", "bmp"),
        ("image/avif", "avif"),
        ("image/heif", "heif"),
        ("image/heic", "heic"),
        ("application/octet-stream", "dat"),
    ],
)
def test_get_extension(mime_type, expected_extension):
    assert mime.get_extension(mime_type) == expected_extension


@pytest.mark.parametrize(
    "input_mime_type,expected_state",
    [
        ("image/gif", True),
        ("image/png", True),
        ("image/jpeg", True),
        ("image/bmp", True),
        ("image/avif", True),
        ("image/heic", True),
        ("image/heif", True),
        ("IMAGE/GIF", True),
        ("IMAGE/PNG", True),
        ("IMAGE/JPEG", True),
        ("IMAGE/BMP", True),
        ("IMAGE/AVIF", True),
        ("IMAGE/HEIC", True),
        ("IMAGE/HEIF", True),
        ("image/anything_else", False),
        ("not an image", False),
    ],
)
def test_is_image(input_mime_type, expected_state):
    assert mime.is_image(input_mime_type) == expected_state


@pytest.mark.parametrize(
    "input_path,expected_state",
    [
        ("gif.gif", False),
        ("gif-animated.gif", True),
    ],
)
def test_is_animated_gif(read_asset, input_path, expected_state):
    assert mime.is_animated_gif(read_asset(input_path)) == expected_state


@pytest.mark.parametrize(
    "input_mime_type,expected_state",
    [
        ("image/gif", False),
        ("image/png", False),
        ("image/jpeg", False),
        ("image/avif", True),
        ("image/heic", True),
        ("image/heif", True),
        ("IMAGE/GIF", False),
        ("IMAGE/PNG", False),
        ("IMAGE/JPEG", False),
        ("IMAGE/AVIF", True),
        ("IMAGE/HEIC", True),
        ("IMAGE/HEIF", True),
        ("image/anything_else", False),
        ("not an image", False),
    ],
)
def test_is_heif(input_mime_type, expected_state):
    assert mime.is_heif(input_mime_type) == expected_state
