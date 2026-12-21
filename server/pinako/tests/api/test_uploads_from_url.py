from unittest.mock import patch

import pytest

from pinako import api, db, errors, model
from pinako.func import gallery_dl, items

DANBOORU_TAGS = {
    "some_artist": model.Tag.TYPE_ARTIST,
    "some_series": model.Tag.TYPE_SERIES,
    "skirt": model.Tag.TYPE_GENERAL,
    "highres": model.Tag.TYPE_META,
}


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
                "items:autotag": model.User.RANK_REGULAR,
                "tags:create": model.User.RANK_REGULAR,
                "gallery_dl:manage": model.User.RANK_ADMINISTRATOR,
            },
            "autotag": {},
            "saucenao": {"enabled": True, "api_key": "key"},
            "gallery_dl": {"dir": str(tmpdir.mkdir("gdl"))},
        }
    )


@pytest.fixture(autouse=True)
def builtin_map():
    with patch(
        "pinako.func.autotag._builtin_category_map",
        return_value={"skirt": "Clothing"},
    ):
        yield


def _fetched(read_asset):
    return gallery_dl.FetchedFile(
        content=read_asset("png.png"),
        name="danbooru_123.png",
        tags=["artist:some_artist", "series:some_series", "skirt"]
        + ["meta:highres"],
        tag_types=dict(DANBOORU_TAGS),
        sources=[
            "https://danbooru.donmai.us/posts/123",
            "https://www.pixiv.net/artworks/1",
        ],
        site="danbooru",
        description="Artist's note",
    )


def _import(context_factory, user, read_asset):
    with patch(
        "pinako.func.gallery_dl.fetch",
        return_value=([_fetched(read_asset)], 1),
    ):
        return api.upload_api.create_temporary_files_from_url(
            context_factory(
                params={"url": "https://danbooru.donmai.us/posts/123"},
                user=user,
            )
        )


def test_import_returns_tokens_tags_and_previews(
    context_factory, user_factory, read_asset
):
    result = _import(context_factory, user_factory(), read_asset)
    assert result["skipped"] == 1
    (file,) = result["files"]
    assert file["token"]
    assert file["site"] == "danbooru"
    assert file["tags"][0] == "artist:some_artist"
    assert file["sources"][0] == "https://danbooru.donmai.us/posts/123"
    assert file["thumbnail"].startswith("data:image/jpeg")
    assert file["width"] and file["height"]
    assert file["description"] == "Artist's note"


def test_item_from_import_gets_typed_tags_and_source(
    context_factory, user_factory, read_asset, tag_category_factory
):
    db.session.add(tag_category_factory(name="default", default=True))
    db.session.flush()
    user = user_factory()
    file = _import(context_factory, user, read_asset)["files"][0]
    with patch("pinako.func.items.serialize_item") as serialize, patch(
        "pinako.func.snapshots._item_to_webhooks"
    ), patch("pinako.func.autotag.queue_item") as queue:
        serialize.side_effect = lambda item, *_, **__: item.item_id
        item_id = api.item_api.create_item(
            context_factory(
                params={
                    "contentToken": file["token"],
                    # the uploader dropped highres and added their own tag
                    "tags": [
                        "artist:some_artist",
                        "series:some_series",
                        "skirt",
                        "mine",
                    ],
                    "autotag": True,
                },
                user=user,
            )
        )
    item = items.get_item_by_id(item_id)
    by_name = {t.first_name: t for t in item.tags}
    assert set(by_name) == {"some_artist", "some_series", "skirt", "mine"}
    assert by_name["some_artist"].type == model.Tag.TYPE_ARTIST
    assert by_name["some_series"].type == model.Tag.TYPE_SERIES
    assert by_name["skirt"].category.name == "Clothing"
    assert (
        db.session.query(model.TagName)
        .filter(model.TagName.name == "highres")
        .count()
        == 0
    )
    flags = items.get_item_tag_flags(item)
    assert flags[by_name["skirt"].tag_id][0] == "gallery-dl"
    assert flags[by_name["skirt"].tag_id][1] is True
    assert flags.get(by_name["mine"].tag_id, ("manual",))[0] == "manual"
    assert [source.text for source in item.sources] == [
        "https://danbooru.donmai.us/posts/123",
        "https://www.pixiv.net/artworks/1",
    ]
    assert item.description == "Artist's note"
    # imports skip SauceNAO
    assert queue.call_args.kwargs["saucenao"] is False


def test_import_needs_privilege(
    config_injector, context_factory, user_factory
):
    with pytest.raises(errors.AuthError):
        api.upload_api.create_temporary_files_from_url(
            context_factory(
                params={"url": "https://x"},
                user=user_factory(rank=model.User.RANK_RESTRICTED),
            )
        )


def test_gallery_dl_status_is_for_admins(context_factory, user_factory):
    with pytest.raises(errors.AuthError):
        api.upload_api.get_gallery_dl_status(
            context_factory(user=user_factory(rank=model.User.RANK_REGULAR))
        )
    with patch("pinako.func.gallery_dl.get_version", return_value="1.0"):
        status = api.upload_api.get_gallery_dl_status(
            context_factory(
                user=user_factory(rank=model.User.RANK_ADMINISTRATOR)
            )
        )
    assert status["version"] == "1.0"
