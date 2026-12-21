from datetime import datetime

import pytest

from pinako import api, db, errors, model
from pinako.func import folders


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector({"privileges": {"items:list": model.User.RANK_REGULAR}})


def _item(item_factory, id, size):
    item = item_factory(id=id)
    item.file_size = size
    return item


def test_summary_of_query(user_factory, item_factory, context_factory):
    db.session.add_all(
        [
            _item(item_factory, 1, 100),
            _item(item_factory, 2, 250),
            _item(item_factory, 3, None),
        ]
    )
    db.session.flush()
    result = api.item_api.get_items_summary(
        context_factory(
            params={"query": "id:1,2"},
            user=user_factory(rank=model.User.RANK_REGULAR),
        )
    )
    assert result == {"query": "id:1,2", "count": 2, "totalSize": 350}


def test_summary_of_everything(user_factory, item_factory, context_factory):
    db.session.add_all([_item(item_factory, 1, 10), _item(item_factory, 2, 5)])
    db.session.flush()
    result = api.item_api.get_items_summary(
        context_factory(user=user_factory(rank=model.User.RANK_REGULAR))
    )
    assert result["count"] == 2
    assert result["totalSize"] == 15


def test_summary_skips_trash(user_factory, item_factory, context_factory):
    kept = _item(item_factory, 1, 10)
    trashed = _item(item_factory, 2, 5)
    trashed.trashed_time = datetime(2000, 1, 1)
    db.session.add_all([kept, trashed])
    db.session.flush()
    def ctx(q):
        return context_factory(
            params={"query": q},
            user=user_factory(rank=model.User.RANK_REGULAR),
        )

    assert api.item_api.get_items_summary(ctx(""))["count"] == 1
    trash = api.item_api.get_items_summary(ctx("special:trash"))
    assert (trash["count"], trash["totalSize"]) == (1, 5)


def test_summary_of_nothing(user_factory, context_factory):
    result = api.item_api.get_items_summary(
        context_factory(user=user_factory(rank=model.User.RANK_REGULAR))
    )
    assert (result["count"], result["totalSize"]) == (0, 0)


def test_summary_without_privileges(user_factory, context_factory):
    with pytest.raises(errors.AuthError):
        api.item_api.get_items_summary(
            context_factory(user=user_factory(rank=model.User.RANK_RESTRICTED))
        )


def test_summary_of_selected_items(
    user_factory, item_factory, tag_factory, context_factory
):
    a = _item(item_factory, 1, 100)
    b = _item(item_factory, 2, 50)
    a.mime_type = "image/png"
    b.mime_type = "image/jpeg"
    b.inbox = True
    shared = tag_factory(names=["sky"])
    only_a = tag_factory(names=["cat"])
    a.tags = [shared, only_a]
    b.tags = [shared]
    db.session.add_all([a, b])
    folder = folders.create_folder("Cats")
    db.session.add(folder)
    db.session.flush()
    db.session.add(
        model.FolderItem(
            folder_id=folder.folder_id, item_id=1, added_time=datetime.now()
        )
    )
    db.session.flush()
    result = api.item_api.get_items_summary(
        context_factory(
            params={"items": [1, 2]},
            user=user_factory(rank=model.User.RANK_REGULAR),
        )
    )
    assert result["count"] == 2
    assert result["totalSize"] == 150
    assert result["types"] == {"png": 1, "jpg": 1}
    assert result["inbox"] == 1
    counts = {t["names"][0]: t["count"] for t in result["tags"]}
    assert counts == {"sky": 2, "cat": 1}
    assert result["folders"] == [
        {
            "id": folder.folder_id,
            "name": "Cats",
            "kind": "folder",
            "icon": None,
            "color": None,
            "count": 1,
        }
    ]


def test_summary_of_missing_item(user_factory, item_factory, context_factory):
    db.session.add(_item(item_factory, 1, 10))
    db.session.flush()
    with pytest.raises(errors.NotFoundError):
        api.item_api.get_items_summary(
            context_factory(
                params={"items": [1, 9]},
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )


def test_summary_limit(
    user_factory, item_factory, context_factory, config_injector
):
    config_injector(
        {
            "privileges": {"items:list": model.User.RANK_REGULAR},
            "downloads": {"max_zip_items": 1},
        }
    )
    db.session.add_all([_item(item_factory, 1, 1), _item(item_factory, 2, 1)])
    db.session.flush()
    with pytest.raises(errors.ValidationError):
        api.item_api.get_items_summary(
            context_factory(
                params={"items": [1, 2]},
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )
