from unittest.mock import patch

import pytest

from pinako import db, model
from pinako.func import autotag, items
from pinako.func.autotag import Suggestion

TAGGER = model.ItemTag.SOURCE_TAGGER
SAUCENAO = model.ItemTag.SOURCE_SAUCENAO


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "tag_name_regex": r"^\S+$",
            "webhooks": [],
            "tag_category_name_regex": r"^[^\s%+#/]+$",
            "autotag": {
                "thresholds": {
                    "general": {"min": 0.35, "confirm": 0.6},
                    "character": {"min": 0.75, "confirm": 0.9},
                },
                "category_thresholds": {},
                "allow": [],
                "block": [],
                "aliases": {},
            },
            "saucenao": {
                "enabled": True,
                "api_key": "key",
                "min_similarity": 80,
                "confirm_similarity": 90,
            },
        }
    )


@pytest.fixture(autouse=True)
def no_builtin_map():
    with patch(
        "pinako.func.autotag._builtin_category_map",
        return_value={"skirt": "Clothing"},
    ):
        yield


@pytest.fixture
def item(item_factory, tag_category_factory):
    db.session.add(tag_category_factory(name="default", default=True))
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    return item


def _flags(item):
    by_name = {}
    flags = items.get_item_tag_flags(item)
    for tag in item.tags:
        by_name[tag.first_name] = flags[tag.tag_id]
    return by_name


def test_confident_unsure_and_weak_tags(item):
    result = autotag.apply_suggestions(
        item,
        [
            Suggestion("long_hair", model.Tag.TYPE_GENERAL, 0.95),
            Suggestion("smile", model.Tag.TYPE_GENERAL, 0.5),
            Suggestion("hat", model.Tag.TYPE_GENERAL, 0.2),
        ],
        TAGGER,
    )
    assert result["added"] == ["long_hair"]
    assert result["unconfirmed"] == ["smile"]
    flags = _flags(item)
    assert flags == {
        "long_hair": (TAGGER, True, 0.95),
        "smile": (TAGGER, False, 0.5),
    }


def test_characters_are_stricter(item):
    autotag.apply_suggestions(
        item,
        [
            Suggestion("miku", model.Tag.TYPE_CHARACTER, 0.8),
            Suggestion("rin", model.Tag.TYPE_CHARACTER, 0.6),
        ],
        TAGGER,
    )
    assert _flags(item) == {"miku": (TAGGER, False, 0.8)}
    assert item.tags[0].type == model.Tag.TYPE_CHARACTER
    assert item.tags[0].category is None


def test_new_general_tags_get_their_category(item):
    autotag.apply_suggestions(
        item, [Suggestion("skirt", model.Tag.TYPE_GENERAL, 0.9)], TAGGER
    )
    assert item.tags[0].category.name == "Clothing"
    # a second one reuses the category
    autotag.apply_suggestions(
        item, [Suggestion("Skirt", model.Tag.TYPE_GENERAL, 0.9)], TAGGER
    )
    assert (
        db.session.query(model.TagCategory)
        .filter(model.TagCategory.name == "Clothing")
        .count()
        == 1
    )


def test_existing_tags_keep_type_and_category(item, tag_factory):
    tag = tag_factory(names=["skirt"], type=model.Tag.TYPE_META)
    db.session.add(tag)
    db.session.flush()
    autotag.apply_suggestions(
        item, [Suggestion("skirt", model.Tag.TYPE_GENERAL, 0.9)], TAGGER
    )
    assert item.tags == [tag]
    assert tag.type == model.Tag.TYPE_META


