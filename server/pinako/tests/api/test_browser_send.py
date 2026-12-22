from unittest.mock import patch

import pytest

from io import BytesIO

from PIL import Image

from pinako import api, db, errors, model
from pinako.func import (
    browser_jobs,
    browser_send,
    cache,
    file_uploads,
    folders,
    gallery_dl,
    net,
    sites,
)

POST = "https://danbooru.donmai.us/posts/123"
PAGE = "https://example.com/blog/winter"
IMAGE = "https://cdn.example.com/img/winter_small.png"


@pytest.fixture(autouse=True)
def inject_config(config_injector, tmpdir):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "secret": "test",
            "thumbnails": {"item_size": 300, "item_large_size": 600},
            "tag_name_regex": r"^\S+$",
            "tag_category_name_regex": r"^[^\s%+#/]+$",
            "webhooks": [],
            "allow_broken_uploads": False,
            "privileges": {
                "uploads:create": model.User.RANK_REGULAR,
                "uploads:create:from_url": model.User.RANK_REGULAR,
                "items:create": model.User.RANK_REGULAR,
                "items:list": model.User.RANK_REGULAR,
                "items:autotag": model.User.RANK_REGULAR,
                "items:edit:folders": model.User.RANK_REGULAR,
                "tags:create": model.User.RANK_REGULAR,
            },
            "autotag": {},
            "saucenao": {"enabled": True, "api_key": "key"},
            "gallery_dl": {"dir": str(tmpdir.mkdir("gdl"))},
        }
    )


@pytest.fixture(autouse=True)
def quiet():
    with patch("pinako.func.snapshots._item_to_webhooks"), patch(
        "pinako.func.autotag._builtin_category_map", return_value={}
    ), patch("pinako.func.items.serialize_item") as serialize:
        serialize.side_effect = lambda item, *_, **__: item.item_id
        yield


@pytest.fixture(autouse=True)
def inline_jobs():
    # saves run in the test's own thread and session; pages aren't listed
    # before downloading unless a test says so
    with patch("pinako.func.browser_jobs._spawn", lambda work: work()), patch(
        "pinako.func.gallery_dl.list_entries",
        side_effect=gallery_dl.GalleryDlError("no list"),
    ):
        yield


def _png(shade):
    out = BytesIO()
    Image.new("RGB", (8, 8), (shade, 40, 90)).save(out, format="PNG")
    return out.getvalue()


@pytest.fixture
def setup(tag_category_factory, user_factory):
    db.session.add(tag_category_factory(name="default", default=True))
    user = user_factory()
    db.session.add(user)
    db.session.flush()
    return user


def _post_file(content, site_name="", name="danbooru_123.png"):
    return gallery_dl.FetchedFile(
        content=content,
        name=name,
        tags=["artist:some_artist", "skirt"],
        tag_types={
            "some_artist": model.Tag.TYPE_ARTIST,
            "skirt": model.Tag.TYPE_GENERAL,
        },
        sources=[POST],
        site="danbooru",
        description="Artist's note",
        site_name=site_name,
    )


def _send(context_factory, user, **params):
    return api.browser_api.create_items_from_browser(
        context_factory(params=params, user=user)
    )


def test_url_key():
    assert sites.url_key("https://www.Example.com/a/b/?x=1#f") == (
        "example.com/a/b?x=1"
    )
    assert sites.url_key("http://example.com/a/") == "example.com/a"
    assert sites.url_key("a book title") is None


def test_pick_file_matches_the_clicked_image(read_asset):
    one = _post_file(b"1", site_name="12345678_p0")
    two = _post_file(b"2", site_name="12345678_p1")
    image = "https://i.pximg.net/img-master/12345678_p1_master1200.jpg"
    assert browser_send.pick_file([one, two], image) is two
    assert browser_send.pick_file([one, two], "https://x/other.jpg") is None
    assert browser_send.pick_file([one], "https://x/other.jpg") is one


def test_page_saves_gallery_dl_files_with_details(
    context_factory, setup, read_asset
):
    with patch(
        "pinako.func.gallery_dl.fetch",
        return_value=([_post_file(read_asset("png.png"))], 0),
    ):
        result = _send(context_factory, setup, page=POST, tags=["mine"])
    (item_id,) = result["items"]
    assert result["alreadySaved"] == []
    item = db.session.query(model.Item).get(item_id)
    assert item.inbox
    assert item.user == setup
    assert [s.text for s in item.sources] == [POST]
    assert item.description == "Artist's note"
    names = {t.names[0].name for t in item.tags}
    assert names == {"some_artist", "skirt", "mine"}


