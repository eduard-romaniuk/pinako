import os
from datetime import datetime
from unittest.mock import patch

import pytest

from pinako import db, model
from pinako.func import files, folders, images, items, tags, users, util


@pytest.mark.parametrize(
    "input_mime_type,expected_url",
    [
        ("image/jpeg", "data/items/1_244c8840887984c4.jpg"),
        ("image/gif", "data/items/1_244c8840887984c4.gif"),
        ("totally/unknown", "data/items/1_244c8840887984c4.dat"),
    ],
)
def test_get_item_url(input_mime_type, expected_url, config_injector):
    config_injector({"secret": "test"})
    item = model.Item()
    item.item_id = 1
    item.mime_type = input_mime_type
    assert items.get_item_content_url(item) == expected_url


@pytest.mark.parametrize("input_mime_type", ["image/jpeg", "image/gif"])
def test_get_item_thumbnail_url(input_mime_type, config_injector):
    config_injector({"secret": "test"})
    item = model.Item()
    item.item_id = 1
    item.mime_type = input_mime_type
    assert (
        items.get_item_thumbnail_url(item)
        == "data/generated-thumbnails/1_244c8840887984c4.webp"
        "?v=-0"
    )
    item.checksum = "0123456789abcdef"
    item.thumbnail_version = 2
    assert items.get_item_thumbnail_url(item).endswith("?v=01234567-2")


@pytest.mark.parametrize(
    "input_mime_type,expected_path",
    [
        ("image/jpeg", "items/1_244c8840887984c4.jpg"),
        ("image/gif", "items/1_244c8840887984c4.gif"),
        ("totally/unknown", "items/1_244c8840887984c4.dat"),
    ],
)
def test_get_item_content_path(
    input_mime_type, expected_path, config_injector
):
    config_injector({"secret": "test"})
    item = model.Item()
    item.item_id = 1
    item.mime_type = input_mime_type
    assert items.get_item_content_path(item) == expected_path


@pytest.mark.parametrize("input_mime_type", ["image/jpeg", "image/gif"])
def test_get_item_thumbnail_path(input_mime_type, config_injector):
    config_injector({"secret": "test"})
    item = model.Item()
    item.item_id = 1
    item.mime_type = input_mime_type
    assert (
        items.get_item_thumbnail_path(item)
        == "generated-thumbnails/1_244c8840887984c4.webp"
    )


def test_get_item_large_thumbnail_path(config_injector):
    config_injector({"secret": "test"})
    item = model.Item()
    item.item_id = 1
    assert (
        items.get_item_large_thumbnail_path(item)
        == "generated-thumbnails/large/1_244c8840887984c4.webp"
    )


def test_generate_item_thumbnail_makes_both_sizes(
    tmpdir, config_injector, read_asset, item_factory
):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "thumbnails": {"item_size": 20, "item_large_size": 40},
            "secret": "test",
            "allow_broken_uploads": False,
        }
    )
    item = item_factory(id=1)
    db.session.add(item)
    db.session.flush()
    items.update_item_content(item, read_asset("png.png"))
    db.session.flush()
    small = images.Image(files.get(items.get_item_thumbnail_path(item)))
    large = images.Image(files.get(items.get_item_large_thumbnail_path(item)))
    assert min(small.width, small.height) == 20
    assert min(large.width, large.height) == 40


@pytest.mark.parametrize("input_mime_type", ["image/jpeg", "image/gif"])
def test_get_item_thumbnail_backup_path(input_mime_type, config_injector):
    config_injector({"secret": "test"})
    item = model.Item()
    item.item_id = 1
    item.mime_type = input_mime_type
    assert (
        items.get_item_thumbnail_backup_path(item)
        == "items/custom-thumbnails/1_244c8840887984c4.dat"
    )


def test_serialize_note():
    note = model.ItemNote()
    note.polygon = [[0, 1], [1, 1], [1, 0], [0, 0]]
    note.text = "..."
    assert items.serialize_note(note) == {
        "polygon": [[0, 1], [1, 1], [1, 0], [0, 0]],
        "text": "...",
    }


def test_serialize_item_when_empty():
    assert items.serialize_item(None, None) is None


