import pytest

from pinako.func import sites


@pytest.mark.parametrize(
    "text,expected",
    [
        ("https://www.pixiv.net/artworks/1", "pixiv"),
        ("https://pixiv.me/name", "pixiv"),
        ("https://i.pximg.net/img/1.png", "pixiv"),
        ("https://twitter.com/a/status/1", "x"),
        ("https://x.com/a/status/1", "x"),
        ("https://pbs.twimg.com/media/a.jpg", "x"),
        ("https://name.fanbox.cc/posts/1", "fanbox"),
        ("https://danbooru.donmai.us/posts/1", "danbooru"),
        ("https://youtu.be/abc", "youtube"),
        ("HTTPS://WWW.Example.com/a", "example.com"),
        ("https://m.example.com/a", "example.com"),
        ("https://i.imgur.com/a.png", "i.imgur.com"),
        ("http://imgur.com/a", "imgur.com"),
        ("https://example.com:8080/a", "example.com"),
        ("Artbook, page 12", "other"),
        ("example.com/a", "other"),
        ("ftp://example.com/a", "other"),
        ("https://", "other"),
        ("https://[bad", "other"),
    ],
)
def test_site_of(text, expected):
    assert sites.site_of(text) == expected


def test_site_name():
    assert sites.site_name("pixiv") == "Pixiv"
    assert sites.site_name("i.imgur.com") == "i.imgur.com"
    assert sites.site_name("other") == "Other"
