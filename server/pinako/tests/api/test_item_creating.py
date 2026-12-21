from unittest.mock import patch

import pytest

from pinako import api, db, errors, model
from pinako.func import items, net, snapshots


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "privileges": {
                "items:create": model.User.RANK_REGULAR,
                "tags:create": model.User.RANK_REGULAR,
            },
            "allow_broken_uploads": False,
        }
    )


def test_creating_minimal_items(context_factory, item_factory, user_factory):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    item = item_factory()
    db.session.add(item)
    db.session.flush()

    with patch("pinako.func.items.create_item"), patch(
        "pinako.func.items.update_item_sources"
    ), patch("pinako.func.items.update_item_description"), patch(
        "pinako.func.items.update_item_notes"
    ), patch(
        "pinako.func.items.update_item_thumbnail"
    ), patch(
        "pinako.func.items.serialize_item"
    ), patch(
        "pinako.func.snapshots.create"
    ):
        items.create_item.return_value = (item, [])
        items.serialize_item.return_value = "serialized item"

        result = api.item_api.create_item(
            context_factory(
                params={
                    "tags": ["tag1", "tag2"],
                },
                files={
                    "content": "item-content",
                    "thumbnail": "item-thumbnail",
                },
                user=auth_user,
            )
        )

        assert result == "serialized item"
        items.create_item.assert_called_once_with(
            "item-content", ["tag1", "tag2"], auth_user
        )
        items.update_item_thumbnail.assert_called_once_with(
            item, "item-thumbnail"
        )
        items.update_item_sources.assert_called_once_with(item, [])
        items.update_item_notes.assert_called_once_with(item, [])
        items.update_item_thumbnail.assert_called_once_with(
            item, "item-thumbnail"
        )
        items.serialize_item.assert_called_once_with(
            item, auth_user, options=[]
        )
        snapshots.create.assert_called_once_with(item, auth_user)


def test_creating_full_items(context_factory, item_factory, user_factory):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    item = item_factory()
    db.session.add(item)
    db.session.flush()

    with patch("pinako.func.items.create_item"), patch(
        "pinako.func.items.update_item_sources"
    ), patch("pinako.func.items.update_item_description"), patch(
        "pinako.func.items.update_item_notes"
    ), patch(
        "pinako.func.items.serialize_item"
    ), patch(
        "pinako.func.snapshots.create"
    ):
        items.create_item.return_value = (item, [])
        items.serialize_item.return_value = "serialized item"

        result = api.item_api.create_item(
            context_factory(
                params={
                    "tags": ["tag1", "tag2"],
                    "sources": ["source"],
                    "description": "my notes",
                    "name": "C:\\art\\rem winter.PNG",
                    "notes": ["note1", "note2"],
                },
                files={
                    "content": "item-content",
                },
                user=auth_user,
            )
        )

        assert result == "serialized item"
        items.create_item.assert_called_once_with(
            "item-content", ["tag1", "tag2"], auth_user
        )
        assert item.name == "rem winter"
        items.update_item_sources.assert_called_once_with(item, ["source"])
        items.update_item_description.assert_called_once_with(item, "my notes")
        items.update_item_notes.assert_called_once_with(
            item, ["note1", "note2"]
        )
        items.serialize_item.assert_called_once_with(
            item, auth_user, options=[]
        )
        snapshots.create.assert_called_once_with(item, auth_user)


def test_creating_from_url_saves_source(
    config_injector, context_factory, item_factory, user_factory
):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    item = item_factory()
    db.session.add(item)
    db.session.flush()

    with patch("pinako.func.net.download"), patch(
        "pinako.func.items.serialize_item"
    ), patch("pinako.func.items.create_item"), patch(
        "pinako.func.items.update_item_sources"
    ), patch(
        "pinako.func.snapshots._item_to_webhooks"
    ):
        config_injector(
            {
                "privileges": {
                    "items:create": model.User.RANK_REGULAR,
                },
            }
        )
        net.download.return_value = b"content"
        items.create_item.return_value = [item, []]
        api.item_api.create_item(
            context_factory(
                params={
                    "tags": ["tag1", "tag2"],
                    "contentUrl": "example.com",
                },
                user=auth_user,
            )
        )
        net.download.assert_called_once_with("example.com")
        items.create_item.assert_called_once_with(
            b"content", ["tag1", "tag2"], auth_user
        )
        items.update_item_sources.assert_called_once_with(item, ["example.com"])


