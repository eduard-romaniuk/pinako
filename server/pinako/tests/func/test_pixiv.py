import json
from unittest.mock import patch

import pytest

from pinako.func import gallery_dl, net, pixiv

DATE = "img/2024/01/02/03/04/05/"
SMALL = "https://i.pximg.net/img-master/" + DATE + "123_p%d_master1200.jpg"
THUMB = (
    "https://i.pximg.net/c/250x250_80_a2/custom-thumb/"
    + DATE
    + "123_p0_custom1200.jpg"
)
ORIGINAL = "https://i.pximg.net/img-original/" + DATE + "123_p%d.%s"
PAGE = "https://www.pixiv.net/en/artworks/123"


@pytest.fixture(autouse=True)
def inject_config(config_injector, tmpdir):
    config_injector(
        {
            "max_dl_filesize": 25e6,
            "user_agent": None,
            "gallery_dl": {"dir": str(tmpdir.mkdir("gdl"))},
        }
    )


class Pixiv:
    """A stand-in for the website and its image server."""

    def __init__(self, files, details=None, pages=None):
        self.files = files
        self.answers = {"123": details, "123/pages": pages}
        self.asked = []

    def __call__(self, url, referer=None, user_agent=None):
        self.asked.append(url)
        assert referer == "https://www.pixiv.net/"
        if url.startswith(pixiv.SITE + "ajax/illust/"):
            body = self.answers[url.split("/illust/")[1]]
            if body is None:
                raise net.DownloadError("HTTP 403")
            return json.dumps({"error": False, "body": body}).encode()
        if url not in self.files:
            raise net.DownloadError("HTTP 404")
        return self.files[url]


def _details(count, **extra):
    return {
        "illustType": 0,
        "illustTitle": "Winter",
        "illustComment": 'x<br /><a href="/jump.php?https%3A%2F%2Fe.com">e</a>',
        "pageCount": count,
        "urls": {"original": None, "regular": None},
        **extra,
    }


def _use(site):
    return patch("pinako.func.net.download", side_effect=site)


@pytest.mark.parametrize(
    "url,expected",
    [
        (PAGE, "123"),
        ("https://www.pixiv.net/artworks/123#2", "123"),
        ("http://pixiv.net/member_illust.php?mode=medium&illust_id=9", "9"),
        ("https://www.pixiv.net/en/users/123", None),
        ("https://example.com/artworks/123", None),
    ],
)
def test_artwork_of(url, expected):
    assert pixiv.artwork_of(url) == expected


def test_image_of():
    assert pixiv.image_of(SMALL % 2) == ("123", 2)
    assert pixiv.image_of(THUMB) == ("123", 0)
    assert pixiv.image_of(ORIGINAL % (1, "png")) == ("123", 1)
    hashed = SMALL.replace("123_p", "123-0a1b2c_p") % 0
    assert pixiv.image_of(hashed) == ("123", 0)
    assert pixiv.originals(hashed)[0].endswith("/123-0a1b2c_p0.jpg")
    avatar = "https://i.pximg.net/user-profile/" + DATE + "9_ab_170.jpg"
    assert pixiv.image_of(avatar) is None


def test_original_from_a_small_copy(read_asset):
    site = Pixiv({ORIGINAL % (1, "png"): read_asset("png.png")})
    with _use(site):
        file = gallery_dl.pixiv_original(SMALL % 1)
    assert file.name == "123_p1.png"
    assert file.sources == [
        "https://www.pixiv.net/artworks/123",
        ORIGINAL % (1, "png"),
    ]
    assert file.saved_from == ORIGINAL % (1, "png")


def _no_login():
    return patch(
        "pinako.func.gallery_dl._run_gallery_dl",
        return_value=type(
            "Result",
            (),
            {
                "returncode": 16,
                "stderr": "[pixiv][error] AuthenticationError: "
                "'refresh-token' required.\n",
            },
        )(),
    )


def test_artwork_without_a_login(read_asset):
    png, jpeg = read_asset("png.png"), read_asset("jpeg.jpg")
    addresses = [ORIGINAL % (0, "png"), ORIGINAL % (1, "jpg")]
    site = Pixiv(
        dict(zip(addresses, [png, jpeg])),
        _details(2),
        [{"urls": {"original": a}} for a in addresses],
    )
    with _use(site), _no_login():
        files, _ = gallery_dl.fetch(PAGE)
        second, _ = gallery_dl.fetch(PAGE, indexes=[2])
        beyond, _ = gallery_dl.fetch(PAGE, first=21, count=20)
    assert [f.content for f in files] == [png, jpeg]
    assert [f.saved_from for f in files] == addresses
    assert files[0].description == "Winter\n\nx\ne (https://e.com)"
    assert [f.content for f in second] == [jpeg]
    assert beyond == []


def test_hidden_originals_are_worked_out_from_a_thumbnail(read_asset):
    site = Pixiv(
        {
            ORIGINAL % (0, "jpg"): read_asset("jpeg.jpg"),
            ORIGINAL % (1, "png"): read_asset("png.png"),
        },
        _details(2, userIllusts={"123": {"url": THUMB}}),
    )
    with _use(site), _no_login():
        files, _ = gallery_dl.fetch(PAGE)
    assert [f.name for f in files] == ["123_p0.jpg", "123_p1.png"]


def test_artworks_pixiv_does_not_show():
    with _use(Pixiv({}, _details(1))), _no_login():
        with pytest.raises(gallery_dl.GalleryDlError, match="signed in"):
            gallery_dl.fetch(PAGE)
    with _use(Pixiv({}, _details(1, illustType=2))), _no_login():
        with pytest.raises(gallery_dl.GalleryDlError, match="animation"):
            gallery_dl.fetch(PAGE)
    with _use(Pixiv({})), _no_login():
        with pytest.raises(gallery_dl.GalleryDlError, match="403"):
            gallery_dl.fetch(PAGE)


def test_listing_without_a_login():
    pages = [{"urls": {"original": ORIGINAL % (i, "png")}} for i in range(3)]
    site = Pixiv({}, _details(3), pages)
    with _use(site), patch(
        "pinako.func.gallery_dl._list_entries",
        side_effect=gallery_dl.GalleryDlError("login"),
    ):
        entries, listed = gallery_dl.list_entries(PAGE, 2, 20)
        with pytest.raises(gallery_dl.GalleryDlError, match="login"):
            gallery_dl.list_entries("https://example.com/1", 1, 20)
    assert [e.index for e in entries] == [2, 3]
    assert listed == 2


def test_sources_with_a_login():
    meta = {
        "category": "pixiv",
        "id": 123,
        "image_url": ORIGINAL % (0, "png"),
    }
    assert gallery_dl.sources_from_metadata(meta, PAGE) == [
        "https://www.pixiv.net/artworks/123",
        ORIGINAL % (0, "png"),
    ]
