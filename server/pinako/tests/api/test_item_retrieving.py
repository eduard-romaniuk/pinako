from unittest.mock import patch

import pytest

from pinako import api, db, errors, model
from pinako.func import items


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "privileges": {
                "items:list": model.User.RANK_REGULAR,
                "items:view": model.User.RANK_REGULAR,
            },
        }
    )


def test_retrieving_multiple(user_factory, item_factory, context_factory):
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    db.session.add_all([item1, item2])
    db.session.flush()
    with patch("pinako.func.items.serialize_item"):
        items.serialize_item.return_value = "serialized item"
        result = api.item_api.get_items(
            context_factory(
                params={"query": "", "offset": 0},
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )
        assert result == {
            "query": "",
            "offset": 0,
            "limit": 100,
            "total": 2,
            "results": ["serialized item", "serialized item"],
        }


def test_trying_to_retrieve_multiple_without_privileges(
    user_factory, context_factory
):
    with pytest.raises(errors.AuthError):
        api.item_api.get_items(
            context_factory(
                params={"query": "", "offset": 0},
                user=user_factory(rank=model.User.RANK_RESTRICTED),
            )
        )


def test_retrieving_single(user_factory, item_factory, context_factory):
    db.session.add(item_factory(id=1))
    db.session.flush()
    with patch("pinako.func.items.serialize_item"):
        items.serialize_item.return_value = "serialized item"
        result = api.item_api.get_item(
            context_factory(user=user_factory(rank=model.User.RANK_REGULAR)),
            {"item_id": 1},
        )
        assert result == "serialized item"


def test_trying_to_retrieve_single_non_existing(user_factory, context_factory):
    with pytest.raises(items.ItemNotFoundError):
        api.item_api.get_item(
            context_factory(user=user_factory(rank=model.User.RANK_REGULAR)),
            {"item_id": 999},
        )


def test_trying_to_retrieve_single_without_privileges(
    user_factory, context_factory
):
    with pytest.raises(errors.AuthError):
        api.item_api.get_item(
            context_factory(user=user_factory(rank=model.User.RANK_RESTRICTED)),
            {"item_id": 999},
        )
