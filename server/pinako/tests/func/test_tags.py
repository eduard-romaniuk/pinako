from datetime import datetime
from unittest.mock import patch

import pytest

from pinako import db, model
from pinako.func import cache, tag_categories, tags


@pytest.fixture(autouse=True)
def purge_cache():
    cache.purge()


def _assert_tag_siblings(result, expected_names_and_occurrences):
    actual_names_and_occurences = [
        (tag.names[0].name, occurrences) for tag, occurrences in result
    ]
    assert actual_names_and_occurences == expected_names_and_occurrences


@pytest.mark.parametrize(
    "input,expected_tag_names",
    [
        (
            [("a", "a", True), ("b", "b", False), ("c", "c", False)],
            list("bca"),
        ),
        (
            [("c", "a", True), ("b", "b", False), ("a", "c", False)],
            list("bac"),
        ),
        (
            [("a", "c", True), ("b", "b", False), ("c", "a", False)],
            list("cba"),
        ),
        (
            [("a", "c", False), ("b", "b", False), ("c", "a", True)],
            list("bac"),
        ),
    ],
)
def test_sort_tags(
    input, expected_tag_names, tag_factory, tag_category_factory
):
    db_tags = []
    for tag in input:
        tag_name, category_name, category_is_default = tag
        db_tags.append(
            tag_factory(
                names=[tag_name],
                category=tag_category_factory(
                    name=category_name, default=category_is_default
                ),
            )
        )
    db.session.add_all(db_tags)
    db.session.flush()
    actual_tag_names = [tag.names[0].name for tag in tags.sort_tags(db_tags)]
    assert actual_tag_names == expected_tag_names


def test_serialize_tag_when_empty():
    assert tags.serialize_tag(None, None) is None


def test_serialize_tag(item_factory, tag_factory, tag_category_factory):
    cat = tag_category_factory(name="cat")
    tag = tag_factory(names=["tag1", "tag2"], category=cat)
    # tag.tag_id = 1
    tag.description = "description"
    tag.suggestions = [
        tag_factory(names=["sug1"], category=cat),
        tag_factory(names=["sug2"], category=cat),
    ]
    tag.implications = [
        tag_factory(names=["impl1"], category=cat),
        tag_factory(names=["impl2"], category=cat),
    ]
    tag.last_edit_time = datetime(1998, 1, 1)
    tags.update_tag_links(tag, ["https://pixiv.net/u/1", "https://x.com/a"])

    item1 = item_factory()
    item1.tags = [tag]
    item2 = item_factory()
    item2.tags = [tag]
    db.session.add_all([tag, item1, item2])
    db.session.flush()

    result = tags.serialize_tag(tag)
    result["suggestions"].sort(key=lambda relation: relation["names"][0])
    result["implications"].sort(key=lambda relation: relation["names"][0])
    assert result == {
        "names": ["tag1", "tag2"],
        "version": 1,
        "type": "general",
        "category": "cat",
        "creationTime": datetime(1996, 1, 1, 0, 0),
        "lastEditTime": datetime(1998, 1, 1, 0, 0),
        "description": "description",
        "suggestions": [
            {
                "names": ["sug1"],
                "type": "general",
                "category": "cat",
                "usages": 0,
            },
            {
                "names": ["sug2"],
                "type": "general",
                "category": "cat",
                "usages": 0,
            },
        ],
        "implications": [
            {
                "names": ["impl1"],
                "type": "general",
                "category": "cat",
                "usages": 0,
            },
            {
                "names": ["impl2"],
                "type": "general",
                "category": "cat",
                "usages": 0,
            },
        ],
        "usages": 2,
        "links": ["https://pixiv.net/u/1", "https://x.com/a"],
    }


def test_serialize_tag_leaves_out_cover_items_by_default(tag_factory):
    tag = tag_factory(names=["tag"])
    db.session.add(tag)
    db.session.flush()
    assert "coverItems" not in tags.serialize_tag(tag)


