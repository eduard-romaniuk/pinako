from datetime import datetime

import pytest

from pinako import api, db, errors, model


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector({"privileges": {"items:list": model.User.RANK_REGULAR}})


def _sources(item, *texts):
    item.sources = [
        model.ItemSource(position=i, text=text) for i, text in enumerate(texts)
    ]


def test_listing_sites(user_factory, item_factory, context_factory):
    item1, item2, item3, trashed = (item_factory() for _ in range(4))
    _sources(item1, "https://pixiv.net/1", "https://x.com/a/1")
    _sources(item2, "https://pixiv.net/2", "https://i.pximg.net/2.png")
    _sources(item3, "Artbook", "https://i.imgur.com/a.png")
    _sources(trashed, "https://x.com/b/2")
    trashed.trashed_time = datetime.utcnow()
    db.session.add_all([item1, item2, item3, trashed])
    db.session.flush()
    result = api.item_api.get_source_sites(
        context_factory(user=user_factory(rank=model.User.RANK_REGULAR))
    )
    assert result == {
        "results": [
            {"site": "pixiv", "name": "Pixiv", "count": 2},
            {"site": "i.imgur.com", "name": "i.imgur.com", "count": 1},
            {"site": "other", "name": "Other", "count": 1},
            {"site": "x", "name": "X", "count": 1},
        ]
    }


def test_listing_sites_when_there_are_none(user_factory, context_factory):
    result = api.item_api.get_source_sites(
        context_factory(user=user_factory(rank=model.User.RANK_REGULAR))
    )
    assert result == {"results": []}


def test_trying_to_list_sites_without_privileges(
    user_factory, context_factory
):
    with pytest.raises(errors.AuthError):
        api.item_api.get_source_sites(
            context_factory(user=user_factory(rank=model.User.RANK_RESTRICTED))
        )