def test_serialize_item(
    user_factory,
    tag_factory,
    tag_category_factory,
    config_injector,
):
    config_injector(
        {
            "secret": "test",
            "privileges": {"boards:list": model.User.RANK_REGULAR},
        }
    )
    with patch("pinako.func.users.serialize_micro_user"), patch(
        "pinako.func.items.files.has"
    ):
        files.has.return_value = True
        users.serialize_micro_user.side_effect = (
            lambda user, auth_user: user.name
        )

        auth_user = user_factory(name="auth user")
        item = model.Item()
        item.item_id = 1
        item.creation_time = datetime(1997, 1, 1)
        item.last_edit_time = datetime(1998, 1, 1)
        item.tags = [
            tag_factory(
                names=["tag1", "tag2"],
                category=tag_category_factory("test-cat1"),
            ),
            tag_factory(
                names=["tag3"], category=tag_category_factory("test-cat2")
            ),
        ]
        item.sources = [model.ItemSource(position=0, text="4gag")]
        item.description = "line one\nline two"
        item.type = model.Item.TYPE_IMAGE
        item.checksum = "deadbeef"
        item.checksum_md5 = "deadbeef"
        item.mime_type = "image/jpeg"
        item.file_size = 100
        item.user = user_factory(name="item author")
        item.canvas_width = 200
        item.canvas_height = 300
        db.session.add(item)

        db.session.flush()
        result = items.serialize_item(item, auth_user)
        result["tags"].sort(key=lambda tag: tag["names"][0])

        assert result == {
            "id": 1,
            "version": 1,
            "creationTime": datetime(1997, 1, 1),
            "lastEditTime": datetime(1998, 1, 1),
            "name": None,
            "sources": ["4gag"],
            "description": "line one\nline two",
            "type": "image",
            "checksum": "deadbeef",
            "checksumMD5": "deadbeef",
            "fileSize": 100,
            "canvasWidth": 200,
            "canvasHeight": 300,
            "contentUrl": "data/items/1_244c8840887984c4.jpg",
            "previewUrl": "data/items/1_244c8840887984c4.jpg",
            "downloadName": "pinako_1.jpg",
            "thumbnailUrl": "data/generated-thumbnails/1_244c8840887984c4.webp?v=deadbeef-0",
            "largeThumbnailUrl": "data/generated-thumbnails/large/1_244c8840887984c4.webp?v=deadbeef-0",
            "tags": [
                {
                    "names": ["tag1", "tag2"],
                    "type": "general",
                    "category": "test-cat1",
                    "usages": 1,
                    "source": "manual",
                    "confirmed": True,
                    "confidence": None,
                },
                {
                    "names": ["tag3"],
                    "type": "general",
                    "category": "test-cat2",
                    "usages": 1,
                    "source": "manual",
                    "confirmed": True,
                    "confidence": None,
                },
            ],
            "notes": [],
            "autotag": [],
            "user": "item author",
            "tagCount": 2,
            "noteCount": 0,
            "folders": [],
            "folderCount": 0,
            "boards": [],
            "inbox": False,
            "trashedTime": None,
            "hasCustomThumbnail": True,
            "thumbnailCrop": None,
            "colors": [],
            "dominantColor": None,
            "mimeType": "image/jpeg",
        }


def test_serialize_item_boards(item_factory, user_factory, config_injector):
    config_injector({"privileges": {"boards:list": model.User.RANK_REGULAR}})
    item = item_factory(id=1)
    other = item_factory(id=2)
    db.session.add_all([item, other])
    db.session.flush()
    now = datetime(2026, 1, 1)
    for name, ids in (("zebra", [1]), ("Apples", [1, 2]), ("none", [2])):
        board = model.Board(
            name=name, doc={}, creation_time=now, last_edit_time=now
        )
        board.board_items = [model.BoardItem(item_id=i) for i in ids]
        db.session.add(board)
    db.session.flush()
    serializer = items.ItemSerializer(
        item, user_factory(rank=model.User.RANK_REGULAR)
    )
    assert [b["name"] for b in serializer.serialize_boards()] == [
        "Apples",
        "zebra",
    ]
    restricted = items.ItemSerializer(
        item, user_factory(rank=model.User.RANK_RESTRICTED)
    )
    assert restricted.serialize_boards() == []


def test_serialize_micro_item(item_factory, user_factory):
    with patch("pinako.func.items.get_item_thumbnail_url"):
        items.get_item_thumbnail_url.return_value = (
            "https://example.com/thumb.png"
        )
        auth_user = user_factory()
        item = item_factory()
        db.session.add(item)
        db.session.flush()
        assert items.serialize_micro_item(item, auth_user) == {
            "id": item.item_id,
            "thumbnailUrl": "https://example.com/thumb.png",
        }


def test_serialize_dominant_color(item_factory, user_factory):
    item = item_factory()
    item.colors = [
        model.ItemColor(
            rank=1, color="#1e64c8", lab_l=1, lab_a=2, lab_b=3, ratio=0.3
        ),
        model.ItemColor(
            rank=0, color="#d32f2f", lab_l=1, lab_a=2, lab_b=3, ratio=0.6
        ),
    ]
    db.session.add(item)
    db.session.flush()
    db.session.expire(item)
    result = items.serialize_item(item, user_factory(), ["dominantColor"])
    assert result == {"dominantColor": "#d32f2f"}