def test_serialize_tag_cover_items(
    config_injector, item_factory, tag_factory, user_factory
):
    config_injector({"privileges": {"items:list": model.User.RANK_REGULAR}})
    tag = tag_factory(names=["artist"])
    other = tag_factory(names=["other"])
    tagged = []
    for i in range(5):
        item = item_factory()
        item.tags = [tag]
        tagged.append(item)
    tagged[4].trashed_time = datetime(1999, 1, 1)
    tagged[3].colors = [
        model.ItemColor(
            rank=0, color="#d32f2f", lab_l=1, lab_a=2, lab_b=3, ratio=0.6
        )
    ]
    untagged = item_factory()
    untagged.tags = [other]
    db.session.add_all(tagged + [untagged])
    db.session.flush()
    with patch("pinako.func.items.get_item_thumbnail_url"), patch(
        "pinako.func.files.has"
    ):
        from pinako.func import items

        items.get_item_thumbnail_url.side_effect = lambda item: (
            "thumb/%d" % item.item_id
        )
        result = tags.serialize_tag(
            tag,
            ["coverItems"],
            auth_user=user_factory(rank=model.User.RANK_REGULAR),
        )
    # newest first, the trashed one left out
    assert result["coverItems"] == [
        {
            "id": item.item_id,
            "thumbnailUrl": "thumb/%d" % item.item_id,
            "dominantColor": "#d32f2f" if item is tagged[3] else None,
        }
        for item in [tagged[3], tagged[2], tagged[1]]
    ]


def test_serialize_tag_cover_items_without_privilege(
    config_injector, item_factory, tag_factory, user_factory
):
    config_injector({"privileges": {"items:list": model.User.RANK_REGULAR}})
    tag = tag_factory(names=["artist"])
    item = item_factory()
    item.tags = [tag]
    db.session.add(item)
    db.session.flush()
    result = tags.serialize_tag(
        tag,
        ["coverItems"],
        auth_user=user_factory(rank=model.User.RANK_RESTRICTED),
    )
    assert result == {"coverItems": []}


@pytest.mark.parametrize(
    "name_to_search,expected_to_find",
    [
        ("name", True),
        ("NAME", True),
        ("alias", True),
        ("ALIAS", True),
        ("-", False),
    ],
)
def test_try_get_tag_by_name(name_to_search, expected_to_find, tag_factory):
    tag = tag_factory(names=["name", "ALIAS"])
    db.session.add(tag)
    db.session.flush()
    if expected_to_find:
        assert tags.try_get_tag_by_name(name_to_search) == tag
    else:
        assert tags.try_get_tag_by_name(name_to_search) is None


@pytest.mark.parametrize(
    "name_to_search,expected_to_find",
    [
        ("name", True),
        ("NAME", True),
        ("alias", True),
        ("ALIAS", True),
        ("-", False),
    ],
)
def test_get_tag_by_name(name_to_search, expected_to_find, tag_factory):
    tag = tag_factory(names=["name", "ALIAS"])
    db.session.add(tag)
    db.session.flush()
    if expected_to_find:
        assert tags.get_tag_by_name(name_to_search) == tag
    else:
        with pytest.raises(tags.TagNotFoundError):
            tags.get_tag_by_name(name_to_search)


@pytest.mark.parametrize(
    "names,expected_indexes",
    [
        ([], []),
        (["name1"], [0]),
        (["NAME1"], [0]),
        (["alias1"], [0]),
        (["ALIAS1"], [0]),
        (["name2"], [1]),
        (["name1", "name1"], [0]),
        (["name1", "NAME1"], [0]),
        (["name1", "alias1"], [0]),
        (["name1", "alias2"], [0, 1]),
        (["NAME1", "alias2"], [0, 1]),
        (["name1", "ALIAS2"], [0, 1]),
        (["name2", "alias1"], [0, 1]),
    ],
)
def test_get_tag_by_names(names, expected_indexes, tag_factory):
    input_tags = [
        tag_factory(names=["name1", "ALIAS1"]),
        tag_factory(names=["name2", "ALIAS2"]),
    ]
    db.session.add_all(input_tags)
    db.session.flush()
    expected_ids = [input_tags[i].tag_id for i in expected_indexes]
    actual_ids = [tag.tag_id for tag in tags.get_tags_by_names(names)]
    assert actual_ids == expected_ids


