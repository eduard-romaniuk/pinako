import json
import os
import subprocess
from unittest.mock import patch

import pytest

from pinako import errors, model
from pinako.func import gallery_dl


@pytest.fixture(autouse=True)
def inject_config(config_injector, tmpdir):
    config_injector(
        {
            "max_dl_filesize": 25e6,
            "user_agent": None,
            "gallery_dl": {"dir": str(tmpdir.mkdir("gdl"))},
        }
    )


DANBOORU = {
    "category": "danbooru",
    "id": 123,
    "source": "https://www.pixiv.net/artworks/1",
    "tags_artist": ["some_artist"],
    "tags_copyright": ["original", "some_series"],
    "tags_character": ["some_character"],
    "tags_general": ["1girl", "Long Hair", "translation_request"],
    "tags_meta": ["highres", "commentary_request", "bad_pixiv_id"],
}


def test_tags_from_danbooru_metadata():
    assert gallery_dl.tags_from_metadata(DANBOORU) == {
        "some_artist": model.Tag.TYPE_ARTIST,
        "some_series": model.Tag.TYPE_SERIES,
        "some_character": model.Tag.TYPE_CHARACTER,
        "1girl": model.Tag.TYPE_GENERAL,
        "long_hair": model.Tag.TYPE_GENERAL,
        "highres": model.Tag.TYPE_META,
    }


def test_tags_from_gelbooru_metadata(config_injector):
    meta = {
        "category": "gelbooru",
        "basecategory": "booru",
        "tags": "a b c",
        "tags_artist": "x",
        "tags_general": "a b",
        "tags_metadata": "absurdres",
    }
    assert gallery_dl.tags_from_metadata(meta) == {
        "x": model.Tag.TYPE_ARTIST,
        "a": model.Tag.TYPE_GENERAL,
        "b": model.Tag.TYPE_GENERAL,
        "absurdres": model.Tag.TYPE_META,
    }


def test_meta_tags_can_be_left_out(config_injector):
    config_injector({"gallery_dl": {"include_meta": False, "skip_tags": []}})
    tags = gallery_dl.tags_from_metadata(DANBOORU)
    assert "highres" not in tags
    assert "translation_request" in tags


def test_untyped_booru_tags_are_general():
    meta = {"category": "safebooru", "basecategory": "booru", "tags": "a b"}
    assert gallery_dl.tags_from_metadata(meta) == {
        "a": model.Tag.TYPE_GENERAL,
        "b": model.Tag.TYPE_GENERAL,
    }


def test_tags_of_other_sites_are_ignored():
    meta = {"category": "twitter", "tags": ["hashtag"]}
    assert gallery_dl.tags_from_metadata(meta) == {}


def test_sources():
    assert gallery_dl.sources_from_metadata(DANBOORU, "https://x/") == [
        "https://danbooru.donmai.us/posts/123",
        "https://www.pixiv.net/artworks/1",
    ]
    assert gallery_dl.sources_from_metadata(
        {"category": "twitter", "source": "nope"}, "https://x.com/a/1"
    ) == ["https://x.com/a/1"]


@pytest.mark.parametrize(
    "stderr,expected",
    [
        (
            "[danbooru][error] HttpError: '404 Not Found' for 'x'\n",
            "danbooru: HttpError: '404 Not Found' for 'x'",
        ),
        (
            "[downloader.http][warning] '404 File not found' for 'u'\n"
            "[download][error] Failed to download a.png\n",
            "Download failed: downloader.http: '404 File not found' for 'u'",
        ),
        ("", "exit code 4"),
    ],
)
def test_error_messages(stderr, expected):
    result = subprocess.CompletedProcess([], 4, "", stderr)
    assert gallery_dl._error_from(result) == expected


def _fake_run(files, returncode=0, stderr=""):
    """A stand-in for gallery-dl that writes files and metadata."""

    def run(url, folder, first=1, count=20, indexes=None):
        target = os.path.join(folder, "files")
        os.makedirs(target)
        for name, content, meta in files:
            with open(os.path.join(target, name), "wb") as handle:
                handle.write(content)
            if meta is not None:
                with open(os.path.join(target, name + ".json"), "w") as h:
                    json.dump(meta, h)
        return subprocess.CompletedProcess([], returncode, "", stderr)

    return run


def test_fetch_reads_files_and_metadata(read_asset):
    png = read_asset("png.png")
    run = _fake_run([("danbooru_123.png", png, DANBOORU)])
    with patch("pinako.func.gallery_dl._run_gallery_dl", run):
        found, skipped = gallery_dl.fetch("https://danbooru.donmai.us/posts/1")
    assert skipped == 0
    assert len(found) == 1
    assert found[0].content == png
    assert found[0].site == "danbooru"
    assert "artist:some_artist" in found[0].tags
    assert "series:some_series" in found[0].tags
    assert "char:some_character" in found[0].tags
    assert "meta:highres" in found[0].tags
    assert "1girl" in found[0].tags
    assert found[0].sources[0] == "https://danbooru.donmai.us/posts/123"


