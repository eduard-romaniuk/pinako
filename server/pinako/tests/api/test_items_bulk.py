from unittest.mock import patch

import pytest

from pinako import api, db, errors, model


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "privileges": {
                "items:edit:tags": model.User.RANK_REGULAR,
                "tags:create": model.User.RANK_REGULAR,
            },
            "downloads": {"max_zip_items": 5000},
            "tag_name_regex": ".*",
        }
    )


@pytest.fixture(autouse=True)
def fake_snapshots():
    with patch("pinako.func.snapshots.create") as create, patch(
        "pinako.func.snapshots.modify"
    ) as modify:
        yield create, modify


def _item(item_factory, id, tags):
    item = item_factory(id=id)
    item.tags = tags
    return item


def _names(item):
    return sorted(tag.names[0].name for tag in item.tags)


def _edit(context_factory, user, params):
    return api.item_api.bulk_edit_items(
        context_factory(params=params, user=user)
    )


def test_adds_and_removes_tags(
    user_factory, item_factory, tag_factory, context_factory
):
    sky = tag_factory(names=["sky"])
    cat = tag_factory(names=["cat"])
    a = _item(item_factory, 1, [sky, cat])
    b = _item(item_factory, 2, [sky])
    db.session.add_all([a, b])
    db.session.commit()
    versions = (a.version, b.version)
    result = _edit(
        context_factory,
        user_factory(rank=model.User.RANK_REGULAR),
        {
            "items": [1, 2],
            "addTags": ["cat", "hiro"],
            "removeTags": ["sky"],
        },
    )
    assert sorted(result["changed"]) == [1, 2]
    assert _names(a) == ["cat", "hiro"]
    assert _names(b) == ["cat", "hiro"]
    assert (a.version, b.version) == (versions[0] + 1, versions[1] + 1)


def test_takes_names_as_they_are(
    user_factory,
    item_factory,
    tag_factory,
    tag_category_factory,
    context_factory,
):
    db.session.add(tag_category_factory(name="default", default=True))
    hiro = tag_factory(names=["hiro"], type=model.Tag.TYPE_ARTIST)
    item = _item(item_factory, 1, [hiro])
    db.session.add(item)
    db.session.commit()
    user = user_factory(rank=model.User.RANK_REGULAR)
    _edit(context_factory, user, {"items": [1], "addTags": ["artist:hiro"]})
    assert _names(item) == ["artist:hiro", "hiro"]
    added = [t for t in item.tags if t.names[0].name == "artist:hiro"][0]
    assert added.type == model.Tag.TYPE_GENERAL
    _edit(context_factory, user, {"items": [1], "removeTags": ["hiro"]})
    assert _names(item) == ["artist:hiro"]


def test_leaves_unchanged_items_alone(
    user_factory, item_factory, tag_factory, context_factory, fake_snapshots
):
    cat = tag_factory(names=["cat"])
    a = _item(item_factory, 1, [cat])
    b = _item(item_factory, 2, [])
    db.session.add_all([a, b])
    db.session.commit()
    version = a.version
    result = _edit(
        context_factory,
        user_factory(rank=model.User.RANK_REGULAR),
        {"items": [1, 2], "addTags": ["cat"]},
    )
    assert result["changed"] == [2]
    assert a.version == version
    assert fake_snapshots[1].call_count == 1
    assert _names(b) == ["cat"]


def test_needs_privilege(user_factory, item_factory, context_factory):
    db.session.add(item_factory(id=1))
    db.session.commit()
    with pytest.raises(errors.AuthError):
        _edit(
            context_factory,
            user_factory(rank=model.User.RANK_RESTRICTED),
            {"items": [1], "addTags": ["cat"]},
        )


def test_missing_item(user_factory, item_factory, context_factory):
    db.session.add(item_factory(id=1))
    db.session.commit()
    with pytest.raises(errors.NotFoundError):
        _edit(
            context_factory,
            user_factory(rank=model.User.RANK_REGULAR),
            {"items": [1, 7], "addTags": ["cat"]},
        )


def test_adds_implied_tags(
    user_factory, item_factory, tag_factory, context_factory
):
    genre = tag_factory(names=["fantasy"])
    series = tag_factory(names=["frieren"], type=model.Tag.TYPE_SERIES)
    fern = tag_factory(names=["fern"], type=model.Tag.TYPE_CHARACTER)
    fern.implications = [series]
    series.implications = [genre]
    a = _item(item_factory, 1, [])
    b = _item(item_factory, 2, [fern])
    db.session.add_all([a, b])
    db.session.commit()
    versions = (a.version, b.version)
    result = _edit(
        context_factory,
        user_factory(rank=model.User.RANK_REGULAR),
        {"items": [1, 2], "addTags": ["Fern"]},
    )
    assert sorted(result["changed"]) == [1, 2]
    assert _names(a) == ["fantasy", "fern", "frieren"]
    assert _names(b) == ["fantasy", "fern", "frieren"]
    assert (a.version, b.version) == (versions[0] + 1, versions[1] + 1)


def test_leaves_out_implied_tags_being_removed(
    user_factory, item_factory, tag_factory, context_factory
):
    series = tag_factory(names=["frieren", "sousou_no_frieren"])
    fern = tag_factory(names=["fern"])
    fern.implications = [series]
    item = _item(item_factory, 1, [series])
    db.session.add_all([item, fern])
    db.session.commit()
    _edit(
        context_factory,
        user_factory(rank=model.User.RANK_REGULAR),
        {
            "items": [1],
            "addTags": ["fern"],
            "removeTags": ["sousou_no_frieren"],
        },
    )
    assert _names(item) == ["fern"]