@pytest.mark.parametrize(
    "names,expected_indexes,expected_created_names",
    [
        ([], [], []),
        (["name1"], [0], []),
        (["NAME1"], [0], []),
        (["alias1"], [0], []),
        (["ALIAS1"], [0], []),
        (["name2"], [1], []),
        (["name1", "name1"], [0], []),
        (["name1", "NAME1"], [0], []),
        (["name1", "alias1"], [0], []),
        (["name1", "alias2"], [0, 1], []),
        (["NAME1", "alias2"], [0, 1], []),
        (["name1", "ALIAS2"], [0, 1], []),
        (["name2", "alias1"], [0, 1], []),
        (["new"], [], ["new"]),
        (["new", "name1"], [0], ["new"]),
        (["new", "NAME1"], [0], ["new"]),
        (["new", "alias1"], [0], ["new"]),
        (["new", "ALIAS1"], [0], ["new"]),
        (["new", "name2"], [1], ["new"]),
        (["new", "name1", "name1"], [0], ["new"]),
        (["new", "name1", "NAME1"], [0], ["new"]),
        (["new", "name1", "alias1"], [0], ["new"]),
        (["new", "name1", "alias2"], [0, 1], ["new"]),
        (["new", "NAME1", "alias2"], [0, 1], ["new"]),
        (["new", "name1", "ALIAS2"], [0, 1], ["new"]),
        (["new", "name2", "alias1"], [0, 1], ["new"]),
        (["new", "new"], [], ["new"]),
        (["new", "NEW"], [], ["new"]),
        (["new", "new2"], [], ["new", "new2"]),
    ],
)
def test_get_or_create_tags_by_names(
    names,
    expected_indexes,
    expected_created_names,
    tag_factory,
    tag_category_factory,
    config_injector,
):
    config_injector({"tag_name_regex": ".*"})
    category = tag_category_factory()
    input_tags = [
        tag_factory(names=["name1", "ALIAS1"], category=category),
        tag_factory(names=["name2", "ALIAS2"], category=category),
    ]
    db.session.add_all(input_tags)
    db.session.flush()
    result = tags.get_or_create_tags_by_names(names)
    expected_ids = [input_tags[i].tag_id for i in expected_indexes]
    actual_ids = [tag.tag_id for tag in result[0]]
    actual_created_names = [tag.names[0].name for tag in result[1]]
    assert actual_ids == expected_ids
    assert actual_created_names == expected_created_names


def test_get_tag_siblings_for_unused(tag_factory):
    tag = tag_factory(names=["tag"])
    db.session.add(tag)
    db.session.flush()
    _assert_tag_siblings(tags.get_tag_siblings(tag), [])


def test_get_tag_siblings_for_used_alone(tag_factory, item_factory):
    tag = tag_factory(names=["tag"])
    item = item_factory()
    item.tags = [tag]
    db.session.add_all([item, tag])
    db.session.flush()
    _assert_tag_siblings(tags.get_tag_siblings(tag), [])


def test_get_tag_siblings_for_used_with_others(tag_factory, item_factory):
    tag1 = tag_factory(names=["t1"])
    tag2 = tag_factory(names=["t2"])
    item = item_factory()
    item.tags = [tag1, tag2]
    db.session.add_all([item, tag1, tag2])
    db.session.flush()
    _assert_tag_siblings(tags.get_tag_siblings(tag1), [("t2", 1)])
    _assert_tag_siblings(tags.get_tag_siblings(tag2), [("t1", 1)])