def test_get_item_count(item_factory):
    previous_count = items.get_item_count()
    db.session.add_all([item_factory(), item_factory()])
    db.session.flush()
    new_count = items.get_item_count()
    assert previous_count == 0
    assert new_count == 2


def test_try_get_item_by_id(item_factory):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    assert items.try_get_item_by_id(item.item_id) == item
    assert items.try_get_item_by_id(item.item_id + 1) is None


def test_get_item_by_id(item_factory):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    assert items.get_item_by_id(item.item_id) == item
    with pytest.raises(items.ItemNotFoundError):
        items.get_item_by_id(item.item_id + 1)


def test_create_item(user_factory, fake_datetime):
    with patch("pinako.func.items.update_item_content"), patch(
        "pinako.func.items.update_item_tags"
    ), fake_datetime("1997-01-01"):
        auth_user = user_factory()
        item, _new_tags = items.create_item("content", ["tag"], auth_user)
        assert item.creation_time == datetime(1997, 1, 1)
        assert item.last_edit_time is None
        items.update_item_tags.assert_called_once_with(item, ["tag"])
        items.update_item_content.assert_called_once_with(item, "content")


def _sources(item):
    return [source.text for source in item.sources]


def test_update_item_sources(item_factory):
    item = item_factory()
    db.session.add(item)
    items.update_item_sources(
        item, ["https://a/1", " Artbook,\n page 12 ", "", "https://a/1"]
    )
    db.session.flush()
    assert _sources(item) == ["https://a/1", "Artbook, page 12"]
    items.update_item_sources(item, ["https://b/2", "https://a/1"])
    db.session.flush()
    db.session.expire(item)
    assert _sources(item) == ["https://b/2", "https://a/1"]
    items.update_item_sources(item, [])
    db.session.flush()
    assert db.session.query(model.ItemSource).count() == 0


def test_update_item_sources_limits():
    item = model.Item()
    with pytest.raises(items.InvalidItemSourceError):
        items.update_item_sources(item, ["x" * 2049])
    with pytest.raises(items.InvalidItemSourceError):
        items.update_item_sources(item, [str(i) for i in range(101)])
    items.update_item_sources(item, [str(i) for i in range(100)])


def test_add_item_sources():
    item = model.Item()
    assert items.add_item_sources(item, ["a", "b", "a"])
    assert not items.add_item_sources(item, ["b", "", "x" * 2049])
    assert items.add_item_sources(item, ["c", "a"])
    assert _sources(item) == ["a", "b", "c"]
    items.add_item_sources(item, [str(i) for i in range(200)])
    assert len(item.sources) == 100
    assert not items.add_item_sources(item, ["one more"])


@pytest.mark.parametrize(
    "is_existing,input_file,expected_mime_type,expected_type,output_file_name",
    [
        (
            True,
            "png.png",
            "image/png",
            model.Item.TYPE_IMAGE,
            "1_244c8840887984c4.png",
        ),
        (
            False,
            "png.png",
            "image/png",
            model.Item.TYPE_IMAGE,
            "1_244c8840887984c4.png",
        ),
        (
            False,
            "jpeg.jpg",
            "image/jpeg",
            model.Item.TYPE_IMAGE,
            "1_244c8840887984c4.jpg",
        ),
        (
            False,
            "gif.gif",
            "image/gif",
            model.Item.TYPE_IMAGE,
            "1_244c8840887984c4.gif",
        ),
        (
            False,
            "bmp.bmp",
            "image/bmp",
            model.Item.TYPE_IMAGE,
            "1_244c8840887984c4.bmp",
        ),
        (
            False,
            "avif.avif",
            "image/avif",
            model.Item.TYPE_IMAGE,
            "1_244c8840887984c4.avif",
        ),
        (
            False,
            "heic.heic",
            "image/heic",
            model.Item.TYPE_IMAGE,
            "1_244c8840887984c4.heic",
        ),
        (
            False,
            "heic-heix.heic",
            "image/heic",
            model.Item.TYPE_IMAGE,
            "1_244c8840887984c4.heic",
        ),
        (
            False,
            "heif.heif",
            "image/heif",
            model.Item.TYPE_IMAGE,
            "1_244c8840887984c4.heif",
        ),
        (
            False,
            "gif-animated.gif",
            "image/gif",
            model.Item.TYPE_ANIMATION,
            "1_244c8840887984c4.gif",
        ),
    ],
)
def test_update_item_content_for_new_item(
    tmpdir,
    config_injector,
    item_factory,
    read_asset,
    is_existing,
    input_file,
    expected_mime_type,
    expected_type,
    output_file_name,
):
    with patch("pinako.func.util.get_sha1"), patch("pinako.func.util.get_md5"):
        util.get_sha1.return_value = "crc"
        util.get_md5.return_value = "md5"
        config_injector(
            {
                "data_dir": str(tmpdir.mkdir("data")),
                "thumbnails": {
                    "item_size": 300,
                    "item_large_size": 600,
                },
                "secret": "test",
                "allow_broken_uploads": False,
            }
        )
        output_file_path = "{}/data/items/{}".format(tmpdir, output_file_name)
        item = item_factory(id=1)
        db.session.add(item)
        if is_existing:
            db.session.flush()
        assert item.item_id
        assert not os.path.exists(output_file_path)
        content = read_asset(input_file)
        items.update_item_content(item, content)
        assert not os.path.exists(output_file_path)
        db.session.flush()
        assert item.mime_type == expected_mime_type
        assert item.type == expected_type
        assert item.checksum == "crc"
        assert item.checksum_md5 == "md5"
        assert os.path.exists(output_file_path)
        if item.type in (model.Item.TYPE_IMAGE, model.Item.TYPE_ANIMATION):
            assert db.session.query(model.ItemSignature).count() == 1
            assert db.session.query(model.ItemColor).count() >= 1
        else:
            assert db.session.query(model.ItemSignature).count() == 0


