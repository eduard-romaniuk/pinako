import io
import os
import zipfile

import pytest

from pinako import db
from pinako.func import downloads, items


@pytest.fixture(autouse=True)
def inject_config(tmpdir, config_injector):
    config_injector({"data_dir": str(tmpdir), "secret": "test"})


def _item(item_factory, tag_factory, id, tags=(), mime="image/png"):
    item = item_factory(id=id)
    item.mime_type = mime
    item.file_size = 3
    item.tags = [tag_factory(names=[name], type=kind) for kind, name in tags]
    return item


@pytest.mark.parametrize(
    "tags,expected",
    [
        ([], "pinako_1.png"),
        ([("artist", "hiro_sato")], "hiro_sato_1.png"),
        ([("character", "rem")], "rem_1.png"),
        (
            [("artist", "hiro_sato"), ("character", "rem")],
            "hiro_sato_rem_1.png",
        ),
        (
            [
                ("artist", "b"),
                ("artist", "a"),
                ("artist", "c"),
                ("character", "rem"),
            ],
            "a+b_rem_1.png",
        ),
        (
            [("character", "rem"), ("character", "emilia")],
            "emilia_1.png",
        ),
        ([("general", "scarf"), ("series", "re:zero")], "pinako_1.png"),
        ([("artist", 'a/b:c*"d?')], "a_b_c_d_1.png"),
        ([("character", "x" * 80)], "x" * 32 + "_1.png"),
    ],
)
def test_download_name(item_factory, tag_factory, tags, expected):
    item = _item(item_factory, tag_factory, 1, tags)
    db.session.add(item)
    db.session.flush()
    assert items.get_item_download_name(item) == expected


@pytest.mark.parametrize(
    "name_format,expected",
    [
        ("{series}-{character}-{id}", "re_zero-rem-7.jpg"),
        ("{id} {artist}", "7 hiro_sato.jpg"),
        ("{meta}_{id}", "pinako_7.jpg"),
        ("{nope}_{id}", "hiro_sato_rem_7.jpg"),
    ],
)
def test_download_name_format(
    config_injector, item_factory, tag_factory, name_format, expected
):
    config_injector({"downloads": {"name_format": name_format}})
    item = _item(
        item_factory,
        tag_factory,
        7,
        [("artist", "hiro_sato"), ("character", "rem"), ("series", "re_zero")],
        mime="image/jpeg",
    )
    db.session.add(item)
    db.session.flush()
    assert items.get_item_download_name(item) == expected


def test_archive_name():
    assert downloads.clean_archive_name("Comics / Part 1") == "Comics _ Part 1"
    assert downloads.clean_archive_name("  ") == "pinako"


def test_export_round_trip(tmpdir, item_factory, tag_factory):
    item1 = _item(item_factory, tag_factory, 1, [("artist", "hiro")])
    item2 = _item(item_factory, tag_factory, 2)
    item2.tags = item1.tags
    item3 = _item(item_factory, tag_factory, 3)
    db.session.add_all([item1, item2, item3])
    db.session.flush()
    for item, content in ((item1, b"one"), (item2, b"two")):
        path = os.path.join(str(tmpdir), items.get_item_content_path(item))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as handle:
            handle.write(content)

    result = downloads.create_export([item2, item1, item3], "My folder")
    assert result["name"] == "My folder.zip"
    assert result["count"] == 3
    assert result["size"] == 9

    name, entries = downloads.get_export_entries(result["token"])
    assert name == "My folder.zip"
    assert [entry[1] for entry in entries] == [
        "hiro_2.png",
        "hiro_1.png",
        "pinako_3.png",
    ]

    data = b"".join(downloads.stream_zip(entries))
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        # item 3 has no file on disk, so it's skipped
        assert archive.namelist() == ["hiro_2.png", "hiro_1.png"]
        assert archive.read("hiro_2.png") == b"two"
        assert archive.read("hiro_1.png") == b"one"
        assert archive.testzip() is None


def test_export_limits(config_injector, item_factory):
    with pytest.raises(downloads.ZipExportError):
        downloads.create_export([], "x")
    config_injector({"downloads": {"max_zip_items": 1}})
    with pytest.raises(downloads.ZipExportError):
        downloads.create_export([item_factory(id=1), item_factory(id=2)], "x")


@pytest.mark.parametrize("token", ["", "../../etc/passwd", "a" * 48])
def test_unknown_token(token):
    with pytest.raises(downloads.ZipExportNotFoundError):
        downloads.get_export_entries(token)


def test_unique_names():
    used = set()
    assert downloads._unique("a_1.png", used) == "a_1.png"
    assert downloads._unique("A_1.png", used) == "A_1 (2).png"
    assert downloads._unique("a_1.png", used) == "a_1 (3).png"


@pytest.mark.parametrize(
    "name,expected",
    [
        ("Rem winter sketch", "Rem winter sketch.jpg"),
        ('a/b:c*"d"', "a_b_c_d.jpg"),
        ("...", "hiro_sato_7.jpg"),
    ],
)
def test_download_name_uses_item_name(
    item_factory, tag_factory, name, expected
):
    item = _item(
        item_factory,
        tag_factory,
        7,
        [("artist", "hiro_sato")],
        mime="image/jpeg",
    )
    item.name = name
    db.session.add(item)
    db.session.flush()
    assert items.get_item_download_name(item) == expected