def test_fetch_skips_non_images(read_asset):
    run = _fake_run(
        [
            ("a.png", read_asset("png.png"), {}),
            ("b.mp4", read_asset("mp4.mp4"), {}),
        ]
    )
    with patch("pinako.func.gallery_dl._run_gallery_dl", run):
        found, skipped = gallery_dl.fetch("https://example.com/post/1")
    assert [f.name for f in found] == ["a.png"]
    assert skipped == 1


def test_fetch_only_videos(read_asset):
    run = _fake_run([("b.mp4", read_asset("mp4.mp4"), {})])
    with patch("pinako.func.gallery_dl._run_gallery_dl", run):
        with pytest.raises(gallery_dl.GalleryDlError, match="images only"):
            gallery_dl.fetch("https://example.com/post/1")


def test_fetch_reports_errors():
    run = _fake_run([], 4, "[danbooru][error] AuthRequired: login\n")
    with patch("pinako.func.gallery_dl._run_gallery_dl", run):
        with pytest.raises(gallery_dl.GalleryDlError, match="AuthRequired"):
            gallery_dl.fetch("https://danbooru.donmai.us/posts/1")


def test_fetch_falls_back_to_direct_links(read_asset):
    run = _fake_run([], gallery_dl.UNSUPPORTED_URL)
    with patch("pinako.func.gallery_dl._run_gallery_dl", run), patch(
        "pinako.func.net.download", return_value=read_asset("png.png")
    ):
        found, _ = gallery_dl.fetch("https://example.com/image?id=1")
    assert found[0].name == "image"
    assert found[0].tags == []
    assert found[0].sources == ["https://example.com/image?id=1"]


def test_fetch_rejects_unsupported_pages():
    run = _fake_run([], gallery_dl.UNSUPPORTED_URL)
    with patch("pinako.func.gallery_dl._run_gallery_dl", run), patch(
        "pinako.func.net.download", return_value=b"<html></html>"
    ):
        with pytest.raises(gallery_dl.UnsupportedUrlError):
            gallery_dl.fetch("https://example.com/")


def test_fetch_rejects_other_schemes():
    with pytest.raises(errors.ProcessingError):
        gallery_dl.fetch("file:///etc/passwd")


def test_update_rejects_bad_versions():
    with pytest.raises(gallery_dl.GalleryDlError):
        gallery_dl.update("1.0 --index-url http://x")


def test_update_switches_to_the_new_copy(tmpdir):
    def pip(target, spec, timeout):
        os.makedirs(os.path.join(target, "gallery_dl"))
        open(os.path.join(target, "gallery_dl", "__init__.py"), "w").close()

    with patch("pinako.func.gallery_dl._pip_install", pip), patch(
        "pinako.func.gallery_dl.get_version", return_value="9.9.9"
    ):
        state = gallery_dl.update()
    assert state["lib"].startswith("lib-")
    assert state["lastError"] is None
    lib, origin = gallery_dl._installed()
    assert origin == "volume"
    assert lib.endswith(state["lib"])


def test_failed_update_keeps_the_old_copy():
    def pip(target, spec, timeout):
        raise gallery_dl.GalleryDlError("no network")

    with patch("pinako.func.gallery_dl._pip_install", pip):
        with pytest.raises(gallery_dl.GalleryDlError):
            gallery_dl.update()
    state = gallery_dl._read_state()
    assert "lib" not in state
    assert state["lastError"] == "no network"
    assert not [
        e for e in os.listdir(gallery_dl.update_dir()) if e.startswith("lib-")
    ]


def test_auto_update_modes(config_injector, tmpdir):
    folder = str(tmpdir.mkdir("auto"))
    config_injector({"gallery_dl": {"dir": folder, "auto_update": "off"}})
    assert gallery_dl.maybe_auto_update(on_start=True) is None
    with patch("pinako.func.gallery_dl._update_quietly"):
        config_injector(
            {"gallery_dl": {"dir": folder, "auto_update": "start"}}
        )
        assert gallery_dl.maybe_auto_update(on_start=True) is not None
        assert gallery_dl.maybe_auto_update() is None
        config_injector(
            {"gallery_dl": {"dir": folder, "auto_update": "weekly"}}
        )
        assert gallery_dl.maybe_auto_update() is not None
        gallery_dl._write_state({"lastCheck": "2999-01-01T00:00:00"})
        assert gallery_dl.maybe_auto_update() is None