def test_update_item_content_to_existing_content(
    tmpdir, config_injector, item_factory, read_asset
):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "thumbnails": {
                "item_size": 300,
                "item_large_size": 600,
            },
            "secret": "test",
            "allow_broken_uploads": False,
        }
    )
    item = item_factory()
    another_item = item_factory()
    db.session.add_all([item, another_item])
    items.update_item_content(item, read_asset("png.png"))
    db.session.flush()
    with pytest.raises(items.ItemAlreadyUploadedError):
        items.update_item_content(another_item, read_asset("png.png"))


@pytest.mark.parametrize("allow_broken_uploads", [True, False])
def test_update_item_content_with_broken_content(
    tmpdir, config_injector, item_factory, read_asset, allow_broken_uploads
):
    # the rationale behind this behavior is to salvage user upload even if the
    # server software thinks it's broken. chances are the server is wrong,
    # especially about flash movies.
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "thumbnails": {
                "item_size": 300,
                "item_large_size": 600,
            },
            "secret": "test",
            "allow_broken_uploads": allow_broken_uploads,
        }
    )
    item = item_factory()
    another_item = item_factory()
    db.session.add_all([item, another_item])
    if allow_broken_uploads:
        items.update_item_content(item, read_asset("png-broken.png"))
        db.session.flush()
        assert item.canvas_width is None
        assert item.canvas_height is None
    else:
        with pytest.raises(items.InvalidItemContentError):
            items.update_item_content(item, read_asset("png-broken.png"))
        db.session.flush()


@pytest.mark.parametrize("input_content", [None, b"not a media file"])
def test_update_item_content_with_invalid_content(
    config_injector, input_content
):
    config_injector(
        {
            "allow_broken_uploads": True,
        }
    )
    item = model.Item()
    with pytest.raises(items.InvalidItemContentError):
        items.update_item_content(item, input_content)


@pytest.mark.parametrize(
    "input_path", ["mp4.mp4", "mov.mov", "webm.webm", "flash.swf"]
)
def test_update_item_content_rejects_video_and_flash(read_asset, input_path):
    item = model.Item()
    with pytest.raises(items.InvalidItemContentError):
        items.update_item_content(item, read_asset(input_path))


@pytest.mark.parametrize("is_existing", (True, False))
def test_update_item_thumbnail_to_new_one(
    tmpdir, config_injector, read_asset, item_factory, is_existing
):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "thumbnails": {
                "item_size": 300,
                "item_large_size": 600,
            },
            "secret": "test",
            "allow_broken_uploads": False,
        }
    )
    item = item_factory(id=1)
    db.session.add(item)
    if is_existing:
        db.session.flush()
    assert item.item_id
    generated_path = (
        "{}/data/generated-thumbnails/".format(tmpdir)
        + "1_244c8840887984c4.webp"
    )
    source_path = (
        "{}/data/items/custom-thumbnails/".format(tmpdir)
        + "1_244c8840887984c4.dat"
    )
    assert not os.path.exists(generated_path)
    assert not os.path.exists(source_path)
    items.update_item_content(item, read_asset("png.png"))
    items.update_item_thumbnail(item, read_asset("jpeg.jpg"))
    assert not os.path.exists(generated_path)
    assert not os.path.exists(source_path)
    db.session.flush()
    assert os.path.exists(generated_path)
    assert os.path.exists(source_path)
    with open(source_path, "rb") as handle:
        assert handle.read() == read_asset("jpeg.jpg")