def test_get_tag_siblings_used_for_multiple_others(tag_factory, item_factory):
    tag1 = tag_factory(names=["t1"])
    tag2 = tag_factory(names=["t2"])
    tag3 = tag_factory(names=["t3"])
    item1 = item_factory()
    item2 = item_factory()
    item3 = item_factory()
    item4 = item_factory()
    item1.tags = [tag1, tag2, tag3]
    item2.tags = [tag1, tag3]
    item3.tags = [tag2]
    item4.tags = [tag2]
    db.session.add_all([item1, item2, item3, item4, tag1, tag2, tag3])
    db.session.flush()
    _assert_tag_siblings(tags.get_tag_siblings(tag1), [("t3", 2), ("t2", 1)])
    _assert_tag_siblings(tags.get_tag_siblings(tag2), [("t1", 1), ("t3", 1)])
    # even though tag2 is used more widely, tag1 is more relevant to tag3
    _assert_tag_siblings(tags.get_tag_siblings(tag3), [("t1", 2), ("t2", 1)])


def test_delete(tag_factory):
    tag = tag_factory(names=["tag"])
    tag.suggestions = [tag_factory(names=["sug"])]
    tag.implications = [tag_factory(names=["imp"])]
    db.session.add(tag)
    db.session.flush()
    assert db.session.query(model.Tag).count() == 3
    tags.delete(tag)
    db.session.flush()
    assert db.session.query(model.Tag).count() == 2


def test_merge_tags_deletes_source_tag(tag_factory):
    source_tag = tag_factory(names=["source"])
    target_tag = tag_factory(names=["target"])
    db.session.add_all([source_tag, target_tag])
    db.session.flush()
    tags.merge_tags(source_tag, target_tag)
    db.session.flush()
    assert db.session.query(model.Tag).all() == [target_tag]


def test_merge_tags_keeps_source_names_as_aliases(tag_factory):
    source_tag = tag_factory(names=["source", "source_alias"])
    target_tag = tag_factory(names=["target", "target_alias"])
    db.session.add_all([source_tag, target_tag])
    db.session.commit()
    tags.merge_tags(source_tag, target_tag)
    db.session.commit()
    assert [name.name for name in target_tag.names] == [
        "target",
        "target_alias",
        "source",
        "source_alias",
    ]
    assert target_tag.first_name == "target"
    assert tags.get_tag_by_name("source_alias") is target_tag
    assert db.session.query(model.TagName).count() == 4


def test_merge_tags_with_itself(tag_factory):
    source_tag = tag_factory(names=["source"])
    db.session.add(source_tag)
    db.session.flush()
    with pytest.raises(tags.InvalidTagRelationError):
        tags.merge_tags(source_tag, source_tag)


def test_merge_tags_moves_usages(tag_factory, item_factory):
    source_tag = tag_factory(names=["source"])
    target_tag = tag_factory(names=["target"])
    item = item_factory()
    item.tags = [source_tag]
    db.session.add_all([source_tag, target_tag, item])
    db.session.commit()
    assert source_tag.item_count == 1
    assert target_tag.item_count == 0
    tags.merge_tags(source_tag, target_tag)
    db.session.commit()
    assert tags.get_tag_by_name("source") is target_tag
    assert tags.get_tag_by_name("target").item_count == 1


def test_merge_tags_doesnt_duplicate_usages(tag_factory, item_factory):
    source_tag = tag_factory(names=["source"])
    target_tag = tag_factory(names=["target"])
    item = item_factory()
    item.tags = [source_tag, target_tag]
    db.session.add_all([source_tag, target_tag, item])
    db.session.flush()
    assert source_tag.item_count == 1
    assert target_tag.item_count == 1
    tags.merge_tags(source_tag, target_tag)
    db.session.flush()
    assert tags.get_tag_by_name("source") is target_tag
    assert tags.get_tag_by_name("target").item_count == 1


def test_merge_tags_moves_child_relations(tag_factory):
    source_tag = tag_factory(names=["source"])
    target_tag = tag_factory(names=["target"])
    related_tag = tag_factory()
    source_tag.suggestions = [related_tag]
    source_tag.implications = [related_tag]
    db.session.add_all([source_tag, target_tag, related_tag])
    db.session.commit()
    assert source_tag.suggestion_count == 1
    assert source_tag.implication_count == 1
    assert target_tag.suggestion_count == 0
    assert target_tag.implication_count == 0
    tags.merge_tags(source_tag, target_tag)
    db.session.commit()
    assert tags.get_tag_by_name("source") is target_tag
    assert tags.get_tag_by_name("target").suggestion_count == 1
    assert tags.get_tag_by_name("target").implication_count == 1