def test_image_on_unknown_page_is_saved_as_is_with_page_source(
    context_factory, setup, read_asset
):
    with patch(
        "pinako.func.gallery_dl.fetch",
        side_effect=gallery_dl.UnsupportedUrlError("no"),
    ), patch("pinako.func.net.download", return_value=read_asset("png.png")):
        result = _send(context_factory, setup, page=PAGE, image=IMAGE)
    item = db.session.query(model.Item).get(result["items"][0])
    assert [s.text for s in item.sources] == [PAGE, IMAGE]
    assert item.name == "winter_small"


def test_image_that_cannot_be_fetched_asks_for_the_browser(
    context_factory, setup
):
    with patch(
        "pinako.func.gallery_dl.fetch",
        side_effect=gallery_dl.GalleryDlError("login needed"),
    ), patch(
        "pinako.func.net.download",
        side_effect=net.DownloadError("HTTP 403"),
    ):
        with pytest.raises(browser_send.SiteFetchError) as info:
            _send(context_factory, setup, page=PAGE, image=IMAGE)
    assert info.value.extra_fields == {"canSendFromBrowser": True}


def test_page_that_cannot_be_fetched_cannot_come_from_browser(
    context_factory, setup
):
    with patch(
        "pinako.func.gallery_dl.fetch",
        side_effect=gallery_dl.GalleryDlError("nothing"),
    ):
        with pytest.raises(browser_send.SiteFetchError) as info:
            _send(context_factory, setup, page=PAGE)
    assert info.value.extra_fields == {"canSendFromBrowser": False}


def test_file_sent_by_browser(context_factory, setup, read_asset):
    token = file_uploads.save(read_asset("png.png"))
    with patch("pinako.func.gallery_dl.fetch") as fetch:
        result = _send(
            context_factory,
            setup,
            page=PAGE,
            image=IMAGE,
            contentToken=token,
        )
    fetch.assert_not_called()
    item = db.session.query(model.Item).get(result["items"][0])
    assert [s.text for s in item.sources] == [PAGE, IMAGE]


def test_expired_browser_file(context_factory, setup):
    with pytest.raises(errors.MissingOrExpiredRequiredFileError):
        _send(context_factory, setup, page=PAGE, contentToken="nope")


def test_already_saved_image_skips_the_fetch(
    context_factory, setup, read_asset
):
    with patch(
        "pinako.func.gallery_dl.fetch",
        side_effect=gallery_dl.UnsupportedUrlError("no"),
    ), patch("pinako.func.net.download", return_value=read_asset("png.png")):
        first = _send(context_factory, setup, page=PAGE, image=IMAGE)
    with patch("pinako.func.gallery_dl.fetch") as fetch:
        again = _send(
            context_factory,
            setup,
            page="http://www.example.com/blog/winter/",
            image=IMAGE.replace("https://", "http://"),
        )
    fetch.assert_not_called()
    assert again["items"] == []
    assert again["alreadySaved"] == first["items"]
    assert again["sameFile"] is False


def test_already_saved_post_and_save_anyway(
    context_factory, setup, read_asset
):
    with patch(
        "pinako.func.gallery_dl.fetch",
        return_value=([_post_file(read_asset("png.png"))], 0),
    ):
        first = _send(context_factory, setup, page=POST)
    with patch(
        "pinako.func.gallery_dl.fetch",
        return_value=([_post_file(read_asset("jpeg.jpg"))], 0),
    ):
        again = _send(context_factory, setup, page=POST)
        assert again["items"] == []
        assert again["alreadySaved"] == first["items"]
        forced = _send(context_factory, setup, page=POST, force=True)
    assert len(forced["items"]) == 1
    assert forced["items"] != first["items"]


def test_same_file_is_never_saved_twice(context_factory, setup, read_asset):
    with patch(
        "pinako.func.gallery_dl.fetch",
        return_value=([_post_file(read_asset("png.png"))], 0),
    ):
        first = _send(context_factory, setup, page=POST)
        forced = _send(context_factory, setup, page=POST, force=True)
    assert forced["items"] == []
    assert forced["alreadySaved"] == first["items"]
    assert forced["sameFile"] is True