@pytest.mark.parametrize("is_existing", (True, False))
def test_update_item_thumbnail_to_default(
    tmpdir, config_injector, read_asset, item_factory, is_existing
):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "thumbnails": {
                "item_size": 300,
                "item_large_size": 600,
            },
            "secret": "test",
            "allow_broken_uploads": False,
        }
    )
    item = item_factory(id=1)
    db.session.add(item)
    if is_existing:
        db.session.flush()
    assert item.item_id
    generated_path = (
        "{}/data/generated-thumbnails/".format(tmpdir)
        + "1_244c8840887984c4.webp"
    )
    source_path = (
        "{}/data/items/custom-thumbnails/".format(tmpdir)
        + "1_244c8840887984c4.dat"
    )
    assert not os.path.exists(generated_path)
    assert not os.path.exists(source_path)
    items.update_item_content(item, read_asset("png.png"))
    items.update_item_thumbnail(item, read_asset("jpeg.jpg"))
    items.update_item_thumbnail(item, None)
    assert not os.path.exists(generated_path)
    assert not os.path.exists(source_path)
    db.session.flush()
    assert os.path.exists(generated_path)
    assert not os.path.exists(source_path)


@pytest.mark.parametrize("is_existing", (True, False))
def test_update_item_thumbnail_with_broken_thumbnail(
    tmpdir, config_injector, read_asset, item_factory, is_existing
):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "thumbnails": {
                "item_size": 300,
                "item_large_size": 600,
            },
            "secret": "test",
            "allow_broken_uploads": False,
        }
    )
    item = item_factory(id=1)
    db.session.add(item)
    if is_existing:
        db.session.flush()
    assert item.item_id
    generated_path = (
        "{}/data/generated-thumbnails/".format(tmpdir)
        + "1_244c8840887984c4.webp"
    )
    source_path = (
        "{}/data/items/custom-thumbnails/".format(tmpdir)
        + "1_244c8840887984c4.dat"
    )
    assert not os.path.exists(generated_path)
    assert not os.path.exists(source_path)
    items.update_item_content(item, read_asset("png.png"))
    items.update_item_thumbnail(item, read_asset("png-broken.png"))
    assert not os.path.exists(generated_path)
    assert not os.path.exists(source_path)
    db.session.flush()
    assert os.path.exists(generated_path)
    assert os.path.exists(source_path)
    with open(source_path, "rb") as handle:
        assert handle.read() == read_asset("png-broken.png")
    with open(generated_path, "rb") as handle:
        image = images.Image(handle.read())
        assert image.width == 1
        assert image.height == 1


def test_update_item_content_leaving_custom_thumbnail(
    tmpdir, config_injector, read_asset, item_factory
):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "thumbnails": {
                "item_size": 300,
                "item_large_size": 600,
            },
            "secret": "test",
            "allow_broken_uploads": False,
        }
    )
    item = item_factory(id=1)
    db.session.add(item)
    items.update_item_content(item, read_asset("png.png"))
    items.update_item_thumbnail(item, read_asset("jpeg.jpg"))
    items.update_item_content(item, read_asset("png.png"))
    db.session.flush()
    generated_path = (
        "{}/data/generated-thumbnails/".format(tmpdir)
        + "1_244c8840887984c4.webp"
    )
    source_path = (
        "{}/data/items/custom-thumbnails/".format(tmpdir)
        + "1_244c8840887984c4.dat"
    )
    assert os.path.exists(source_path)
    assert os.path.exists(generated_path)


@pytest.mark.parametrize("filename", ("avif.avif", "heic.heic", "heif.heif"))
def test_update_item_content_convert_heif_to_png_when_processing(
    tmpdir, config_injector, read_asset, item_factory, filename
):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "thumbnails": {
                "item_size": 300,
                "item_large_size": 600,
            },
            "secret": "test",
            "allow_broken_uploads": False,
        }
    )
    item = item_factory(id=1)
    db.session.add(item)
    items.update_item_content(item, read_asset(filename))
    items.update_item_thumbnail(item, read_asset(filename))
    db.session.flush()
    generated_path = (
        "{}/data/generated-thumbnails/".format(tmpdir)
        + "1_244c8840887984c4.webp"
    )
    source_path = (
        "{}/data/items/custom-thumbnails/".format(tmpdir)
        + "1_244c8840887984c4.dat"
    )
    assert os.path.exists(source_path)
    assert os.path.exists(generated_path)