def test_merge_tags_doesnt_duplicate_child_relations(tag_factory):
    source_tag = tag_factory(names=["source"])
    target_tag = tag_factory(names=["target"])
    related_tag = tag_factory()
    source_tag.suggestions = [related_tag]
    source_tag.implications = [related_tag]
    target_tag.suggestions = [related_tag]
    target_tag.implications = [related_tag]
    db.session.add_all([source_tag, target_tag, related_tag])
    db.session.commit()
    assert source_tag.suggestion_count == 1
    assert source_tag.implication_count == 1
    assert target_tag.suggestion_count == 1
    assert target_tag.implication_count == 1
    tags.merge_tags(source_tag, target_tag)
    db.session.commit()
    assert tags.get_tag_by_name("source") is target_tag
    assert tags.get_tag_by_name("target").suggestion_count == 1
    assert tags.get_tag_by_name("target").implication_count == 1


def test_merge_tags_moves_parent_relations(tag_factory):
    source_tag = tag_factory(names=["source"])
    target_tag = tag_factory(names=["target"])
    related_tag = tag_factory(names=["related"])
    related_tag.suggestions = [related_tag]
    related_tag.implications = [related_tag]
    db.session.add_all([source_tag, target_tag, related_tag])
    db.session.commit()
    assert source_tag.suggestion_count == 0
    assert source_tag.implication_count == 0
    assert target_tag.suggestion_count == 0
    assert target_tag.implication_count == 0
    tags.merge_tags(source_tag, target_tag)
    db.session.commit()
    assert tags.get_tag_by_name("source") is target_tag
    assert tags.get_tag_by_name("related").suggestion_count == 1
    assert tags.get_tag_by_name("related").suggestion_count == 1
    assert tags.get_tag_by_name("target").suggestion_count == 0
    assert tags.get_tag_by_name("target").implication_count == 0


def test_merge_tags_doesnt_create_relation_loop_for_children(tag_factory):
    source_tag = tag_factory(names=["source"])
    target_tag = tag_factory(names=["target"])
    source_tag.suggestions = [target_tag]
    source_tag.implications = [target_tag]
    db.session.add_all([source_tag, target_tag])
    db.session.commit()
    assert source_tag.suggestion_count == 1
    assert source_tag.implication_count == 1
    assert target_tag.suggestion_count == 0
    assert target_tag.implication_count == 0
    tags.merge_tags(source_tag, target_tag)
    db.session.commit()
    assert tags.get_tag_by_name("source") is target_tag
    assert tags.get_tag_by_name("target").suggestion_count == 0
    assert tags.get_tag_by_name("target").implication_count == 0


def test_merge_tags_doesnt_create_relation_loop_for_parents(tag_factory):
    source_tag = tag_factory(names=["source"])
    target_tag = tag_factory(names=["target"])
    target_tag.suggestions = [source_tag]
    target_tag.implications = [source_tag]
    db.session.add_all([source_tag, target_tag])
    db.session.commit()
    assert source_tag.suggestion_count == 0
    assert source_tag.implication_count == 0
    assert target_tag.suggestion_count == 1
    assert target_tag.implication_count == 1
    tags.merge_tags(source_tag, target_tag)
    db.session.commit()
    assert tags.get_tag_by_name("source") is target_tag
    assert tags.get_tag_by_name("target").suggestion_count == 0
    assert tags.get_tag_by_name("target").implication_count == 0


