from unittest.mock import patch

import pytest

from pinako import api, db, errors, model
from pinako.func import items, snapshots


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector({"privileges": {"items:merge": model.User.RANK_REGULAR}})


def test_merging(user_factory, context_factory, item_factory):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    source_item = item_factory()
    target_item = item_factory()
    db.session.add_all([source_item, target_item])
    db.session.flush()
    with patch("pinako.func.items.serialize_item"), patch(
        "pinako.func.items.merge_items"
    ), patch("pinako.func.snapshots.merge"):
        api.item_api.merge_items(
            context_factory(
                params={
                    "removeVersion": 1,
                    "mergeToVersion": 1,
                    "remove": source_item.item_id,
                    "mergeTo": target_item.item_id,
                    "replaceContent": False,
                },
                user=auth_user,
            )
        )
        items.merge_items.assert_called_once_with(source_item, target_item, False)
        snapshots.merge.assert_called_once_with(
            source_item, target_item, auth_user
        )


@pytest.mark.parametrize(
    "field", ["remove", "mergeTo", "removeVersion", "mergeToVersion"]
)
def test_trying_to_omit_mandatory_field(
    user_factory, item_factory, context_factory, field
):
    source_item = item_factory()
    target_item = item_factory()
    db.session.add_all([source_item, target_item])
    db.session.commit()
    params = {
        "removeVersion": 1,
        "mergeToVersion": 1,
        "remove": source_item.item_id,
        "mergeTo": target_item.item_id,
        "replaceContent": False,
    }
    del params[field]
    with pytest.raises(errors.ValidationError):
        api.item_api.merge_items(
            context_factory(
                params=params, user=user_factory(rank=model.User.RANK_REGULAR)
            )
        )


def test_trying_to_merge_non_existing(
    user_factory, item_factory, context_factory
):
    item = item_factory()
    db.session.add(item)
    db.session.commit()
    with pytest.raises(items.ItemNotFoundError):
        api.item_api.merge_items(
            context_factory(
                params={"remove": item.item_id, "mergeTo": 999},
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )
    with pytest.raises(items.ItemNotFoundError):
        api.item_api.merge_items(
            context_factory(
                params={"remove": 999, "mergeTo": item.item_id},
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )


def test_trying_to_merge_without_privileges(
    user_factory, item_factory, context_factory
):
    source_item = item_factory()
    target_item = item_factory()
    db.session.add_all([source_item, target_item])
    db.session.commit()
    with pytest.raises(errors.AuthError):
        api.item_api.merge_items(
            context_factory(
                params={
                    "removeVersion": 1,
                    "mergeToVersion": 1,
                    "remove": source_item.item_id,
                    "mergeTo": target_item.item_id,
                    "replaceContent": False,
                },
                user=user_factory(rank=model.User.RANK_RESTRICTED),
            )
        )