def test_update_item_tags(tag_factory):
    item = model.Item()
    with patch("pinako.func.tags.get_or_create_tags_by_names"):
        tags.get_or_create_tags_by_names.side_effect = (
            lambda tag_names, _prefixes: (
                [tag_factory(names=[name]) for name in tag_names],
                [],
            )
        )
        items.update_item_tags(item, ["tag1", "tag2"])
    assert len(item.tags) == 2
    assert item.tags[0].names[0].name == "tag1"
    assert item.tags[1].names[0].name == "tag2"


def test_update_item_notes():
    item = model.Item()
    items.update_item_notes(
        item,
        [
            {"polygon": [[0, 0], [0, 1], [1, 0], [0, 0]], "text": "text1"},
            {"polygon": [[0, 0], [0, 1], [1, 0], [0, 0]], "text": "text2"},
        ],
    )
    assert len(item.notes) == 2
    assert item.notes[0].polygon == [[0, 0], [0, 1], [1, 0], [0, 0]]
    assert item.notes[0].text == "text1"
    assert item.notes[1].polygon == [[0, 0], [0, 1], [1, 0], [0, 0]]
    assert item.notes[1].text == "text2"


@pytest.mark.parametrize(
    "input",
    [
        [{"text": "..."}],
        [{"polygon": None, "text": "..."}],
        [{"polygon": "trash", "text": "..."}],
        [{"polygon": ["trash", "trash", "trash"], "text": "..."}],
        [{"polygon": {2: "trash", 3: "trash", 4: "trash"}, "text": "..."}],
        [{"polygon": [[0, 0]], "text": "..."}],
        [{"polygon": [[0, 0], [0, 0], None], "text": "..."}],
        [{"polygon": [[0, 0], [0, 0], "surprise"], "text": "..."}],
        [
            {
                "polygon": [[0, 0], [0, 0], {2: "trash", 3: "trash"}],
                "text": "...",
            }
        ],
        [{"polygon": [[0, 0], [0, 0], 5], "text": "..."}],
        [{"polygon": [[0, 0], [0, 0], [0, 2]], "text": "..."}],
        [{"polygon": [[0, 0], [0, 0], [0, "..."]], "text": "..."}],
        [{"polygon": [[0, 0], [0, 0], [0, 0, 0]], "text": "..."}],
        [{"polygon": [[0, 0], [0, 0], [0]], "text": "..."}],
        [{"polygon": [[0, 0], [0, 0], [0, 1]], "text": ""}],
        [{"polygon": [[0, 0], [0, 0], [0, 1]], "text": None}],
        [{"polygon": [[0, 0], [0, 0], [0, 1]]}],
        [{"polygon": [[0, 0], [0, 0], [0, 1]], "text": "   "}],
        [{"polygon": [[0, 0], [0, 0], [0, 1]], "text": 5}],
        [{"polygon": [[0, 0], [0, 0], [0, 1]], "text": "x" * 1001}],
    ],
)
def test_update_item_notes_with_invalid_content(input):
    item = model.Item()
    with pytest.raises(items.InvalidItemNoteError):
        items.update_item_notes(item, input)


def test_delete(item_factory, config_injector):
    config_injector({"delete_source_files": False})
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    assert items.get_item_count() == 1
    items.delete(item)
    db.session.flush()
    assert items.get_item_count() == 0


def test_merge_items_deletes_source_item(item_factory, config_injector):
    config_injector({"delete_source_files": False})
    source_item = item_factory()
    target_item = item_factory()
    db.session.add_all([source_item, target_item])
    db.session.flush()
    items.merge_items(source_item, target_item, False)
    db.session.flush()
    assert items.try_get_item_by_id(source_item.item_id) is None
    item = items.get_item_by_id(target_item.item_id)
    assert item is not None


def test_merge_items_with_itself(item_factory, config_injector):
    config_injector({"delete_source_files": False})
    source_item = item_factory()
    db.session.add(source_item)
    db.session.flush()
    with pytest.raises(items.InvalidItemMergeError):
        items.merge_items(source_item, source_item, False)


def test_merge_items_moves_tags(item_factory, tag_factory, config_injector):
    config_injector({"delete_source_files": False})
    source_item = item_factory()
    target_item = item_factory()
    tag = tag_factory()
    tag.items = [source_item]
    db.session.add_all([source_item, target_item, tag])
    db.session.commit()
    assert source_item.tag_count == 1
    assert target_item.tag_count == 0
    items.merge_items(source_item, target_item, False)
    db.session.commit()
    assert items.try_get_item_by_id(source_item.item_id) is None
    assert items.get_item_by_id(target_item.item_id).tag_count == 1