def test_trashed_items_count_as_saved(context_factory, setup, read_asset):
    with patch(
        "pinako.func.gallery_dl.fetch",
        return_value=([_post_file(read_asset("png.png"))], 0),
    ):
        first = _send(context_factory, setup, page=POST)
    item = db.session.query(model.Item).get(first["items"][0])
    from datetime import datetime

    item.trashed_time = datetime(2026, 12, 1)
    db.session.flush()
    result = api.browser_api.get_saved_urls(
        context_factory(params={"urls": [POST + "/"]}, user=setup)
    )
    assert result == {"saved": {POST + "/": item.item_id}}


def test_saved_urls(context_factory, setup, read_asset):
    with patch(
        "pinako.func.gallery_dl.fetch",
        return_value=([_post_file(read_asset("png.png"))], 0),
    ):
        first = _send(context_factory, setup, page=POST)
    result = api.browser_api.get_saved_urls(
        context_factory(
            params={"urls": ["https://danbooru.donmai.us/posts/123", PAGE]},
            user=setup,
        )
    )
    assert result == {"saved": {POST: first["items"][0]}}
    with pytest.raises(browser_send.TooManyUrlsError):
        api.browser_api.get_saved_urls(
            context_factory(params={"urls": ["x"] * 201}, user=setup)
        )


def test_folder_and_autotag_choice(context_factory, setup, read_asset):
    folder = folders.create_folder("Winter")
    db.session.add(folder)
    setup.preferences = {"pref.uploadAutotag": {"autotag": True}}
    db.session.flush()
    with patch(
        "pinako.func.gallery_dl.fetch",
        return_value=([_post_file(read_asset("png.png"))], 0),
    ), patch("pinako.func.autotag.queue_item") as queue:
        result = _send(
            context_factory, setup, page=POST, folders=[folder.folder_id]
        )
    item = db.session.query(model.Item).get(result["items"][0])
    assert not item.inbox
    queue.assert_called_once()
    assert queue.call_args.kwargs["saucenao"] is False


def test_privileges(context_factory, user_factory):
    with pytest.raises(errors.AuthError):
        _send(
            context_factory,
            user_factory(rank=model.User.RANK_RESTRICTED),
            page=PAGE,
        )


def _listing(count):
    files = [
        gallery_dl.FetchedFile(
            content=_png(i * 9),
            name="danbooru_%d.png" % i,
            sources=["https://danbooru.donmai.us/posts/%d" % i],
            site="danbooru",
        )
        for i in range(1, count + 1)
    ]

    def fetch(url, first=1, count=None, indexes=None):
        return files[first - 1 : first - 1 + (count or 20)], 0

    return fetch


def test_page_with_more_images_tells_where_to_go_on(context_factory, setup):
    listing = "https://danbooru.donmai.us/posts?tags=fangda"
    with patch(
        "pinako.func.gallery_dl.fetch", side_effect=_listing(5)
    ) as fetch, patch(
        "pinako.func.gallery_dl.max_files", return_value=2
    ), patch(
        "pinako.api.browser_api.CHUNK", 2
    ):
        first = _send(context_factory, setup, page=listing)
        assert len(first["items"]) == 2
        assert first["next"] == 3
        rest = _send(context_factory, setup, page=listing, first=3)
    assert len(rest["items"]) == 3
    assert rest["next"] is None
    assert [c.kwargs["first"] for c in fetch.call_args_list] == [1, 3, 5]


def test_thumbnail_in_a_list_is_saved_from_its_post(
    context_factory, setup, read_asset
):
    listing = "https://danbooru.donmai.us/posts?tags=fangda"
    thumb = "https://cdn.donmai.us/360x360/ab/cd/abcd.jpg"

    def fetch(url, first=1, count=None):
        assert url == POST
        return [_post_file(read_asset("png.png"))], 0

    with patch("pinako.func.gallery_dl.fetch", side_effect=fetch):
        result = _send(
            context_factory, setup, page=listing, image=thumb, link=POST
        )
    item = db.session.query(model.Item).get(result["items"][0])
    assert [s.text for s in item.sources] == [POST]
    assert result["smallCopy"] is False
    with patch("pinako.func.gallery_dl.fetch") as fetch:
        again = _send(
            context_factory, setup, page=listing, image=thumb, link=POST
        )
    fetch.assert_not_called()
    assert again["alreadySaved"] == result["items"]