def test_block_allow_and_aliases(item):
    from pinako import config

    config.config["autotag"]["block"] = ["Clothing", "hat"]
    config.config["autotag"]["aliases"] = {"1girl": "solo_female"}
    autotag.apply_suggestions(
        item,
        [
            Suggestion("skirt", model.Tag.TYPE_GENERAL, 0.9),
            Suggestion("hat", model.Tag.TYPE_GENERAL, 0.9),
            Suggestion("1girl", model.Tag.TYPE_GENERAL, 0.9),
            Suggestion("smile", model.Tag.TYPE_GENERAL, 0.9),
        ],
        TAGGER,
    )
    assert sorted(t.first_name for t in item.tags) == ["smile", "solo_female"]
    item.tags = []
    db.session.flush()
    config.config["autotag"]["block"] = []
    config.config["autotag"]["allow"] = ["smile"]
    autotag.apply_suggestions(
        item,
        [
            Suggestion("smile", model.Tag.TYPE_GENERAL, 0.9),
            Suggestion("hat", model.Tag.TYPE_GENERAL, 0.9),
        ],
        TAGGER,
    )
    assert [t.first_name for t in item.tags] == ["smile"]


def test_category_thresholds(item):
    from pinako import config

    config.config["autotag"]["category_thresholds"] = {
        "clothing": {"min": 0.7}
    }
    autotag.apply_suggestions(
        item,
        [
            Suggestion("skirt", model.Tag.TYPE_GENERAL, 0.65),
            Suggestion("smile", model.Tag.TYPE_GENERAL, 0.65),
        ],
        TAGGER,
    )
    assert [t.first_name for t in item.tags] == ["smile"]


def test_manual_tags_are_left_alone(item, tag_factory):
    tag = tag_factory(names=["smile"])
    db.session.add(tag)
    item.tags = [tag]
    db.session.flush()
    result = autotag.apply_suggestions(
        item, [Suggestion("smile", model.Tag.TYPE_GENERAL, 0.99)], TAGGER
    )
    assert not any(result.values())
    assert _flags(item) == {"smile": (model.ItemTag.SOURCE_MANUAL, True, None)}


def test_unconfirmed_tags_get_confirmed_by_a_sure_match(item):
    autotag.apply_suggestions(
        item, [Suggestion("smile", model.Tag.TYPE_GENERAL, 0.5)], TAGGER
    )
    result = autotag.apply_suggestions(
        item, [Suggestion("smile", model.Tag.TYPE_GENERAL, 0.95)], SAUCENAO
    )
    assert result["confirmed"] == ["smile"]
    assert _flags(item) == {"smile": (SAUCENAO, True, 0.95)}


def test_saucenao_thresholds(item):
    autotag.apply_suggestions(
        item,
        [
            Suggestion("hiro", model.Tag.TYPE_ARTIST, 0.93),
            Suggestion("smile", model.Tag.TYPE_GENERAL, 0.85),
            Suggestion("hat", model.Tag.TYPE_GENERAL, 0.7),
        ],
        SAUCENAO,
    )
    assert _flags(item) == {
        "hiro": (SAUCENAO, True, 0.93),
        "smile": (SAUCENAO, False, 0.85),
    }
    assert [t.type for t in item.tags if t.first_name == "hiro"] == [
        model.Tag.TYPE_ARTIST
    ]


def test_removed_auto_tags_are_remembered(item, tag_factory):
    manual = tag_factory(names=["manual_tag"])
    db.session.add(manual)
    item.tags = [manual]
    db.session.flush()
    autotag.apply_suggestions(
        item,
        [
            Suggestion("smile", model.Tag.TYPE_GENERAL, 0.5),
            Suggestion("hat", model.Tag.TYPE_GENERAL, 0.9),
        ],
        TAGGER,
    )
    db.session.flush()
    items.update_item_tags(item, ["hat"])
    db.session.flush()
    assert autotag.get_rejections(item) == {"smile"}
    # the manual tag isn't remembered as rejected
    result = autotag.apply_suggestions(
        item,
        [
            Suggestion("smile", model.Tag.TYPE_GENERAL, 0.99),
            Suggestion("manual_tag", model.Tag.TYPE_GENERAL, 0.99),
        ],
        TAGGER,
    )
    assert result["added"] == ["manual_tag"]