def test_merge_items_doesnt_duplicate_tags(
    item_factory, tag_factory, config_injector
):
    config_injector({"delete_source_files": False})
    source_item = item_factory()
    target_item = item_factory()
    tag = tag_factory()
    tag.items = [source_item, target_item]
    db.session.add_all([source_item, target_item, tag])
    db.session.commit()
    assert source_item.tag_count == 1
    assert target_item.tag_count == 1
    items.merge_items(source_item, target_item, False)
    db.session.commit()
    assert items.try_get_item_by_id(source_item.item_id) is None
    assert items.get_item_by_id(target_item.item_id).tag_count == 1


def test_merge_items_keeps_both_items_sources(item_factory, config_injector):
    config_injector({"delete_source_files": False})
    source_item = item_factory()
    target_item = item_factory()
    items.update_item_sources(source_item, ["shared", "from source"])
    items.update_item_sources(target_item, ["from target", "shared"])
    db.session.add_all([source_item, target_item])
    db.session.flush()
    items.merge_items(source_item, target_item, False)
    db.session.flush()
    assert _sources(target_item) == ["from target", "shared", "from source"]
    assert db.session.query(model.ItemSource).count() == 3


@pytest.mark.parametrize(
    "source_inbox,target_inbox,expected_inbox",
    [
        (False, True, False),
        (True, False, False),
        (False, False, False),
        (True, True, True),
    ],
)
def test_merge_items_leaves_inbox_if_either_was_filed(
    item_factory, config_injector, source_inbox, target_inbox, expected_inbox
):
    config_injector({"delete_source_files": False})
    source_item = item_factory()
    target_item = item_factory()
    source_item.inbox = source_inbox
    target_item.inbox = target_inbox
    db.session.add_all([source_item, target_item])
    db.session.commit()
    items.merge_items(source_item, target_item, False)
    db.session.commit()
    db.session.refresh(target_item)
    assert target_item.inbox is expected_inbox


def test_merge_items_moves_folders_and_leaves_inbox(
    item_factory, config_injector
):
    config_injector({"delete_source_files": False})
    source_item = item_factory()
    target_item = item_factory()
    source_item.inbox = True
    target_item.inbox = True
    db.session.add_all([source_item, target_item])
    db.session.flush()
    folder = folders.create_folder("Illustration")
    folders.add_items(folder, [source_item])
    db.session.commit()
    items.merge_items(source_item, target_item, False)
    db.session.commit()
    db.session.expire_all()
    assert [fi.folder.name for fi in target_item.folder_items] == [
        "Illustration"
    ]
    assert target_item.inbox is False


def test_merge_items_replaces_content(
    item_factory, config_injector, tmpdir, read_asset
):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "delete_source_files": False,
            "thumbnails": {
                "item_size": 300,
                "item_large_size": 600,
            },
            "secret": "test",
        }
    )
    source_item = item_factory(id=1)
    target_item = item_factory(id=2)
    content = read_asset("png.png")
    db.session.add_all([source_item, target_item])
    db.session.commit()
    items.update_item_content(source_item, content)
    db.session.flush()
    source_path = os.path.join(
        "{}/data/items/1_244c8840887984c4.png".format(tmpdir)
    )
    target_path1 = os.path.join(
        "{}/data/items/2_49caeb3ec1643406.png".format(tmpdir)
    )
    target_path2 = os.path.join(
        "{}/data/items/2_49caeb3ec1643406.dat".format(tmpdir)
    )
    assert os.path.exists(source_path)
    assert not os.path.exists(target_path1)
    assert not os.path.exists(target_path2)
    items.merge_items(source_item, target_item, True)
    db.session.flush()
    assert items.try_get_item_by_id(source_item.item_id) is None
    item = items.get_item_by_id(target_item.item_id)
    assert item is not None
    assert os.path.exists(source_path)
    assert os.path.exists(target_path1)
    assert not os.path.exists(target_path2)


def test_search_by_image(item_factory, config_injector, read_asset):
    config_injector({"allow_broken_uploads": False})
    item = item_factory()
    items.generate_item_signature(item, read_asset("jpeg.jpg"))
    db.session.flush()

    result1 = items.search_by_image(read_asset("jpeg-similar.jpg"))
    assert len(result1) == 1
    result1_distance, result1_item = result1[0]
    assert abs(result1_distance - 0.19713075553164386) < 1e-8
    assert result1_item.item_id == item.item_id

    result2 = items.search_by_image(read_asset("png.png"))
    assert not result2