def test_creating_from_url_with_source_specified(
    config_injector, context_factory, item_factory, user_factory
):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    item = item_factory()
    db.session.add(item)
    db.session.flush()

    with patch("pinako.func.net.download"), patch(
        "pinako.func.items.serialize_item"
    ), patch("pinako.func.items.create_item"), patch(
        "pinako.func.items.update_item_sources"
    ), patch(
        "pinako.func.snapshots._item_to_webhooks"
    ):
        config_injector(
            {
                "privileges": {
                    "items:create": model.User.RANK_REGULAR,
                },
            }
        )
        net.download.return_value = b"content"
        items.create_item.return_value = [item, []]
        api.item_api.create_item(
            context_factory(
                params={
                    "tags": ["tag1", "tag2"],
                    "contentUrl": "example.com",
                    "sources": ["example2.com"],
                },
                user=auth_user,
            )
        )
        net.download.assert_called_once_with("example.com")
        items.create_item.assert_called_once_with(
            b"content", ["tag1", "tag2"], auth_user
        )
        items.update_item_sources.assert_called_once_with(item, ["example2.com"])


@pytest.mark.parametrize("field", ["tags", "sources", "notes"])
def test_omitting_optional_field(
    field, context_factory, item_factory, user_factory
):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    params = {
        "tags": ["tag1", "tag2"],
        "sources": ["source"],
        "notes": ["note1", "note2"],
    }
    del params[field]
    with patch("pinako.func.items.create_item"), patch(
        "pinako.func.items.update_item_sources"
    ), patch(
        "pinako.func.items.update_item_notes"
    ), patch(
        "pinako.func.items.serialize_item"
    ), patch(
        "pinako.func.snapshots.create"
    ):
        items.create_item.return_value = (item, [])
        items.serialize_item.return_value = "serialized item"
        result = api.item_api.create_item(
            context_factory(
                params=params,
                files={"content": "item-content"},
                user=auth_user,
            )
        )
        assert result == "serialized item"


def test_errors_not_spending_ids(
    config_injector, tmpdir, context_factory, read_asset, user_factory
):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "thumbnails": {
                "item_size": 300,
                "item_large_size": 600,
            },
            "privileges": {
                "items:create": model.User.RANK_REGULAR,
            },
            "secret": "test",
        }
    )
    auth_user = user_factory(rank=model.User.RANK_REGULAR)

    # successful request
    with patch("pinako.func.items.serialize_item"), patch(
        "pinako.func.items.update_item_tags"
    ), patch("pinako.func.snapshots._item_to_webhooks"):
        items.serialize_item.side_effect = lambda item, *_, **__: item.item_id
        item1_id = api.item_api.create_item(
            context_factory(
                params={"tags": []},
                files={"content": read_asset("png.png")},
                user=auth_user,
            )
        )

    # erroreous request (duplicate item)
    with pytest.raises(items.ItemAlreadyUploadedError):
        api.item_api.create_item(
            context_factory(
                params={"tags": []},
                files={"content": read_asset("png.png")},
                user=auth_user,
            )
        )

    # successful request
    with patch("pinako.func.items.serialize_item"), patch(
        "pinako.func.items.update_item_tags"
    ), patch("pinako.func.snapshots._item_to_webhooks"):
        items.serialize_item.side_effect = lambda item, *_, **__: item.item_id
        item2_id = api.item_api.create_item(
            context_factory(
                params={"tags": []},
                files={"content": read_asset("jpeg.jpg")},
                user=auth_user,
            )
        )

    assert item1_id > 0
    assert item2_id > 0
    assert item2_id == item1_id + 1


def test_trying_to_omit_content(context_factory, user_factory):
    with pytest.raises(errors.MissingRequiredFileError):
        api.item_api.create_item(
            context_factory(
                params={
                    "tags": ["tag1", "tag2"],
                },
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )


def test_trying_to_create_item_without_privileges(
    context_factory, user_factory
):
    with pytest.raises(errors.AuthError):
        api.item_api.create_item(
            context_factory(
                params="whatever",
                user=user_factory(rank=model.User.RANK_RESTRICTED),
            )
        )


def test_trying_to_create_tags_without_privileges(
    config_injector, context_factory, user_factory
):
    config_injector(
        {
            "privileges": {
                "items:create": model.User.RANK_REGULAR,
                "tags:create": model.User.RANK_ADMINISTRATOR,
            },
        }
    )
    with pytest.raises(errors.AuthError), patch(
        "pinako.func.items.update_item_content"
    ), patch("pinako.func.items.update_item_tags"):
        items.update_item_tags.return_value = ["new-tag"]
        api.item_api.create_item(
            context_factory(
                params={
                    "tags": ["tag1", "tag2"],
                },
                files={
                    "content": items.EMPTY_PIXEL,
                },
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )
