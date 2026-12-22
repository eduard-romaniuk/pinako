from unittest.mock import patch

import pytest

from pinako import api, db, errors, model
from pinako.func import snapshots, tags


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector({"privileges": {"tags:merge": model.User.RANK_REGULAR}})


def test_merging(user_factory, tag_factory, context_factory, item_factory):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    source_tag = tag_factory(names=["source"])
    target_tag = tag_factory(names=["target"])
    db.session.add_all([source_tag, target_tag])
    db.session.flush()
    assert source_tag.item_count == 0
    assert target_tag.item_count == 0
    item = item_factory()
    item.tags = [source_tag]
    db.session.add(item)
    db.session.commit()
    assert source_tag.item_count == 1
    assert target_tag.item_count == 0
    with patch("pinako.func.tags.serialize_tag"), patch(
        "pinako.func.tags.merge_tags"
    ), patch("pinako.func.snapshots.merge"):
        api.tag_api.merge_tags(
            context_factory(
                params={
                    "removeVersion": 1,
                    "mergeToVersion": 1,
                    "remove": "source",
                    "mergeTo": "target",
                },
                user=auth_user,
            )
        )
        tags.merge_tags.assert_called_once_with(source_tag, target_tag)
        snapshots.merge.assert_called_once_with(
            source_tag, target_tag, auth_user
        )


def test_merging_records_both_names(
    user_factory, tag_factory, context_factory
):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    db.session.add_all(
        [
            auth_user,
            tag_factory(names=["source", "alias"]),
            tag_factory(names=["target"]),
        ]
    )
    db.session.commit()
    with patch("pinako.func.tags.serialize_tag"), patch(
        "pinako.func.snapshots._item_to_webhooks"
    ):
        api.tag_api.merge_tags(
            context_factory(
                params={
                    "removeVersion": 1,
                    "mergeToVersion": 1,
                    "remove": "source",
                    "mergeTo": "target",
                },
                user=auth_user,
            )
        )
    snapshot = db.session.query(model.Snapshot).one()
    assert snapshot.resource_name == "source"
    assert snapshot.data == ["tag", "target"]
    tag = tags.get_tag_by_name("source")
    assert [name.name for name in tag.names] == ["target", "source", "alias"]


@pytest.mark.parametrize(
    "field", ["remove", "mergeTo", "removeVersion", "mergeToVersion"]
)
def test_trying_to_omit_mandatory_field(
    user_factory, tag_factory, context_factory, field
):
    db.session.add_all(
        [
            tag_factory(names=["source"]),
            tag_factory(names=["target"]),
        ]
    )
    db.session.commit()
    params = {
        "removeVersion": 1,
        "mergeToVersion": 1,
        "remove": "source",
        "mergeTo": "target",
    }
    del params[field]
    with pytest.raises(errors.ValidationError):
        api.tag_api.merge_tags(
            context_factory(
                params=params, user=user_factory(rank=model.User.RANK_REGULAR)
            )
        )


def test_trying_to_merge_non_existing(
    user_factory, tag_factory, context_factory
):
    db.session.add(tag_factory(names=["good"]))
    db.session.commit()
    with pytest.raises(tags.TagNotFoundError):
        api.tag_api.merge_tags(
            context_factory(
                params={"remove": "good", "mergeTo": "bad"},
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )
    with pytest.raises(tags.TagNotFoundError):
        api.tag_api.merge_tags(
            context_factory(
                params={"remove": "bad", "mergeTo": "good"},
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )


def test_trying_to_merge_without_privileges(
    user_factory, tag_factory, context_factory
):
    db.session.add_all(
        [
            tag_factory(names=["source"]),
            tag_factory(names=["target"]),
        ]
    )
    db.session.commit()
    with pytest.raises(errors.AuthError):
        api.tag_api.merge_tags(
            context_factory(
                params={
                    "removeVersion": 1,
                    "mergeToVersion": 1,
                    "remove": "source",
                    "mergeTo": "target",
                },
                user=user_factory(rank=model.User.RANK_RESTRICTED),
            )
        )
