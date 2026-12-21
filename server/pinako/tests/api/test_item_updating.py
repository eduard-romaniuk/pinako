from datetime import datetime
from unittest.mock import patch

import pytest

from pinako import api, db, errors, model
from pinako.func import items, net, snapshots


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "privileges": {
                "items:edit:tags": model.User.RANK_REGULAR,
                "items:edit:content": model.User.RANK_REGULAR,
                "items:edit:source": model.User.RANK_REGULAR,
                "items:edit:notes": model.User.RANK_REGULAR,
                "items:edit:thumbnail": model.User.RANK_REGULAR,
                "items:edit:colors": model.User.RANK_REGULAR,
                "items:edit:description": model.User.RANK_REGULAR,
                "items:edit:name": model.User.RANK_REGULAR,
                "tags:create": model.User.RANK_MODERATOR,
            },
            "allow_broken_uploads": False,
        }
    )


def test_item_updating(
    context_factory, item_factory, user_factory, fake_datetime
):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    item = item_factory()
    db.session.add(item)
    db.session.flush()

    with patch("pinako.func.items.create_item"), patch(
        "pinako.func.items.update_item_tags"
    ), patch("pinako.func.items.update_item_content"), patch(
        "pinako.func.items.update_item_thumbnail"
    ), patch(
        "pinako.func.items.update_item_sources"
    ), patch(
        "pinako.func.items.update_item_description"
    ), patch(
        "pinako.func.items.update_item_name"
    ), patch(
        "pinako.func.items.update_item_notes"
    ), patch(
        "pinako.func.items.serialize_item"
    ), patch(
        "pinako.func.snapshots.modify"
    ), fake_datetime(
        "1997-01-01"
    ):
        items.serialize_item.return_value = "serialized item"

        result = api.item_api.update_item(
            context_factory(
                params={
                    "version": 1,
                    "tags": ["tag1", "tag2"],
                    "sources": ["source"],
                    "description": "my notes",
                    "name": "Rem",
                    "notes": ["note1", "note2"],
                },
                files={
                    "content": "item-content",
                    "thumbnail": "item-thumbnail",
                },
                user=auth_user,
            ),
            {"item_id": item.item_id},
        )

        assert result == "serialized item"
        items.create_item.assert_not_called()
        items.update_item_tags.assert_called_once_with(
            item, ["tag1", "tag2"], prefixes=False
        )
        items.update_item_content.assert_called_once_with(item, "item-content")
        items.update_item_thumbnail.assert_called_once_with(
            item, "item-thumbnail"
        )
        items.update_item_sources.assert_called_once_with(item, ["source"])
        items.update_item_description.assert_called_once_with(item, "my notes")
        items.update_item_name.assert_called_once_with(item, "Rem")
        items.update_item_notes.assert_called_once_with(
            item, ["note1", "note2"]
        )
        items.serialize_item.assert_called_once_with(
            item, auth_user, options=[]
        )
        snapshots.modify.assert_called_once_with(item, auth_user)
        assert item.last_edit_time == datetime(1997, 1, 1)


def test_uploading_from_url_saves_source(
    context_factory, item_factory, user_factory
):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    with patch("pinako.func.net.download"), patch(
        "pinako.func.items.serialize_item"
    ), patch("pinako.func.items.update_item_content"), patch(
        "pinako.func.items.update_item_sources"
    ), patch(
        "pinako.func.snapshots.modify"
    ):
        net.download.return_value = b"content"
        api.item_api.update_item(
            context_factory(
                params={"contentUrl": "example.com", "version": 1},
                user=user_factory(rank=model.User.RANK_REGULAR),
            ),
            {"item_id": item.item_id},
        )
        net.download.assert_called_once_with("example.com")
        items.update_item_content.assert_called_once_with(item, b"content")
        items.update_item_sources.assert_called_once_with(item, ["example.com"])