def test_queue_item(item, user_factory):
    from pinako import config

    user = user_factory()
    db.session.add(user)
    queued = autotag.queue_item(item, user)
    assert [j.kind for j in queued] == ["autotag", "saucenao"]
    # queueing again returns the waiting jobs
    assert autotag.queue_item(item, user) == queued
    config.config["saucenao"]["enabled"] = False
    db.session.query(model.Job).delete()
    queued = autotag.queue_item(item, user)
    assert [j.kind for j in queued] == ["autotag"]


def test_shipped_category_map():
    import json

    with open(autotag.CATEGORY_MAP_PATH, encoding="utf-8") as handle:
        data = json.load(handle)
    assert data["tags"]["long_hair"] == "Hair"
    assert data["tags"]["skirt"] == "Clothing"
    assert set(data["tags"].values()) <= set(data["categories"])


def test_new_categories_follow_the_map_order(item):
    with patch(
        "pinako.func.autotag._builtin_category_order",
        return_value=["hair", "clothing"],
    ), patch(
        "pinako.func.autotag._builtin_category_map",
        return_value={"skirt": "Clothing", "long_hair": "Hair"},
    ):
        autotag.apply_suggestions(
            item,
            [
                Suggestion("skirt", model.Tag.TYPE_GENERAL, 0.9),
                Suggestion("long_hair", model.Tag.TYPE_GENERAL, 0.9),
            ],
            TAGGER,
        )
    orders = {t.category.name: t.category.order for t in item.tags}
    assert orders == {"Hair": 100, "Clothing": 101}


@pytest.fixture
def fern(tag_factory):
    """fern implies frieren, which implies fantasy."""
    fantasy = tag_factory(names=["fantasy"])
    series = tag_factory(names=["frieren"], type=model.Tag.TYPE_SERIES)
    series.implications = [fantasy]
    fern = tag_factory(names=["fern"], type=model.Tag.TYPE_CHARACTER)
    fern.implications = [series]
    db.session.add_all([fantasy, series, fern])
    db.session.flush()
    return fern


def _suggest_fern(item, confidence):
    return autotag.apply_suggestions(
        item,
        [Suggestion("fern", model.Tag.TYPE_CHARACTER, confidence)],
        TAGGER,
    )


def test_implied_tags_come_along(item, fern):
    result = _suggest_fern(item, 0.95)
    assert result["added"] == ["fern", "frieren", "fantasy"]
    assert _flags(item) == {
        "fern": (TAGGER, True, 0.95),
        "frieren": (TAGGER, True, 0.95),
        "fantasy": (TAGGER, True, 0.95),
    }
    assert not any(_suggest_fern(item, 0.95).values())


def test_tags_implied_by_an_unsure_tag_are_unconfirmed(item, fern):
    result = _suggest_fern(item, 0.8)
    assert result["unconfirmed"] == ["fern", "frieren", "fantasy"]
    assert _flags(item)["frieren"] == (TAGGER, False, 0.8)
    # a sure match later confirms them all
    result = _suggest_fern(item, 0.95)
    assert result["confirmed"] == ["fern", "frieren", "fantasy"]
    assert _flags(item)["frieren"] == (TAGGER, True, 0.95)


def test_tags_already_on_the_item_bring_their_implied_tags(item, fern):
    item.tags = [fern]
    db.session.flush()
    result = _suggest_fern(item, 0.8)
    assert result["added"] == ["frieren", "fantasy"]
    assert _flags(item)["fern"] == (model.ItemTag.SOURCE_MANUAL, True, None)


def test_implied_tags_that_were_removed_stay_away(item, fern):
    _suggest_fern(item, 0.95)
    items.update_item_tags(item, ["fern"])
    db.session.flush()
    assert not any(_suggest_fern(item, 0.95).values())
    assert [t.first_name for t in item.tags] == ["fern"]


def test_blocked_implied_tags_are_not_added(item, fern):
    from pinako import config

    config.config["autotag"]["block"] = ["Frieren"]
    assert _suggest_fern(item, 0.95)["added"] == ["fern"]


def test_implication_loops_end(item, fern):
    fern.implications[0].implications = [fern]
    db.session.flush()
    assert _suggest_fern(item, 0.95)["added"] == ["fern", "frieren"]
