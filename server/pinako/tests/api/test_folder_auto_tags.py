from unittest.mock import patch

import pytest

from pinako import api, config, db, errors, model
from pinako.func import cache, folders, tags


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "secret": "test",
            "delete_source_files": False,
            "tag_name_regex": "^[^\\s]+$",
            "privileges": {
                "folders:view": model.User.RANK_REGULAR,
                "folders:create": model.User.RANK_REGULAR,
                "folders:edit": model.User.RANK_REGULAR,
                "folders:edit:auto-tags": model.User.RANK_REGULAR,
                "items:edit:folders": model.User.RANK_REGULAR,
                "tags:create": model.User.RANK_REGULAR,
            },
        }
    )


@pytest.fixture(autouse=True)
def purge_search_cache():
    cache.purge()


@pytest.fixture(autouse=True)
def no_snapshots():
    with patch("pinako.func.snapshots.modify"), patch(
        "pinako.func.snapshots.create"
    ):
        yield


@pytest.fixture
def ctx(context_factory, user_factory):
    user = user_factory(rank=model.User.RANK_REGULAR)
    db.session.add(user)
    db.session.flush()

    def factory(params=None):
        return context_factory(params=params or {}, user=user)

    return factory


@pytest.fixture
def make_items(item_factory):
    def factory(count):
        result = [item_factory(id=i + 1) for i in range(count)]
        db.session.add_all(result)
        db.session.flush()
        return result

    return factory


@pytest.fixture
def make_tags(tag_factory, tag_category_factory):
    def factory(*names):
        result = [tag_factory(names=[name]) for name in names]
        db.session.add_all(result)
        db.session.flush()
        return result

    return factory


def _create(ctx, **params):
    return api.folder_api.create_folder(ctx(params))


def _version(folder_id):
    return folders.get_folder_by_id(folder_id).version


def _set_auto_tags(ctx, folder_id, names):
    return api.folder_api.update_folder(
        ctx({"version": _version(folder_id), "autoTags": names}),
        {"folder_id": folder_id},
    )


def _add(ctx, folder_id, item_ids):
    return api.folder_api.add_folder_items(
        ctx({"items": item_ids}), {"folder_id": folder_id}
    )


def _names(item):
    return sorted(tag.first_name for tag in item.tags)


def test_filing_gives_auto_tags(ctx, make_items, make_tags):
    (item,) = make_items(1)
    make_tags("cat", "cute")
    folder = _create(ctx, name="Cats")
    result = _set_auto_tags(ctx, folder["id"], ["cat", "cute"])
    assert sorted(t["names"][0] for t in result["autoTags"]) == ["cat", "cute"]
    assert result["taggedItems"] == 0
    version = item.version
    _add(ctx, folder["id"], [1])
    assert _names(item) == ["cat", "cute"]
    assert item.version == version + 1


def test_subfolders_inherit(ctx, make_items, make_tags):
    (item,) = make_items(1)
    make_tags("animal", "cat")
    top = _create(ctx, name="Animals")
    sub = _create(ctx, name="Cats", parent=top["id"])
    _set_auto_tags(ctx, top["id"], ["animal"])
    result = _set_auto_tags(ctx, sub["id"], ["cat"])
    assert [t["tag"]["names"] for t in result["inheritedAutoTags"]] == [
        ["animal"]
    ]
    assert result["inheritedAutoTags"][0]["folder"]["id"] == top["id"]
    _add(ctx, sub["id"], [1])
    assert _names(item) == ["animal", "cat"]


def test_saving_tags_items_already_in_tree(ctx, make_items, make_tags):
    item1, item2, item3 = make_items(3)
    make_tags("animal", "cat")
    top = _create(ctx, name="Animals")
    sub = _create(ctx, name="Cats", parent=top["id"])
    _set_auto_tags(ctx, sub["id"], ["cat"])
    _add(ctx, top["id"], [1])
    _add(ctx, sub["id"], [2])
    assert _names(item1) == []
    assert _names(item2) == ["cat"]
    result = _set_auto_tags(ctx, top["id"], ["animal"])
    assert result["taggedItems"] == 2
    assert _names(item1) == ["animal"]
    assert _names(item2) == ["animal", "cat"]
    assert _names(item3) == []
    # saving again changes nothing
    result = _set_auto_tags(ctx, top["id"], ["animal"])
    assert result["taggedItems"] == 0


