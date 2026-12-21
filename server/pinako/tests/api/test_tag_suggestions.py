import pytest

from pinako import api, db, errors, model


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {"privileges": {"tags:list": model.User.RANK_REGULAR}},
    )


@pytest.fixture
def suggest(user_factory, context_factory):
    def run(q, **params):
        return api.tag_api.get_tag_suggestions(
            context_factory(
                params={"q": q, "fields": "names", **params},
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )

    return run


def _names(result):
    return [r["names"][0] for r in result["results"]]


def _add(tag_factory, *tags):
    for names, kind in tags:
        db.session.add(tag_factory(names=names, type=kind))
    db.session.flush()


GENERAL = model.Tag.TYPE_GENERAL
ARTIST = model.Tag.TYPE_ARTIST


def test_ranks_tiers(suggest, tag_factory):
    _add(
        tag_factory,
        (["fr"], GENERAL),
        (["frieren"], GENERAL),
        (["sunset_frame"], GENERAL),
        (["leafroll"], GENERAL),
        (["fear_room"], GENERAL),
        (["unrelated"], GENERAL),
    )
    # exact, prefix, word start, substring, letters in order
    assert _names(suggest("fr")) == [
        "fr",
        "frieren",
        "sunset_frame",
        "leafroll",
        "fear_room",
    ]


def test_letters_in_order(suggest, tag_factory):
    _add(tag_factory, (["frieren"], GENERAL), (["nerf"], GENERAL))
    assert _names(suggest("frn")) == ["frieren"]


def test_typo(suggest, tag_factory):
    _add(tag_factory, (["frieren"], GENERAL), (["mountain"], GENERAL))
    assert _names(suggest("frieran")) == ["frieren"]
    assert _names(suggest("freiren")) == ["frieren"]


def test_typo_inside_longer_name(suggest, tag_factory):
    _add(tag_factory, (["sunset_patrol"], GENERAL))
    assert _names(suggest("patrel")) == ["sunset_patrol"]


def test_short_text_skips_loose_tiers(suggest, tag_factory):
    _add(tag_factory, (["ab"], GENERAL), (["xaxb"], GENERAL))
    assert _names(suggest("b")) == ["ab", "xaxb"]
    _add(tag_factory, (["yzq"], GENERAL))
    assert _names(suggest("q")) == ["yzq"]
    assert _names(suggest("zx")) == []


def test_alias_match(suggest, tag_factory):
    _add(tag_factory, (["frieren", "furiiren"], GENERAL))
    result = suggest("furi")
    assert _names(result) == ["frieren"]
    assert result["results"][0]["matchedName"] == "furiiren"


def test_one_result_per_tag_with_best_name(suggest, tag_factory):
    _add(tag_factory, (["aaa_cat", "cat"], GENERAL))
    result = suggest("cat")
    assert result["total"] == 1
    assert result["results"][0]["matchedName"] == "cat"


def test_usages_order_inside_tier(suggest, tag_factory, item_factory):
    rare = tag_factory(names=["cat_ears"])
    common = tag_factory(names=["cat_tail"])
    item1, item2 = item_factory(), item_factory()
    item1.tags = [common]
    item2.tags = [common, rare]
    db.session.add_all([rare, common, item1, item2])
    db.session.flush()
    assert _names(suggest("cat")) == ["cat_tail", "cat_ears"]


def test_type_filter_and_prefix(suggest, tag_factory):
    _add(tag_factory, (["frieren"], GENERAL), (["frieda"], ARTIST))
    assert _names(suggest("fri", type="artist")) == ["frieda"]
    assert _names(suggest("artist:fri")) == ["frieda"]


def test_spaces_mean_underscores(suggest, tag_factory):
    _add(tag_factory, (["sunset_patrol"], GENERAL))
    assert _names(suggest("sunset pat")) == ["sunset_patrol"]


def test_like_characters_are_literal(suggest, tag_factory):
    _add(tag_factory, (["100%"], GENERAL), (["1000"], GENERAL))
    assert _names(suggest("0%")) == ["100%"]
    assert _names(suggest("1_0")) == []


def test_paging(suggest, tag_factory):
    _add(tag_factory, (["cat_a"], GENERAL), (["cat_b"], GENERAL))
    result = suggest("cat", limit="1", offset="1")
    assert result["total"] == 2
    assert _names(result) == ["cat_b"]


def test_empty_text(suggest):
    assert suggest("  ")["results"] == []


def test_unknown_type(suggest):
    with pytest.raises(errors.InvalidParameterError):
        suggest("x", type="nope")


def test_without_privileges(user_factory, context_factory):
    with pytest.raises(errors.AuthError):
        api.tag_api.get_tag_suggestions(
            context_factory(
                params={"q": "x"},
                user=user_factory(rank=model.User.RANK_RESTRICTED),
            )
        )


def test_literal_text_keeps_the_prefix(suggest, tag_factory):
    _add(tag_factory, (["hiro"], ARTIST), (["artist:hiro"], GENERAL))
    assert _names(suggest("artist:hiro")) == ["hiro"]
    assert _names(suggest("artist:hiro", literal="1"))[0] == "artist:hiro"