@pytest.mark.parametrize(
    "description,expected",
    [("", None), (None, None), ("a\nb https://x.y", "a\nb https://x.y")],
)
def test_update_item_description(item_factory, description, expected):
    item = item_factory()
    items.update_item_description(item, description)
    assert item.description == expected


def test_update_item_description_too_long(item_factory):
    item = item_factory()
    with pytest.raises(items.InvalidItemDescriptionError):
        items.update_item_description(
            item, "x" * (items.MAX_DESCRIPTION_LENGTH + 1)
        )


def test_auto_tag_flags(item_factory, tag_factory):
    item = item_factory()
    manual = tag_factory(names=["manual"])
    auto = tag_factory(names=["auto"])
    item.tags = [manual, auto]
    db.session.add(item)
    db.session.flush()
    flags = items.get_item_tag_flags(item)
    assert flags[manual.tag_id] == ("manual", True, None)

    items.set_item_tag_flags(item, auto, "tagger", False, 0.42)
    db.session.flush()
    assert items.get_item_tag_flags(item)[auto.tag_id] == (
        "tagger",
        False,
        0.42,
    )

    from pinako import search

    executor = search.Executor(search.configs.ItemSearchConfig())
    assert executor.execute("special:unconfirmed", 0, 10)[0] == 1

    items.confirm_item_tags(item, ["auto"])
    db.session.flush()
    db.session.expire_all()
    assert items.get_item_tag_flags(item)[auto.tag_id] == (
        "tagger",
        True,
        0.42,
    )
    with pytest.raises(items.InvalidItemTagError):
        items.confirm_item_tags(item, ["not-on-item"])
    with pytest.raises(items.InvalidItemTagError):
        items.set_item_tag_flags(item, auto, "magic", True)


def test_editing_tags_keeps_auto_tag_flags(item_factory, tag_factory):
    item = item_factory()
    auto = tag_factory(names=["auto"])
    other = tag_factory(names=["other"])
    item.tags = [auto, other]
    db.session.add(item)
    db.session.flush()
    items.set_item_tag_flags(item, auto, "saucenao", False, 0.8)
    db.session.flush()
    item.tags = [auto]
    db.session.flush()
    assert items.get_item_tag_flags(item) == {
        auto.tag_id: ("saucenao", False, 0.8)
    }


def test_update_item_thumbnail_crop(item_factory):
    item = item_factory()
    items.update_item_thumbnail_crop(item, {"x": 0, "y": 0.123456, "size": 1})
    assert item.thumbnail_crop == {"x": 0.0, "y": 0.1235, "size": 1.0}
    items.update_item_thumbnail_crop(item, None)
    assert item.thumbnail_crop is None


@pytest.mark.parametrize(
    "crop",
    (
        "x",
        [0, 0, 1],
        {"x": 0, "y": 0},
        {"x": 0, "y": 0, "size": 1, "z": 1},
        {"x": "0", "y": 0, "size": 1},
        {"x": True, "y": 0, "size": 1},
        {"x": -0.1, "y": 0, "size": 1},
        {"x": 0, "y": 1, "size": 1},
        {"x": 0, "y": 0, "size": 0.01},
        {"x": 0, "y": 0, "size": 1.5},
    ),
)
def test_update_item_thumbnail_crop_invalid(item_factory, crop):
    item = item_factory()
    with pytest.raises(items.InvalidItemThumbnailCropError):
        items.update_item_thumbnail_crop(item, crop)


def test_update_item_thumbnail_clears_crop(item_factory):
    item = item_factory()
    item.thumbnail_crop = {"x": 0, "y": 0, "size": 0.5}
    items.update_item_thumbnail(item, None)
    assert item.thumbnail_crop is None
    assert item.thumbnail_version == 1


def test_update_item_content_clears_crop(
    tmpdir, config_injector, read_asset, item_factory
):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "thumbnails": {"item_size": 300, "item_large_size": 600},
            "secret": "test",
            "allow_broken_uploads": False,
        }
    )
    item = item_factory(id=1)
    db.session.add(item)
    items.update_item_content(item, read_asset("png.png"))
    db.session.flush()
    item.thumbnail_crop = {"x": 0, "y": 0, "size": 0.5}
    items.update_item_content(item, read_asset("jpeg.jpg"))
    assert item.thumbnail_crop is None


def test_update_item_notes_accepts_longest_text():
    item = model.Item()
    items.update_item_notes(
        item, [{"polygon": [[0, 0], [0, 1], [1, 1]], "text": "x" * 1000}]
    )
    assert item.notes[0].text == "x" * 1000