def test_unmatched_thumbnail_in_a_known_list_is_flagged(
    context_factory, setup
):
    listing = "https://danbooru.donmai.us/posts?tags=fangda"
    thumb = "https://cdn.donmai.us/360x360/ab/cd/abcd.jpg"
    with patch("pinako.func.gallery_dl.fetch", side_effect=_listing(3)), patch(
        "pinako.func.net.download", return_value=_png(200)
    ):
        result = _send(context_factory, setup, page=listing, image=thumb)
    assert len(result["items"]) == 1
    assert result["smallCopy"] is True


def test_one_bad_file_does_not_stop_the_rest(context_factory, setup):
    files = _listing(2)("x")[0]
    files[0].content = b"not an image"
    # a rollback here would end the test's own transaction
    with patch(
        "pinako.func.gallery_dl.fetch", return_value=(files, 0)
    ), patch.object(db.session, "rollback"):
        result = _send(context_factory, setup, page=POST)
    assert len(result["items"]) == 1
    assert result["failed"] == 1
    assert result["found"] == 2


def test_save_in_progress_and_its_owner(context_factory, setup, user_factory):
    with patch("pinako.func.browser_jobs._spawn"), patch(
        "pinako.func.browser_jobs.WAIT_SECONDS", 0
    ), patch("pinako.func.browser_jobs.POLL_SECONDS", 0):
        started = _send(context_factory, setup, page=POST)
        assert started["done"] is False
        progress = api.browser_api.get_items_from_browser(
            context_factory(user=setup), {"job_id": started["job"]}
        )
        assert progress == {
            "job": started["job"],
            "done": False,
            "found": 0,
            "checked": 0,
        }
        with pytest.raises(browser_send.JobNotFoundError):
            api.browser_api.get_items_from_browser(
                context_factory(user=user_factory()),
                {"job_id": started["job"]},
            )
    with pytest.raises(browser_send.JobNotFoundError):
        api.browser_api.get_items_from_browser(
            context_factory(user=setup), {"job_id": "gone"}
        )
    assert browser_jobs.get(started["job"], setup.user_id) is not None


def test_stopping_a_page_save_tells_where_to_go_on(context_factory, setup):
    listing = "https://danbooru.donmai.us/posts?tags=fangda"
    created = []

    def create(*args, **kwargs):
        item = real_create(*args, **kwargs)
        created.append(item)
        if len(created) == 2:
            browser_jobs.get(started_job[0], setup.user_id).stop_asked = True
        return item

    real_create = api.browser_api._create
    started_job = []
    real_start = browser_jobs.start

    def start(user_id, work):
        def wrapped(job):
            started_job.append(job.job_id)
            work(job)

        return real_start(user_id, wrapped)

    with patch("pinako.func.gallery_dl.fetch", side_effect=_listing(8)), patch(
        "pinako.api.browser_api._create", side_effect=create
    ), patch("pinako.func.browser_jobs.start", side_effect=start):
        result = _send(context_factory, setup, page=listing)
    assert len(result["items"]) == 2
    assert result["stopped"] is True
    assert result["next"] == 3
    assert (
        api.browser_api.stop_items_from_browser(
            context_factory(user=setup), {"job_id": started_job[0]}
        )
        == {}
    )


def _entries(files, first, count, videos=()):
    """What gallery-dl lists, leaving out the videos at those indexes."""
    from pinako.func import util

    listed = [
        gallery_dl.Entry(
            index=i,
            post=files[i - 1].sources[0],
            md5=util.get_md5(files[i - 1].content),
        )
        for i in range(first, min(first + count, len(files) + 1))
    ]
    return [e for e in listed if e.index not in videos], len(listed)


