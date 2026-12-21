import unittest.mock

from pinako import db, search
from pinako.func import cache


def test_retrieving_from_cache():
    config = unittest.mock.MagicMock()
    with unittest.mock.patch("pinako.func.cache.has"), unittest.mock.patch(
        "pinako.func.cache.get"
    ):
        cache.has.side_effect = lambda *args: True
        cache.get.return_value = (0, [])
        executor = search.Executor(config)
        executor.execute("test:whatever", 1, 10)
        assert cache.get.called


def test_putting_equivalent_queries_into_cache():
    config = search.configs.ItemSearchConfig()
    with unittest.mock.patch("pinako.func.cache.has"), unittest.mock.patch(
        "pinako.func.cache.put"
    ):
        hashes = []

        def appender(key, _value):
            hashes.append(key)

        cache.has.side_effect = lambda *args: False
        cache.put.side_effect = appender
        executor = search.Executor(config)
        executor.execute("type:image test", 1, 10)
        executor.execute("type:image  test", 1, 10)
        executor.execute("type:image test ", 1, 10)
        executor.execute(" type:image test", 1, 10)
        executor.execute(" TYPE:image test", 1, 10)
        executor.execute("test type:image", 1, 10)
        assert len(hashes) == 6
        assert len(set(hashes)) == 1


def test_putting_non_equivalent_queries_into_cache():
    config = search.configs.ItemSearchConfig()
    with unittest.mock.patch("pinako.func.cache.has"), unittest.mock.patch(
        "pinako.func.cache.put"
    ):
        hashes = []

        def appender(key, _value):
            hashes.append(key)

        cache.has.side_effect = lambda *args: False
        cache.put.side_effect = appender
        executor = search.Executor(config)
        args = [
            ("", 1, 10),
            ("creation-time:2016", 1, 10),
            ("creation-time:2015", 1, 10),
            ("creation-time:2016-01", 1, 10),
            ("creation-time:2016-02", 1, 10),
            ("creation-time:2016-01-01", 1, 10),
            ("creation-time:2016-01-02", 1, 10),
            ("tag-count:1,3", 1, 10),
            ("tag-count:1,2", 1, 10),
            ("tag-count:1", 1, 10),
            ("tag-count:1..3", 1, 10),
            ("tag-count:1..4", 1, 10),
            ("tag-count:2..3", 1, 10),
            ("tag-count:1..", 1, 10),
            ("tag-count:2..", 1, 10),
            ("tag-count:..3", 1, 10),
            ("tag-count:..4", 1, 10),
            ("-tag-count:1..3", 1, 10),
            ("-tag-count:1..4", 1, 10),
            ("-tag-count:2..3", 1, 10),
            ("-tag-count:1..", 1, 10),
            ("-tag-count:2..", 1, 10),
            ("-tag-count:..3", 1, 10),
            ("-tag-count:..4", 1, 10),
            ("type:image", 1, 10),
            ("type:image", 1, 20),
            ("type:image", 2, 10),
            ("type:anim", 1, 10),
            ("type:image test", 1, 10),
            ("-type:image", 1, 10),
            ("-type:image", 1, 20),
            ("-type:image", 2, 10),
            ("-type:anim", 1, 10),
            ("-type:image test", 1, 10),
            ("type:image -test", 1, 10),
            ("-test", 1, 10),
        ]
        for arg in args:
            executor.execute(*arg)
        assert len(hashes) == len(args)
        assert len(set(hashes)) == len(args)


def test_cached_results_are_loaded_again(item_factory, tag_factory):
    # A cached search must not hand out the entities of an earlier request:
    # their session is gone, so their unloaded relations can't be loaded.
    item = item_factory(id=1)
    item.tags = [tag_factory(names=["tag1"])]
    db.session.add(item)
    db.session.flush()
    executor = search.Executor(search.configs.ItemSearchConfig())
    count, first = executor.execute("", 0, 10)
    db.session.expunge_all()
    count_again, again = executor.execute("", 0, 10)
    assert count == count_again == 1
    assert again[0] is not first[0]
    assert [t.names[0].name for t in again[0].tags] == ["tag1"]
    assert again[0].tags[0].category is not None
