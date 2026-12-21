from io import BytesIO

import pytest
from PIL import Image as PILImage

from pinako.func import images


def _png(width, height):
    buffer = BytesIO()
    PILImage.new("RGB", (width, height), (200, 30, 30)).save(buffer, "PNG")
    return buffer.getvalue()


@pytest.mark.parametrize(
    "size,expected",
    [
        ((1200, 2400), (600, 1200)),  # portrait: width becomes 600
        ((3000, 1500), (1200, 600)),  # landscape: height becomes 600
        ((400, 300), (400, 300)),  # small images are not upscaled
    ],
)
def test_resize_fill_keeps_aspect_ratio(size, expected):
    image = images.Image(_png(*size))
    image.resize_fill(600, 600)
    assert (image.width, image.height) == expected


def _webp_mode(content):
    assert content[:4] == b"RIFF" and content[8:12] == b"WEBP"
    return PILImage.open(BytesIO(content)).mode


def test_to_webp_opaque():
    image = images.Image(_png(64, 32))
    assert _webp_mode(image.to_webp()) == "RGB"


def test_to_webp_keeps_transparency():
    buffer = BytesIO()
    PILImage.new("RGBA", (64, 32), (200, 30, 30, 0)).save(buffer, "PNG")
    image = images.Image(buffer.getvalue())
    image.resize_fill(16, 16)
    content = image.to_webp()
    assert _webp_mode(content) == "RGBA"
    assert PILImage.open(BytesIO(content)).getpixel((0, 0))[3] == 0


def test_to_webp_animated_gif_is_a_still(read_asset):
    content = images.Image(read_asset("gif-animated.gif")).to_webp()
    assert getattr(PILImage.open(BytesIO(content)), "n_frames", 1) == 1