def test_page_skips_saved_posts_before_downloading(context_factory, setup):
    listing = "https://danbooru.donmai.us/posts?tags=fangda"
    fetch = _listing(6)
    files = fetch("x", 1, 6)[0]

    def fetch_some(url, first=1, count=None, indexes=None):
        if indexes:
            return [files[i - 1] for i in indexes], 0
        return fetch(url, first, count)

    with patch("pinako.func.gallery_dl.fetch", side_effect=fetch_some), patch(
        "pinako.func.gallery_dl.max_files", return_value=2
    ):
        first = _send(context_factory, setup, page=listing)
    assert len(first["items"]) == 2
    # post 3 shares a post page with nothing, post 4 is the same file as 1
    files[3].content = files[0].content
    files[3].sources = ["https://danbooru.donmai.us/posts/44"]
    with patch(
        "pinako.func.gallery_dl.list_entries",
        side_effect=lambda url, first, count: _entries(files, first, count),
    ), patch(
        "pinako.func.gallery_dl.fetch", side_effect=fetch_some
    ) as downloads, patch(
        "pinako.func.gallery_dl.max_files", return_value=5
    ):
        again = _send(context_factory, setup, page=listing)
    assert [c.kwargs["indexes"] for c in downloads.call_args_list] == [[3, 5]]
    assert len(again["items"]) == 2
    assert len(again["alreadySaved"]) == 3
    assert again["found"] == 5
    assert again["next"] == 6


def test_force_skips_only_the_same_file(context_factory, setup):
    listing = "https://danbooru.donmai.us/posts?tags=fangda"
    files = _listing(2)("x", 1, 2)[0]
    with patch("pinako.func.gallery_dl.fetch", return_value=(files, 0)):
        _send(context_factory, setup, page=listing)
    entries = _entries(files, 1, 2)[0]
    entries[1].md5 = "0" * 32  # the site's file changed since
    from pinako.func import browser_send as bs

    assert sorted(bs.known_entries(entries, force=False)) == [1, 2]
    assert sorted(bs.known_entries(entries, force=True)) == [1]


def test_posts_with_several_images_count_by_file_only(context_factory, setup):
    files = _listing(2)("x", 1, 2)[0]
    with patch("pinako.func.gallery_dl.fetch", return_value=(files[:1], 0)):
        _send(context_factory, setup, page=POST)
    entries = [
        gallery_dl.Entry(index=1, post=files[0].sources[0], md5=None),
        gallery_dl.Entry(index=2, post=files[0].sources[0], md5=None),
    ]
    assert browser_send.known_entries(entries, force=False) == {}


def test_a_chunk_with_nothing_usable_left_does_not_end_the_save(
    context_factory, setup
):
    listing = "https://danbooru.donmai.us/posts?tags=fangda"
    files = _listing(4)("x", 1, 4)[0]

    def fetch_some(url, first=1, count=None, indexes=None):
        if indexes == [1, 2]:  # say, two videos
            raise gallery_dl.GalleryDlError("Nothing to import")
        return [files[i - 1] for i in indexes], 0

    with patch(
        "pinako.func.gallery_dl.list_entries",
        side_effect=lambda url, first, count: _entries(files, first, count),
    ), patch("pinako.func.gallery_dl.fetch", side_effect=fetch_some), patch(
        "pinako.func.gallery_dl.max_files", return_value=4
    ), patch(
        "pinako.api.browser_api.CHUNK", 2
    ):
        result = _send(context_factory, setup, page=listing)
    assert len(result["items"]) == 2
    assert result["failed"] == 2


def test_videos_in_a_list_do_not_end_the_save(context_factory, setup):
    listing = "https://danbooru.donmai.us/posts?tags=animated"
    files = _listing(9)("x", 1, 9)[0]
    videos = {2, 5}  # one in a middle chunk, one in the last

    def fetch_some(url, first=1, count=None, indexes=None):
        assert not set(indexes) & videos
        return [files[i - 1] for i in indexes], 0

    with patch(
        "pinako.func.gallery_dl.list_entries",
        side_effect=lambda url, first, count: _entries(
            files, first, count, videos
        ),
    ), patch("pinako.func.gallery_dl.fetch", side_effect=fetch_some), patch(
        "pinako.func.gallery_dl.max_files", return_value=6
    ), patch(
        "pinako.api.browser_api.CHUNK", 2
    ):
        result = _send(context_factory, setup, page=listing)
    assert len(result["items"]) == 4  # 1, 3, 4, 6
    assert result["next"] == 7


ARTWORK = "https://www.pixiv.net/en/artworks/123"
PIXIV_DATE = "img/2024/01/02/03/04/05/"


def _pixiv_small(page):
    return "https://i.pximg.net/img-master/%s123_p%d_master1200.jpg" % (
        PIXIV_DATE,
        page,
    )


