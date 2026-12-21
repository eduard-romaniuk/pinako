import pytest

from pinako import db, search
from pinako.func import cache, tags


@pytest.fixture(autouse=True)
def purge_cache(config_injector):
    config_injector({"tag_name_regex": "^[^\\s]+$"})
    cache.purge()


@pytest.mark.parametrize(
    "name,expected",
    [
        ("artist:foo", ("artist", "foo")),
        ("Series:foo", ("series", "foo")),
        ("char:foo", ("character", "foo")),
        ("character:foo", ("character", "foo")),
        ("meta:foo", ("meta", "foo")),
        ("general:foo", ("general", "foo")),
        ("foo", (None, "foo")),
        ("re:zero", (None, "re:zero")),
        ("artist:", (None, "artist:")),
    ],
)
def test_split_type_prefix(name, expected):
    assert tags.split_type_prefix(name) == expected


def test_switching_type_clears_category(tag_factory, tag_category_factory):
    default = tag_category_factory(name="default", default=True)
    db.session.add(default)
    tag = tag_factory()
    assert tag.category is not None
    tags.update_tag_type(tag, "artist")
    assert tag.type == "artist"
    assert tag.category is None
    tags.update_tag_type(tag, "general")
    assert tag.category == default


def test_invalid_type(tag_factory):
    tag = tag_factory()
    with pytest.raises(tags.InvalidTagTypeError):
        tags.update_tag_type(tag, "copyright")


def test_category_only_for_general_tags(tag_factory, tag_category_factory):
    db.session.add(tag_category_factory(name="clothing"))
    tag = tag_factory(type="artist")
    with pytest.raises(tags.InvalidTagCategoryError):
        tags.update_tag_category_name(tag, "clothing")


def test_creating_typed_tags_from_prefixed_names(tag_category_factory):
    db.session.add(tag_category_factory(name="default", default=True))
    existing, new = tags.get_or_create_tags_by_names(
        ["artist:somebody", "char:hero", "plain"]
    )
    assert existing == []
    by_name = {tag.names[0].name: tag for tag in new}
    assert by_name["somebody"].type == "artist"
    assert by_name["somebody"].category is None
    assert by_name["hero"].type == "character"
    assert by_name["plain"].type == "general"
    assert by_name["plain"].category.name == "default"


def test_prefix_finds_existing_tag(tag_factory):
    tag = tag_factory(names=["somebody"], type="artist")
    db.session.add(tag)
    db.session.flush()
    existing, new = tags.get_or_create_tags_by_names(["artist:somebody"])
    assert existing == [tag]
    assert new == []


def test_sort_tags_by_type(tag_factory, tag_category_factory):
    default = tag_category_factory(name="default", default=True)
    db.session.add(default)
    general = tag_factory(names=["a"], category=default)
    meta = tag_factory(names=["b"], type="meta")
    artist = tag_factory(names=["c"], type="artist")
    character = tag_factory(names=["d"], type="character")
    series = tag_factory(names=["e"], type="series")
    db.session.add_all([general, meta, artist, character, series])
    db.session.flush()
    assert tags.sort_tags([general, meta, artist, character, series]) == [
        artist,
        series,
        character,
        general,
        meta,
    ]


@pytest.fixture
def typed_items(item_factory, tag_factory):
    artist = tag_factory(names=["somebody"], type="artist")
    series = tag_factory(names=["show"], type="series")
    general = tag_factory(names=["somebody_else"])
    item1 = item_factory(id=1)
    item2 = item_factory(id=2)
    item3 = item_factory(id=3)
    item1.tags = [artist, series]
    item2.tags = [general]
    db.session.add_all([item1, item2, item3])
    db.session.flush()


@pytest.mark.parametrize(
    "query,expected",
    [
        ("artist:somebody", [1]),
        ("artist:somebody*", [1]),
        ("general:somebody*", [2]),
        ("series:show", [1]),
        ("char:show", []),
        ("-artist:somebody", [2, 3]),
        ("artist-count:0", [2, 3]),
        ("artist-count:1", [1]),
        ("general-count:1", [2]),
        ("character-count:0", [1, 2, 3]),
    ],
)
def test_item_search_by_tag_type(typed_items, query, expected):
    executor = search.Executor(search.configs.ItemSearchConfig())
    _count, items = executor.execute(query, offset=0, limit=100)
    assert sorted(item.item_id for item in items) == expected


@pytest.mark.parametrize(
    "query,expected",
    [
        ("type:artist", ["somebody"]),
        ("type:char", []),
        ("type:general", ["somebody_else"]),
        ("type:artist,series", ["show", "somebody"]),
    ],
)
def test_tag_search_by_type(typed_items, query, expected):
    executor = search.Executor(search.configs.TagSearchConfig())
    _count, results = executor.execute(query, offset=0, limit=100)
    assert sorted(tag.names[0].name for tag in results) == expected


def test_names_without_reading_prefixes(tag_factory, tag_category_factory):
    db.session.add(tag_category_factory(name="default", default=True))
    db.session.add(tag_factory(names=["hiro"], type="artist"))
    db.session.flush()
    existing, new = tags.get_or_create_tags_by_names(
        ["artist:hiro"], prefixes=False
    )
    assert existing == []
    assert [(t.names[0].name, t.type) for t in new] == [
        ("artist:hiro", "general")
    ]
    db.session.add_all(new)
    db.session.flush()
    found = tags.get_tags_by_names(["artist:hiro"], prefixes=False)
    assert found == new