def test_uploading_from_url_with_source_specified(
    context_factory, item_factory, user_factory
):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    with patch("pinako.func.net.download"), patch(
        "pinako.func.items.serialize_item"
    ), patch("pinako.func.items.update_item_content"), patch(
        "pinako.func.items.update_item_sources"
    ), patch(
        "pinako.func.snapshots.modify"
    ):
        net.download.return_value = b"content"
        api.item_api.update_item(
            context_factory(
                params={
                    "contentUrl": "example.com",
                    "sources": ["example2.com"],
                    "version": 1,
                },
                user=user_factory(rank=model.User.RANK_REGULAR),
            ),
            {"item_id": item.item_id},
        )
        net.download.assert_called_once_with("example.com")
        items.update_item_content.assert_called_once_with(item, b"content")
        items.update_item_sources.assert_called_once_with(item, ["example2.com"])


def test_trying_to_update_non_existing(context_factory, user_factory):
    with pytest.raises(items.ItemNotFoundError):
        api.item_api.update_item(
            context_factory(
                params="whatever",
                user=user_factory(rank=model.User.RANK_REGULAR),
            ),
            {"item_id": 1},
        )


@pytest.mark.parametrize(
    "files,params",
    [
        ({}, {"tags": "..."}),
        ({}, {"sources": ["..."]}),
        ({}, {"description": "..."}),
        ({}, {"name": "..."}),
        ({}, {"notes": "..."}),
        ({"content": "..."}, {}),
        ({"thumbnail": "..."}, {}),
        ({}, {"thumbnailCrop": None}),
        ({}, {"primaryColors": []}),
    ],
)
def test_trying_to_update_field_without_privileges(
    context_factory, item_factory, user_factory, files, params
):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    with pytest.raises(errors.AuthError):
        api.item_api.update_item(
            context_factory(
                params={**params, **{"version": 1}},
                files=files,
                user=user_factory(rank=model.User.RANK_RESTRICTED),
            ),
            {"item_id": item.item_id},
        )


def test_trying_to_create_tags_without_privileges(
    context_factory, item_factory, user_factory
):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    with pytest.raises(errors.AuthError), patch(
        "pinako.func.items.update_item_tags"
    ):
        items.update_item_tags.return_value = ["new-tag"]
        api.item_api.update_item(
            context_factory(
                params={"tags": ["tag1", "tag2"], "version": 1},
                user=user_factory(rank=model.User.RANK_REGULAR),
            ),
            {"item_id": item.item_id},
        )


def test_updating_thumbnail_crop(context_factory, item_factory, user_factory):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    crop = {"x": 0.1, "y": 0.25, "size": 0.5}
    with patch("pinako.func.items.serialize_item"), patch(
        "pinako.func.snapshots.modify"
    ):
        api.item_api.update_item(
            context_factory(
                params={"version": 1, "thumbnailCrop": crop},
                user=user_factory(rank=model.User.RANK_REGULAR),
            ),
            {"item_id": item.item_id},
        )
    assert item.thumbnail_crop == crop


def test_resetting_thumbnail_with_empty_file(
    context_factory, item_factory, user_factory
):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    with patch("pinako.func.items.serialize_item"), patch(
        "pinako.func.items.update_item_thumbnail"
    ), patch("pinako.func.snapshots.modify"):
        api.item_api.update_item(
            context_factory(
                params={"version": 1},
                files={"thumbnail": b""},
                user=user_factory(rank=model.User.RANK_REGULAR),
            ),
            {"item_id": item.item_id},
        )
        items.update_item_thumbnail.assert_called_once_with(item, b"")


def test_updating_primary_colors(context_factory, item_factory, user_factory):
    item = item_factory()
    item.colors = [
        model.ItemColor(
            rank=0, color="#d32f2f", lab_l=1, lab_a=2, lab_b=3, ratio=0.9
        ),
        model.ItemColor(
            rank=1, color="#1e64c8", lab_l=1, lab_a=2, lab_b=3, ratio=0.1
        ),
    ]
    db.session.add(item)
    db.session.flush()
    with patch("pinako.func.items.serialize_item"), patch(
        "pinako.func.snapshots.modify"
    ):
        api.item_api.update_item(
            context_factory(
                params={"version": 1, "primaryColors": ["#1e64c8"]},
                user=user_factory(rank=model.User.RANK_REGULAR),
            ),
            {"item_id": item.item_id},
        )
    assert [c.primary for c in item.colors] == [False, True]
