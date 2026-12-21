from datetime import datetime
from unittest.mock import patch

import pytest

from pinako import api, db, errors, model, search
from pinako.func import cache, items, snapshots


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "secret": "secret",
            "data_dir": "",
            "delete_source_files": False,
            "privileges": {"items:delete": model.User.RANK_REGULAR},
        }
    )


def test_deleting_moves_to_trash(
    user_factory, item_factory, context_factory, fake_datetime
):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    item = item_factory(id=1)
    db.session.add(item)
    db.session.flush()
    with patch("pinako.func.snapshots.modify"), patch(
        "pinako.func.items.serialize_item"
    ), fake_datetime("1997-01-01"):
        items.serialize_item.return_value = "serialized item"
        result = api.item_api.delete_item(
            context_factory(params={"version": 1}, user=auth_user),
            {"item_id": 1},
        )
        assert result == "serialized item"
        assert db.session.query(model.Item).count() == 1
        assert item.trashed_time == datetime(1997, 1, 1)
        assert item.version == 2
        snapshots.modify.assert_called_once_with(item, auth_user)


@pytest.mark.parametrize(
    "already_trashed,params",
    [
        (True, {"version": 1}),
        (False, {"version": 1, "permanent": True}),
    ],
)
def test_deleting_for_good(
    user_factory, item_factory, context_factory, already_trashed, params
):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    item = item_factory(id=1)
    if already_trashed:
        item.trashed_time = datetime(1997, 1, 1)
    db.session.add(item)
    db.session.flush()
    with patch("pinako.func.snapshots.delete"):
        result = api.item_api.delete_item(
            context_factory(params=params, user=auth_user),
            {"item_id": 1},
        )
        assert result == {}
        assert db.session.query(model.Item).count() == 0
        snapshots.delete.assert_called_once_with(item, auth_user)


def test_restoring(user_factory, item_factory, context_factory):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    item = item_factory(id=1)
    item.trashed_time = datetime(1997, 1, 1)
    db.session.add(item)
    db.session.flush()
    with patch("pinako.func.snapshots.modify"), patch(
        "pinako.func.items.serialize_item"
    ):
        api.item_api.restore_item(
            context_factory(params={"version": 1}, user=auth_user),
            {"item_id": 1},
        )
        assert item.trashed_time is None


def test_purging_expired_trash(item_factory, fake_datetime):
    old = item_factory(id=1)
    recent = item_factory(id=2)
    kept = item_factory(id=3)
    old.trashed_time = datetime(1997, 1, 1)
    recent.trashed_time = datetime(1997, 1, 25)
    db.session.add_all([old, recent, kept])
    db.session.flush()
    with patch("pinako.func.snapshots.delete"), fake_datetime("1997-02-01"):
        assert items.purge_trash() == 1
        assert sorted(
            p.item_id for p in db.session.query(model.Item).all()
        ) == [2, 3]


def test_emptying_trash(user_factory, item_factory, context_factory):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    trashed = item_factory(id=1)
    kept = item_factory(id=2)
    trashed.trashed_time = datetime.utcnow()
    db.session.add_all([trashed, kept])
    db.session.flush()
    with patch("pinako.func.snapshots.delete"):
        result = api.item_api.empty_trash(context_factory(user=auth_user))
    assert result == {"deleted": 1}
    assert [p.item_id for p in db.session.query(model.Item).all()] == [2]


@pytest.mark.parametrize(
    "query,expected",
    [
        ("", [2]),
        ("special:trash", [1]),
        ("-special:trash", [2]),
        ("sort:trashed-date special:trash", [1]),
    ],
)
def test_trash_is_hidden_from_search(item_factory, query, expected):
    cache.purge()
    trashed = item_factory(id=1)
    trashed.trashed_time = datetime.utcnow()
    db.session.add_all([trashed, item_factory(id=2)])
    db.session.flush()
    executor = search.Executor(search.configs.ItemSearchConfig())
    count, results = executor.execute(query, offset=0, limit=100)
    assert [p.item_id for p in results] == expected
    assert count == len(expected)


def test_trying_to_delete_non_existing(user_factory, context_factory):
    with pytest.raises(items.ItemNotFoundError):
        api.item_api.delete_item(
            context_factory(user=user_factory(rank=model.User.RANK_REGULAR)),
            {"item_id": 999},
        )


def test_trying_to_delete_without_privileges(
    user_factory, item_factory, context_factory
):
    db.session.add(item_factory(id=1))
    db.session.commit()
    with pytest.raises(errors.AuthError):
        api.item_api.delete_item(
            context_factory(user=user_factory(rank=model.User.RANK_RESTRICTED)),
            {"item_id": 1},
        )
    assert db.session.query(model.Item).count() == 1