def test_nothing_is_untagged(ctx, make_items, make_tags):
    (item,) = make_items(1)
    make_tags("cat")
    folder = _create(ctx, name="Cats")
    _set_auto_tags(ctx, folder["id"], ["cat"])
    _add(ctx, folder["id"], [1])
    _set_auto_tags(ctx, folder["id"], [])
    api.folder_api.remove_folder_items(
        ctx({"items": [1]}), {"folder_id": folder["id"]}
    )
    assert _names(item) == ["cat"]


def test_moving_folder_takes_new_parents_tags(ctx, make_items, make_tags):
    (item,) = make_items(1)
    make_tags("animal")
    top = _create(ctx, name="Animals")
    loose = _create(ctx, name="Cats")
    _set_auto_tags(ctx, top["id"], ["animal"])
    _add(ctx, loose["id"], [1])
    result = api.folder_api.update_folder(
        ctx({"version": _version(loose["id"]), "parent": top["id"]}),
        {"folder_id": loose["id"]},
    )
    assert result["taggedItems"] == 1
    assert _names(item) == ["animal"]


def test_implied_tags_come_along(ctx, make_items, make_tags):
    (item,) = make_items(1)
    frieren, series = make_tags("frieren", "sousou_no_frieren")
    frieren.implications = [series]
    db.session.flush()
    folder = _create(ctx, name="Frieren")
    _set_auto_tags(ctx, folder["id"], ["frieren"])
    _add(ctx, folder["id"], [1])
    assert _names(item) == ["frieren", "sousou_no_frieren"]


def test_item_edit_and_upload_folders(ctx, make_items, make_tags):
    item1, item2 = make_items(2)
    make_tags("cat")
    folder = _create(ctx, name="Cats")
    _set_auto_tags(ctx, folder["id"], ["cat"])
    assert folders.update_item_folders(item1, [folder["id"]]) is True
    assert _names(item1) == ["cat"]
    assert folders.update_item_folders(item1, [folder["id"]]) is False


def test_new_tags_are_created(ctx, tag_category_factory):
    db.session.add(tag_category_factory(name="general", default=True))
    db.session.flush()
    folder = _create(ctx, name="Cats")
    result = _set_auto_tags(ctx, folder["id"], ["brand_new"])
    assert result["autoTags"][0]["names"] == ["brand_new"]
    assert tags.try_get_tag_by_name("brand_new")


def test_smart_folders_have_no_auto_tags(ctx, make_tags):
    make_tags("cat")
    folder = _create(ctx, name="Cats", kind="smart", query="cat")
    with pytest.raises(folders.InvalidFolderAutoTagsError):
        _set_auto_tags(ctx, folder["id"], ["cat"])


def test_privilege(ctx, make_tags):
    make_tags("cat")
    folder = _create(ctx, name="Cats")
    config.config["privileges"]["folders:edit:auto-tags"] = "power"
    with pytest.raises(errors.AuthError):
        _set_auto_tags(ctx, folder["id"], ["cat"])


def test_merging_and_deleting_tags(ctx, make_tags):
    cat, kitty, dog = make_tags("cat", "kitty", "dog")
    folder = _create(ctx, name="Cats")
    _set_auto_tags(ctx, folder["id"], ["kitty", "dog"])
    tags.merge_tags(kitty, cat)
    tags.delete(dog)
    db.session.flush()
    db.session.expire_all()
    result = api.folder_api.get_folder(ctx(), {"folder_id": folder["id"]})
    assert [t["names"] for t in result["autoTags"]] == [["cat", "kitty"]]
