import pytest

from pinako import model
from pinako.func import items


@pytest.mark.parametrize(
    "file_name,expected",
    [
        ("rem_winter.png", "rem_winter"),
        ("Sketch 03.JPEG", "Sketch 03"),
        ("inbox/artists/hiro/pose.webp", "pose"),
        ("C:\\art\\pose.gif", "pose"),
        ("archive.tar", "archive.tar"),
        ("  ", None),
        ("", None),
        (None, None),
        (".png", None),
    ],
)
def test_name_from_file_name(file_name, expected):
    assert items.name_from_file_name(file_name) == expected


def test_name_from_long_file_name():
    assert len(items.name_from_file_name("x" * 500 + ".png")) == 200


def test_update_item_name():
    item = model.Item()
    items.update_item_name(item, "  Rem  ")
    assert item.name == "Rem"
    items.update_item_name(item, "")
    assert item.name is None
    with pytest.raises(items.InvalidItemNameError):
        items.update_item_name(item, "x" * 201)
    with pytest.raises(items.InvalidItemNameError):
        items.update_item_name(item, "a\nb")