def test_create_tag(fake_datetime):
    with patch("pinako.func.tags.update_tag_names"), patch(
        "pinako.func.tags.update_tag_category_name"
    ), patch("pinako.func.tags.update_tag_type"), patch(
        "pinako.func.tags.update_tag_suggestions"
    ), patch(
        "pinako.func.tags.update_tag_implications"
    ), fake_datetime(
        "1997-01-01"
    ):
        tag = tags.create_tag(["name"], "cat", ["sug"], ["imp"])
        assert tag.creation_time == datetime(1997, 1, 1)
        assert tag.last_edit_time is None
        tags.update_tag_names.assert_called_once_with(tag, ["name"])
        tags.update_tag_type.assert_called_once_with(tag, "general")
        tags.update_tag_category_name.assert_called_once_with(tag, "cat")
        tags.update_tag_suggestions.assert_called_once_with(tag, ["sug"])
        tags.update_tag_implications.assert_called_once_with(tag, ["imp"])


def test_update_tag_category_name(tag_factory):
    with patch("pinako.func.tag_categories.get_category_by_name"):
        tag_categories.get_category_by_name.return_value = "mocked"
        tag = tag_factory()
        tags.update_tag_category_name(tag, "cat")
        tag_categories.get_category_by_name.assert_called_once_with("cat")
        assert tag.category == "mocked"


def test_update_tag_names_to_empty(tag_factory):
    tag = tag_factory()
    with pytest.raises(tags.InvalidTagNameError):
        tags.update_tag_names(tag, [])


def test_update_tag_names_with_invalid_name(config_injector, tag_factory):
    config_injector({"tag_name_regex": "^[a-z]*$"})
    tag = tag_factory()
    with pytest.raises(tags.InvalidTagNameError):
        tags.update_tag_names(tag, ["0"])


def test_update_tag_names_with_too_long_string(config_injector, tag_factory):
    config_injector({"tag_name_regex": "^[a-z]*$"})
    tag = tag_factory()
    with pytest.raises(tags.InvalidTagNameError):
        tags.update_tag_names(tag, ["a" * 300])


def test_update_tag_names_with_duplicate_names(config_injector, tag_factory):
    config_injector({"tag_name_regex": "^[a-z]*$"})
    tag = tag_factory()
    tags.update_tag_names(tag, ["a", "A"])
    assert [tag_name.name for tag_name in tag.names] == ["a"]


def test_update_tag_names_trying_to_use_taken_name(
    config_injector, tag_factory
):
    config_injector({"tag_name_regex": "^[a-zA-Z]*$"})
    existing_tag = tag_factory(names=["a"])
    db.session.add(existing_tag)
    tag = tag_factory()
    db.session.add(tag)
    db.session.flush()
    with pytest.raises(tags.TagAlreadyExistsError):
        tags.update_tag_names(tag, ["a"])
    with pytest.raises(tags.TagAlreadyExistsError):
        tags.update_tag_names(tag, ["A"])


@pytest.mark.parametrize("name", list("aA"))
def test_update_tag_names_reusing_own_name(config_injector, tag_factory, name):
    config_injector({"tag_name_regex": "^[a-zA-Z]*$"})
    tag = tag_factory(names=["a"])
    db.session.add(tag)
    db.session.flush()
    tags.update_tag_names(tag, [name])
    assert [tag_name.name for tag_name in tag.names] == [name]


def test_update_tag_names_changing_primary_name(config_injector, tag_factory):
    config_injector({"tag_name_regex": "^[a-zA-Z]*$"})
    tag = tag_factory(names=["a", "b"])
    db.session.add(tag)
    db.session.flush()
    tags.update_tag_names(tag, ["b", "a"])
    db.session.flush()
    db.session.refresh(tag)
    assert [tag_name.name for tag_name in tag.names] == ["b", "a"]


@pytest.mark.parametrize("attempt", ["name", "NAME", "alias", "ALIAS"])
def test_update_tag_suggestions_with_itself(attempt, tag_factory):
    tag = tag_factory(names=["name", "ALIAS"])
    with pytest.raises(tags.InvalidTagRelationError):
        tags.update_tag_suggestions(tag, [attempt])