def _pixiv_files(count):
    return [
        gallery_dl.FetchedFile(
            content=_png(i * 9),
            name="123_p%d.png" % i,
            sources=[
                "https://www.pixiv.net/artworks/123",
                "https://i.pximg.net/img-original/%s123_p%d.png"
                % (PIXIV_DATE, i),
            ],
            site="pixiv",
            site_name="123_p%d" % i,
        )
        for i in range(count)
    ]


def _pixiv_fetch(images):
    def fetch(url, first=1, count=None, indexes=None):
        files = _pixiv_files(images)
        if indexes:
            return [files[i - 1] for i in indexes], 0
        return files[first - 1 :], 0

    return fetch


def _sources(item_id):
    item = db.session.query(model.Item).get(item_id)
    return [s.text for s in item.sources]


def test_pixiv_image_is_saved_as_its_original(context_factory, setup):
    with patch(
        "pinako.func.gallery_dl.fetch", side_effect=_pixiv_fetch(3)
    ) as fetch:
        first = _send(
            context_factory, setup, page=ARTWORK, image=_pixiv_small(1)
        )
        other = _send(
            context_factory, setup, page=ARTWORK, image=_pixiv_small(2)
        )
    assert fetch.call_args_list[0].kwargs == {"indexes": [2]}
    assert _sources(first["items"][0]) == _pixiv_files(3)[1].sources
    assert first["smallCopy"] is False
    # another image of the same artwork isn't the one saved before
    assert _sources(other["items"][0]) == _pixiv_files(3)[2].sources
    with patch("pinako.func.gallery_dl.fetch") as fetch:
        again = _send(
            context_factory, setup, page=ARTWORK, image=_pixiv_small(1)
        )
    fetch.assert_not_called()
    assert again["alreadySaved"] == first["items"]


def test_pixiv_artwork_saves_all_its_images(context_factory, setup):
    with patch("pinako.func.gallery_dl.fetch", side_effect=_pixiv_fetch(3)):
        result = _send(context_factory, setup, page=ARTWORK)
        again = _send(context_factory, setup, page=ARTWORK)
    assert len(result["items"]) == 3
    assert again["items"] == []
    assert again["alreadySaved"] == result["items"]


def test_pixiv_original_after_its_small_copy(context_factory, setup):
    def only_small(url, **_kwargs):
        if "img-original" in url:
            raise net.DownloadError("HTTP 404")
        return _png(200)

    with patch(
        "pinako.func.gallery_dl.fetch",
        side_effect=gallery_dl.GalleryDlError("login needed"),
    ), patch("pinako.func.net.download", side_effect=only_small):
        small = _send(
            context_factory, setup, page=ARTWORK, image=_pixiv_small(0)
        )
    assert _sources(small["items"][0]) == [ARTWORK, _pixiv_small(0)]
    assert small["smallCopy"] is True
    with patch("pinako.func.gallery_dl.fetch", side_effect=_pixiv_fetch(3)):
        original = _send(
            context_factory, setup, page=ARTWORK, image=_pixiv_small(0)
        )
    assert _sources(original["items"][0]) == _pixiv_files(3)[0].sources


def test_small_pixiv_copy_sent_by_the_browser_is_flagged(
    context_factory, setup, read_asset
):
    result = _send(
        context_factory,
        setup,
        page=ARTWORK,
        image=_pixiv_small(0),
        contentToken=file_uploads.save(read_asset("png.png")),
    )
    assert result["smallCopy"] is True


def test_avatar_on_an_artwork_page_is_saved_itself(context_factory, setup):
    avatar = "https://i.pximg.net/user-profile/%s9_ab_170.jpg" % PIXIV_DATE
    with patch("pinako.func.gallery_dl.fetch") as fetch, patch(
        "pinako.func.net.download", return_value=_png(200)
    ):
        result = _send(context_factory, setup, page=ARTWORK, image=avatar)
    fetch.assert_not_called()
    assert _sources(result["items"][0]) == [ARTWORK, avatar]


def test_lists_opened_during_a_save_are_not_kept(context_factory, setup):
    cache.put("list", "without the new item")
    with patch("pinako.func.gallery_dl.fetch", side_effect=_pixiv_fetch(1)):
        _send(context_factory, setup, page=ARTWORK)
    assert not cache.has("list")
