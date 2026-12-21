from unittest.mock import patch

import pytest

from pinako import api, db, errors, model
from pinako.func import snapshots, tags


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "privileges": {
                "tags:create": model.User.RANK_REGULAR,
                "tags:edit:names": model.User.RANK_REGULAR,
                "tags:edit:category": model.User.RANK_REGULAR,
                "tags:edit:description": model.User.RANK_REGULAR,
                "tags:edit:links": model.User.RANK_REGULAR,
                "tags:edit:suggestions": model.User.RANK_REGULAR,
                "tags:edit:implications": model.User.RANK_REGULAR,
            },
        }
    )


def test_simple_updating(user_factory, tag_factory, context_factory):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    tag = tag_factory(names=["tag1", "tag2"])
    db.session.add(tag)
    db.session.commit()
    with patch("pinako.func.tags.create_tag"), patch(
        "pinako.func.tags.get_or_create_tags_by_names"
    ), patch("pinako.func.tags.update_tag_names"), patch(
        "pinako.func.tags.update_tag_category_name"
    ), patch(
        "pinako.func.tags.update_tag_description"
    ), patch(
        "pinako.func.tags.update_tag_suggestions"
    ), patch(
        "pinako.func.tags.update_tag_implications"
    ), patch(
        "pinako.func.tags.serialize_tag"
    ), patch(
        "pinako.func.snapshots.modify"
    ):
        tags.get_or_create_tags_by_names.return_value = ([], [])
        tags.serialize_tag.return_value = "serialized tag"
        result = api.tag_api.update_tag(
            context_factory(
                params={
                    "version": 1,
                    "names": ["tag3"],
                    "category": "character",
                    "description": "desc",
                    "suggestions": ["sug1", "sug2"],
                    "implications": ["imp1", "imp2"],
                },
                user=auth_user,
            ),
            {"tag_name": "tag1"},
        )
        assert result == "serialized tag"
        tags.create_tag.assert_not_called()
        tags.update_tag_names.assert_called_once_with(tag, ["tag3"])
        tags.update_tag_category_name.assert_called_once_with(tag, "character")
        tags.update_tag_description.assert_called_once_with(tag, "desc")
        tags.update_tag_suggestions.assert_called_once_with(
            tag, ["sug1", "sug2"]
        )
        tags.update_tag_implications.assert_called_once_with(
            tag, ["imp1", "imp2"]
        )
        tags.serialize_tag.assert_called_once_with(
            tag, options=[], auth_user=auth_user
        )
        snapshots.modify.assert_called_once_with(tag, auth_user)


@pytest.mark.parametrize(
    "field",
    [
        "names",
        "category",
        "description",
        "implications",
        "suggestions",
    ],
)
def test_omitting_optional_field(
    user_factory, tag_factory, context_factory, field
):
    db.session.add(tag_factory(names=["tag"]))
    db.session.commit()
    params = {
        "names": ["tag1", "tag2"],
        "category": "meta",
        "description": "desc",
        "suggestions": [],
        "implications": [],
    }
    del params[field]
    with patch("pinako.func.tags.create_tag"), patch(
        "pinako.func.tags.update_tag_names"
    ), patch("pinako.func.tags.update_tag_category_name"), patch(
        "pinako.func.tags.serialize_tag"
    ):
        api.tag_api.update_tag(
            context_factory(
                params={**params, **{"version": 1}},
                user=user_factory(rank=model.User.RANK_REGULAR),
            ),
            {"tag_name": "tag"},
        )


def test_trying_to_update_non_existing(user_factory, context_factory):
    with pytest.raises(tags.TagNotFoundError):
        api.tag_api.update_tag(
            context_factory(
                params={"names": ["dummy"]},
                user=user_factory(rank=model.User.RANK_REGULAR),
            ),
            {"tag_name": "tag1"},
        )


@pytest.mark.parametrize(
    "params",
    [
        {"names": "whatever"},
        {"category": "whatever"},
        {"suggestions": ["whatever"]},
        {"implications": ["whatever"]},
    ],
)
def test_trying_to_update_without_privileges(
    user_factory, tag_factory, context_factory, params
):
    db.session.add(tag_factory(names=["tag"]))
    db.session.commit()
    with pytest.raises(errors.AuthError):
        api.tag_api.update_tag(
            context_factory(
                params={**params, **{"version": 1}},
                user=user_factory(rank=model.User.RANK_RESTRICTED),
            ),
            {"tag_name": "tag"},
        )


@pytest.mark.parametrize("type", ["suggestions", "implications"])
def test_trying_to_create_tags_without_privileges(
    config_injector, context_factory, tag_factory, user_factory, type
):
    tag = tag_factory(names=["tag"])
    db.session.add(tag)
    db.session.commit()
    config_injector(
        {
            "privileges": {
                "tags:create": model.User.RANK_ADMINISTRATOR,
                "tags:edit:suggestions": model.User.RANK_REGULAR,
                "tags:edit:implications": model.User.RANK_REGULAR,
            }
        }
    )
    with patch("pinako.func.tags.get_or_create_tags_by_names"):
        tags.get_or_create_tags_by_names.return_value = ([], ["new-tag"])
        with pytest.raises(errors.AuthError):
            api.tag_api.update_tag(
                context_factory(
                    params={type: ["tag1", "tag2"], "version": 1},
                    user=user_factory(rank=model.User.RANK_REGULAR),
                ),
                {"tag_name": "tag"},
            )


def test_updating_links(user_factory, tag_factory, context_factory):
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    tag = tag_factory(names=["artist1"], type=model.Tag.TYPE_ARTIST)
    db.session.add(tag)
    db.session.commit()
    result = api.tag_api.update_tag(
        context_factory(
            params={
                "version": 1,
                "links": ["https://pixiv.net/u/1", "https://x.com/a"],
            },
            user=auth_user,
        ),
        {"tag_name": "artist1"},
    )
    assert result["links"] == ["https://pixiv.net/u/1", "https://x.com/a"]
    assert [link.url for link in tag.links] == result["links"]


def test_updating_links_without_privileges(
    user_factory, tag_factory, context_factory
):
    tag = tag_factory(names=["artist1"], type=model.Tag.TYPE_ARTIST)
    db.session.add(tag)
    db.session.commit()
    with pytest.raises(errors.AuthError):
        api.tag_api.update_tag(
            context_factory(
                params={"version": 1, "links": ["https://x.com/a"]},
                user=user_factory(rank=model.User.RANK_RESTRICTED),
            ),
            {"tag_name": "artist1"},
        )