def test_update_tag_suggestions(tag_factory):
    tag = tag_factory(names=["name", "ALIAS"])
    with patch("pinako.func.tags.get_tags_by_names"):
        tags.get_tags_by_names.return_value = ["returned tags"]
        tags.update_tag_suggestions(tag, ["test"])
        assert tag.suggestions == ["returned tags"]


@pytest.mark.parametrize("attempt", ["name", "NAME", "alias", "ALIAS"])
def test_update_tag_implications_with_itself(attempt, tag_factory):
    tag = tag_factory(names=["name", "ALIAS"])
    with pytest.raises(tags.InvalidTagRelationError):
        tags.update_tag_implications(tag, [attempt])


def test_update_tag_implications(tag_factory):
    tag = tag_factory(names=["name", "ALIAS"])
    with patch("pinako.func.tags.get_tags_by_names"):
        tags.get_tags_by_names.return_value = ["returned tags"]
        tags.update_tag_implications(tag, ["test"])
        assert tag.implications == ["returned tags"]


def test_update_tag_description(tag_factory):
    tag = tag_factory()
    tags.update_tag_description(tag, "test")
    assert tag.description == "test"


def test_update_tag_links(tag_factory):
    tag = tag_factory()
    tags.update_tag_links(
        tag, [" https://pixiv.net/u/1 ", "", "http://example.com/a,b"]
    )
    assert [link.url for link in tag.links] == [
        "https://pixiv.net/u/1",
        "http://example.com/a,b",
    ]
    assert [link.order for link in tag.links] == [0, 1]
    tags.update_tag_links(tag, ["http://example.com/a,b"])
    assert [link.url for link in tag.links] == ["http://example.com/a,b"]
    tags.update_tag_links(tag, [])
    assert tag.links == []


@pytest.mark.parametrize(
    "links",
    [
        ["pixiv.net/u/1"],
        ["ftp://example.com"],
        ["https://"],
        ["https://exa mple.com"],
        ["https://x.com/a", "https://x.com/a"],
        ["https://x.com/" + "a" * 2048],
        ["https://x.com/%d" % i for i in range(51)],
    ],
)
def test_update_tag_links_with_invalid_links(tag_factory, links):
    tag = tag_factory()
    with pytest.raises(tags.InvalidTagLinkError):
        tags.update_tag_links(tag, links)


def test_tag_links_are_saved_and_deleted(tag_factory):
    tag = tag_factory()
    tags.update_tag_links(tag, ["https://a.example", "https://b.example"])
    db.session.add(tag)
    db.session.commit()
    db.session.expire_all()
    tag = tags.get_tag_by_name(tag.names[0].name)
    assert [link.url for link in tag.links] == [
        "https://a.example",
        "https://b.example",
    ]
    tags.update_tag_links(tag, ["https://b.example"])
    db.session.commit()
    assert db.session.query(model.TagLink).count() == 1
    tags.delete(tag)
    db.session.commit()
    assert db.session.query(model.TagLink).count() == 0


def test_merge_tags_moves_links(tag_factory):
    source_tag = tag_factory(names=["source"])
    target_tag = tag_factory(names=["target"])
    tags.update_tag_links(
        source_tag, ["https://a.example", "https://b.example"]
    )
    tags.update_tag_links(target_tag, ["https://b.example"])
    db.session.add_all([source_tag, target_tag])
    db.session.commit()
    tags.merge_tags(source_tag, target_tag)
    db.session.commit()
    assert [link.url for link in target_tag.links] == [
        "https://b.example",
        "https://a.example",
    ]
    assert db.session.query(model.TagLink).count() == 2


def test_update_tag_names_taken_name_says_which_tag(
    config_injector, tag_factory
):
    config_injector({"tag_name_regex": "^[a-zA-Z]*$"})
    existing_tag = tag_factory(names=["cat", "feline"])
    db.session.add(existing_tag)
    tag = tag_factory()
    db.session.add(tag)
    db.session.flush()
    with pytest.raises(tags.TagAlreadyExistsError) as err:
        tags.update_tag_names(tag, ["Feline"])
    assert str(err.value) == "\u201cfeline\u201d is already a name of the tag \u201ccat\u201d."