def test_thumbnail(read_asset):
    preview, width, height = gallery_dl.thumbnail(read_asset("png.png"))
    assert preview.startswith("data:image/jpeg;base64,")
    assert width > 0 and height > 0
    assert gallery_dl.thumbnail(b"nope") == (None, 0, 0)


def test_danbooru_commentary_with_translation():
    meta = {
        "category": "danbooru",
        "artist_commentary": {
            "original_title": "注视",
            "original_description": '[b]hi[/b] "tag":[https://x.com/t]',
            "translated_title": "Gazing",
            "translated_description": "",
        },
    }
    assert gallery_dl.description_from_metadata(meta) == (
        "注视\n\nhi tag (https://x.com/t)\n\nTranslation:\nGazing"
    )


def test_danbooru_commentary_without_translation():
    meta = {
        "category": "danbooru",
        "artist_commentary": {
            "original_title": "",
            "original_description": "same",
            "translated_title": "",
            "translated_description": "same",
        },
    }
    assert gallery_dl.description_from_metadata(meta) == "same"


def test_pixiv_caption_is_plain_text():
    meta = {
        "category": "pixiv",
        "title": "Title",
        "caption": 'a<br />b &amp; <a href="https://e.com/p">my page</a>',
    }
    assert gallery_dl.description_from_metadata(meta) == (
        "Title\n\na\nb & my page (https://e.com/p)"
    )


def test_tweet_text_and_no_commentary():
    assert (
        gallery_dl.description_from_metadata(
            {"category": "twitter", "content": "hello\n\n\n\nworld"}
        )
        == "hello\n\nworld"
    )
    assert gallery_dl.description_from_metadata({"category": "gelbooru"}) == ""


def test_commentary_can_be_turned_off(config_injector):
    config_injector({"gallery_dl": {"import_description": False}})
    meta = {"category": "twitter", "content": "hello"}
    assert gallery_dl.description_from_metadata(meta) == ""


def test_fetch_returns_the_description(read_asset):
    meta = dict(DANBOORU, artist_commentary={"original_description": "hi"})
    run = _fake_run([("a.png", read_asset("png.png"), meta)])
    with patch("pinako.func.gallery_dl._run_gallery_dl", run):
        found, _ = gallery_dl.fetch("https://danbooru.donmai.us/posts/1")
    assert found[0].description == "hi"


def test_fetch_past_the_last_image_is_empty():
    with patch(
        "pinako.func.gallery_dl._run_gallery_dl",
        side_effect=_fake_run([]),
    ) as run, patch("pinako.func.gallery_dl.maybe_auto_update"):
        assert gallery_dl.fetch(
            "https://danbooru.donmai.us/posts?tags=x", first=21, count=5
        ) == ([], 0)
    assert run.call_args.args[2:] == (21, 5, None)


def test_list_entries_reads_the_dump():
    dump = json.dumps(
        [
            [2, {"category": "danbooru", "id": 7}],
            [
                3,
                "https://cdn/a.png",
                {"category": "danbooru", "id": 7, "md5": "AB" * 16},
            ],
            [
                3,
                "https://cdn/v.mp4",
                {"category": "danbooru", "id": 9, "extension": "mp4"},
            ],
            [3, "https://cdn/b.png", {"category": "pixiv", "id": 8}],
        ]
    )
    with patch("pinako.func.gallery_dl._usable_lib", return_value=None), patch(
        "pinako.func.gallery_dl._run",
        return_value=subprocess.CompletedProcess([], 0, dump, ""),
    ) as run:
        entries, listed = gallery_dl.list_entries("https://x/list", 21, 5)
    assert listed == 3
    assert entries == [
        gallery_dl.Entry(21, "https://danbooru.donmai.us/posts/7", "ab" * 16),
        gallery_dl.Entry(23, None, None),
    ]
    args = run.call_args.args[0]
    assert args[args.index("--range") + 1] == "21-25"
    assert "--resolve-json" in args
    # a page it didn't follow to its posts can't be listed
    queue = json.dumps([[6, "https://x/posts?tags=a", {}]])
    with patch(
        "pinako.func.gallery_dl._run",
        return_value=subprocess.CompletedProcess([], 0, queue, ""),
    ):
        with pytest.raises(gallery_dl.GalleryDlError):
            gallery_dl.list_entries("https://x/artists/1", 1, 5)
    with patch(
        "pinako.func.gallery_dl._run",
        return_value=subprocess.CompletedProcess(
            [], 64, "", "[gallery-dl][error] No suitable extractor"
        ),
    ):
        with pytest.raises(gallery_dl.GalleryDlError):
            gallery_dl.list_entries("https://x/list", 1, 5)
