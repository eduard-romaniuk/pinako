from unittest.mock import patch

import pytest

from pinako import api, db, errors, model, search
from pinako.func import boards, cache, folders, items


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "secret": "test",
            "delete_source_files": False,
            "privileges": {
                "folders:list": model.User.RANK_REGULAR,
                "folders:view": model.User.RANK_REGULAR,
                "folders:create": model.User.RANK_REGULAR,
                "folders:edit": model.User.RANK_REGULAR,
                "folders:delete": model.User.RANK_REGULAR,
                "items:list": model.User.RANK_REGULAR,
                "items:view": model.User.RANK_REGULAR,
                "items:edit:folders": model.User.RANK_REGULAR,
                "boards:list": model.User.RANK_REGULAR,
                "boards:edit:folders": model.User.RANK_REGULAR,
            },
        }
    )


@pytest.fixture(autouse=True)
def purge_search_cache():
    # ids repeat between tests, so cached search results would leak
    cache.purge()


@pytest.fixture(autouse=True)
def light_item_serializer():
    with patch("pinako.func.items.serialize_item") as serialize:
        serialize.side_effect = lambda item, *_args, **_kwargs: {
            "id": item.item_id
        }
        yield


@pytest.fixture
def ctx(context_factory, user_factory):
    user = user_factory(rank=model.User.RANK_REGULAR)
    db.session.add(user)
    db.session.flush()

    def factory(params=None):
        return context_factory(params=params or {}, user=user)

    return factory


@pytest.fixture
def make_items(item_factory):
    def factory(count):
        result = []
        for i in range(count):
            item = item_factory(id=i + 1)
            item.inbox = True
            result.append(item)
        db.session.add_all(result)
        db.session.flush()
        return result

    return factory


def _create(ctx, **params):
    return api.folder_api.create_folder(ctx(params))


def test_creating_nested_folders(ctx):
    art = _create(ctx, name="Art")
    comics = _create(ctx, name="Comics", parent=art["id"])
    other = _create(ctx, name="Other")
    assert art["parent"] is None
    assert comics["parent"] == art["id"]
    assert comics["kind"] == "folder"
    assert comics["itemCount"] == 0
    assert art["position"] == 0
    assert other["position"] == 1
    result = api.folder_api.get_folders(ctx())
    assert [f["name"] for f in result["results"]] == [
        "Art",
        "Other",
        "Comics",
    ]


def test_moving_folder_into_own_subfolder(ctx):
    art = _create(ctx, name="Art")
    comics = _create(ctx, name="Comics", parent=art["id"])
    with pytest.raises(folders.InvalidFolderParentError):
        api.folder_api.update_folder(
            ctx({"version": art["version"], "parent": comics["id"]}),
            {"folder_id": art["id"]},
        )


def test_moving_folder_to_top_level(ctx):
    art = _create(ctx, name="Art")
    comics = _create(ctx, name="Comics", parent=art["id"])
    result = api.folder_api.update_folder(
        ctx({"version": comics["version"], "parent": None}),
        {"folder_id": comics["id"]},
    )
    assert result["parent"] is None


@pytest.mark.parametrize("name", ["", "   "])
def test_empty_name(ctx, name):
    with pytest.raises(folders.InvalidFolderNameError):
        _create(ctx, name=name)


def test_filing_items_takes_them_out_of_inbox(ctx, make_items):
    item1, item2, item3 = make_items(3)
    folder = _create(ctx, name="Art")
    result = api.folder_api.add_folder_items(
        ctx({"items": [1, 2]}), {"folder_id": folder["id"]}
    )
    assert result["itemCount"] == 2
    assert result["coverItem"]["id"] in (1, 2)
    assert item1.inbox is False
    assert item2.inbox is False
    assert item3.inbox is True
    # filing twice is a no-op
    result = api.folder_api.add_folder_items(
        ctx({"items": [1]}), {"folder_id": folder["id"]}
    )
    assert result["itemCount"] == 2


def test_removing_items(ctx, make_items):
    make_items(2)
    folder = _create(ctx, name="Art")
    api.folder_api.add_folder_items(
        ctx({"items": [1, 2]}), {"folder_id": folder["id"]}
    )
    result = api.folder_api.remove_folder_items(
        ctx({"items": [1]}), {"folder_id": folder["id"]}
    )
    assert result["itemCount"] == 1


def test_smart_folder(ctx, make_items, tag_factory):
    item1, item2, item3 = make_items(3)
    item1.tags = [tag_factory(names=["cat"])]
    item3.tags = [tag_factory(names=["dog"])]
    db.session.flush()
    folder = _create(ctx, name="Cats", kind="smart", query="cat")
    assert folder["kind"] == "smart"
    assert folder["query"] == "cat"
    assert folder["itemCount"] == 1
    result = api.folder_api.get_folder_items(
        ctx(), {"folder_id": folder["id"]}
    )
    assert [p["id"] for p in result["results"]] == [1]
    with pytest.raises(folders.InvalidFolderKindError):
        api.folder_api.add_folder_items(
            ctx({"items": [2]}), {"folder_id": folder["id"]}
        )


def test_smart_folder_needs_query(ctx):
    with pytest.raises(folders.InvalidFolderQueryError):
        _create(ctx, name="Empty", kind="smart")


def test_regular_folder_rejects_query(ctx):
    with pytest.raises(folders.InvalidFolderQueryError):
        _create(ctx, name="Art", query="cat")


def test_invalid_kind(ctx):
    with pytest.raises(folders.InvalidFolderKindError):
        _create(ctx, name="Art", kind="inbox")


def test_folder_sort(ctx, make_items):
    make_items(3)
    folder = _create(ctx, name="Art", sort="id,asc")
    api.folder_api.add_folder_items(
        ctx({"items": [3, 1, 2]}), {"folder_id": folder["id"]}
    )
    result = api.folder_api.get_folder_items(
        ctx(), {"folder_id": folder["id"]}
    )
    assert [p["id"] for p in result["results"]] == [1, 2, 3]
    # an explicit sort in the request wins
    result = api.folder_api.get_folder_items(
        ctx({"query": "sort:id"}), {"folder_id": folder["id"]}
    )
    assert [p["id"] for p in result["results"]] == [3, 2, 1]


@pytest.mark.parametrize("sort", ["bogus", "id,sideways"])
def test_invalid_sort(ctx, sort):
    with pytest.raises(folders.InvalidFolderSortError):
        _create(ctx, name="Art", sort=sort)


def test_deleting_folder_keeps_items(ctx, make_items):
    make_items(1)
    art = _create(ctx, name="Art")
    comics = _create(ctx, name="Comics", parent=art["id"])
    api.folder_api.add_folder_items(
        ctx({"items": [1]}), {"folder_id": comics["id"]}
    )
    api.folder_api.delete_folder(
        ctx({"version": art["version"]}), {"folder_id": art["id"]}
    )
    db.session.expire_all()
    assert db.session.query(model.Folder).count() == 0
    assert db.session.query(model.FolderItem).count() == 0
    assert db.session.query(model.Item).count() == 1


def test_setting_item_folders(ctx, make_items):
    (item,) = make_items(1)
    art = _create(ctx, name="Art")
    sketches = _create(ctx, name="Sketches")
    folders.update_item_folders(item, [art["id"], sketches["id"]])
    assert item.inbox is False
    assert [f.name for f in folders.get_item_folders(item)] == [
        "Art",
        "Sketches",
    ]
    folders.update_item_folders(item, [sketches["id"]])
    assert [f.name for f in folders.get_item_folders(item)] == ["Sketches"]
    with pytest.raises(folders.InvalidFolderIdError):
        folders.update_item_folders(item, [999])


@pytest.mark.parametrize(
    "query,expected",
    [
        ("folder:F1", [1, 2]),
        ("folder:F2", [2]),
        ("folder:F1,F2", [1, 2]),
        ("-folder:F1", [3]),
        ("folder-count:0", [3]),
        ("folder-count:2", [2]),
        ("special:inbox", [3]),
        ("-special:inbox", [1, 2]),
    ],
)
def test_item_search_by_folder(ctx, make_items, query, expected):
    make_items(3)
    folder1 = _create(ctx, name="One")
    folder2 = _create(ctx, name="Two")
    api.folder_api.add_folder_items(
        ctx({"items": [1, 2]}), {"folder_id": folder1["id"]}
    )
    api.folder_api.add_folder_items(
        ctx({"items": [2]}), {"folder_id": folder2["id"]}
    )
    query = query.replace("F1", str(folder1["id"])).replace(
        "F2", str(folder2["id"])
    )
    executor = search.Executor(search.configs.ItemSearchConfig())
    _count, results = executor.execute(query, offset=0, limit=100)
    assert sorted(p.item_id for p in results) == expected


def test_folder_order_sort_is_gone(ctx):
    executor = search.Executor(search.configs.ItemSearchConfig())
    with pytest.raises(errors.SearchError):
        executor.execute("folder:1 sort:folder-order", offset=0, limit=100)
    folder = _create(ctx, name="Comic")
    with pytest.raises(folders.InvalidFolderSortError):
        api.folder_api.update_folder(
            ctx({"version": folder["version"], "sort": "folder-order"}),
            {"folder_id": folder["id"]},
        )


def test_new_items_land_in_inbox(user_factory):
    with patch("pinako.func.items.update_item_content"), patch(
        "pinako.func.items.update_item_tags"
    ):
        item, _new_tags = items.create_item("content", [], user_factory())
    assert item.inbox is True


def test_merging_items_moves_folders(ctx, make_items):
    item1, item2 = make_items(2)
    folder = _create(ctx, name="Art")
    api.folder_api.add_folder_items(
        ctx({"items": [1]}), {"folder_id": folder["id"]}
    )
    items.merge_items(item1, item2, False)
    db.session.flush()
    db.session.expire_all()
    assert [f.name for f in folders.get_item_folders(item2)] == ["Art"]


def test_filing_and_marking_filed_through_item_update(ctx, make_items):
    (item,) = make_items(1)
    art = _create(ctx, name="Art")
    with patch("pinako.func.snapshots.modify"):
        api.item_api.update_item(
            ctx({"version": 1, "folders": [art["id"]]}),
            {"item_id": item.item_id},
        )
        assert item.inbox is False
        assert item.folder_count == 1
        api.item_api.update_item(
            ctx({"version": 2, "folders": [], "inbox": True}),
            {"item_id": item.item_id},
        )
        db.session.refresh(item)
        assert item.inbox is True
        assert item.folder_count == 0


def test_trashed_items_leave_folder_views(ctx, make_items):
    from datetime import datetime

    item1, item2 = make_items(2)
    folder = _create(ctx, name="Comic")
    api.folder_api.add_folder_items(
        ctx({"items": [1, 2]}), {"folder_id": folder["id"]}
    )
    item2.trashed_time = datetime.utcnow()
    db.session.flush()
    db.session.expire_all()
    result = api.folder_api.get_folder(ctx(), {"folder_id": folder["id"]})
    assert result["itemCount"] == 1
    result = api.folder_api.get_folder_items(
        ctx(), {"folder_id": folder["id"]}
    )
    assert [p["id"] for p in result["results"]] == [1]


def _tree(ctx):
    """Art > Comics > Chapter 1, plus Other; items 1-5."""
    art = _create(ctx, name="Art")
    comics = _create(ctx, name="Comics", parent=art["id"])
    chapter = _create(ctx, name="Chapter 1", parent=comics["id"])
    other = _create(ctx, name="Other")
    for folder, ids in (
        (art, [1]),
        (comics, [1, 2]),
        (chapter, [2, 3]),
        (other, [4]),
    ):
        api.folder_api.add_folder_items(
            ctx({"items": ids}), {"folder_id": folder["id"]}
        )
    return art, comics, chapter, other


@pytest.mark.parametrize(
    "query,expected",
    [
        ("folder-tree:ART", [1, 2, 3]),
        ("folder-tree:COMICS", [1, 2, 3]),
        ("folder-tree:CHAPTER", [2, 3]),
        ("folder-tree:OTHER", [4]),
        ("folder-tree:CHAPTER,OTHER", [2, 3, 4]),
        ("-folder-tree:ART", [4, 5]),
        ("folder-tree:ART -folder:CHAPTER", [1]),
        ("folder-tree:ART -folder-tree:CHAPTER", [1]),
        ("folder-tree:ART,OTHER -folder-tree:COMICS", [4]),
    ],
)
def test_item_search_by_folder_tree(ctx, make_items, query, expected):
    make_items(5)
    art, comics, chapter, other = _tree(ctx)
    for key, folder in (
        ("CHAPTER", chapter),
        ("COMICS", comics),
        ("OTHER", other),
        ("ART", art),
    ):
        query = query.replace(key, str(folder["id"]))
    executor = search.Executor(search.configs.ItemSearchConfig())
    count, results = executor.execute(query, offset=0, limit=100)
    assert sorted(p.item_id for p in results) == expected
    assert count == len(expected)


def test_tree_item_count(ctx, make_items):
    from datetime import datetime

    make_items(5)[2].trashed_time = datetime.utcnow()
    art, comics, chapter, other = _tree(ctx)
    db.session.flush()
    db.session.expire_all()
    result = {
        f["name"]: f for f in api.folder_api.get_folders(ctx())["results"]
    }
    # items 1 and 2 are filed twice in the tree but count once; 3 is trashed
    assert result["Art"]["itemCount"] == 1
    assert result["Art"]["treeItemCount"] == 2
    assert result["Comics"]["treeItemCount"] == 2
    assert result["Chapter 1"]["treeItemCount"] == 1
    assert result["Other"]["treeItemCount"] == 1


def test_smart_folder_has_no_tree_item_count(ctx):
    folder = _create(ctx, name="Smart", kind="smart", query="special:inbox")
    assert folder["treeItemCount"] is None


def test_folder_icon_and_color(ctx):
    folder = _create(ctx, name="Art", icon="star", color="#3B6FE0")
    assert folder["icon"] == "star"
    assert folder["color"] == "#3b6fe0"
    folder = api.folder_api.update_folder(
        ctx({"version": folder["version"], "icon": "", "color": None}),
        {"folder_id": folder["id"]},
    )
    assert folder["icon"] is None
    assert folder["color"] is None


def test_new_folder_has_default_look(ctx):
    folder = _create(ctx, name="Art")
    assert folder["icon"] is None
    assert folder["color"] is None


@pytest.mark.parametrize("icon", ["Star", "star icon", "x" * 33])
def test_invalid_icon(ctx, icon):
    with pytest.raises(folders.InvalidFolderIconError):
        _create(ctx, name="Art", icon=icon)


@pytest.mark.parametrize("color", ["red", "#fff", "#12345g", "3b6fe0"])
def test_invalid_color(ctx, color):
    with pytest.raises(folders.InvalidFolderColorError):
        _create(ctx, name="Art", color=color)


def test_smart_folder_can_sit_in_a_folder(ctx):
    art = _create(ctx, name="Art")
    smart = _create(
        ctx, name="Cats", kind="smart", query="cat", parent=art["id"]
    )
    assert smart["parent"] == art["id"]


def test_nothing_goes_inside_a_smart_folder(ctx):
    smart = _create(ctx, name="Cats", kind="smart", query="cat")
    with pytest.raises(folders.InvalidFolderParentError):
        _create(ctx, name="Inside", parent=smart["id"])
    with pytest.raises(folders.InvalidFolderParentError):
        _create(
            ctx, name="Dogs", kind="smart", query="dog", parent=smart["id"]
        )
    art = _create(ctx, name="Art")
    with pytest.raises(folders.InvalidFolderParentError):
        api.folder_api.update_folder(
            ctx({"version": art["version"], "parent": smart["id"]}),
            {"folder_id": art["id"]},
        )


def test_smart_folder_count_leaves_out_trash(ctx, make_items, tag_factory):
    item1, item2 = make_items(2)
    cat = tag_factory(names=["cat"])
    item1.tags = [cat]
    item2.tags = [cat]
    item2.trashed_time = item2.creation_time
    db.session.flush()
    smart = _create(ctx, name="Cats", kind="smart", query="cat")
    assert smart["itemCount"] == 1


def test_deleting_a_folder_deletes_its_smart_folders(ctx):
    art = _create(ctx, name="Art")
    smart = _create(
        ctx, name="Cats", kind="smart", query="cat", parent=art["id"]
    )
    api.folder_api.delete_folder(
        ctx({"version": art["version"]}), {"folder_id": art["id"]}
    )
    assert folders.try_get_folder_by_id(smart["id"]) is None


@pytest.fixture
def make_board():
    def factory(name="Board"):
        return boards.create_board(name)

    return factory


def _board_folder_ids(board):
    db.session.expire(board)
    return [link.folder_id for link in board.board_folders]


def test_filing_boards(ctx, make_board):
    board = make_board()
    art = _create(ctx, name="Art")
    refs = _create(ctx, name="Refs")
    version = board.version
    api.folder_api.add_folder_boards(
        ctx({"boards": [board.board_id]}), {"folder_id": art["id"]}
    )
    api.folder_api.add_folder_boards(
        ctx({"boards": [board.board_id]}), {"folder_id": refs["id"]}
    )
    # filing twice is harmless
    api.folder_api.add_folder_boards(
        ctx({"boards": [board.board_id]}), {"folder_id": refs["id"]}
    )
    assert _board_folder_ids(board) == [art["id"], refs["id"]]
    assert board.version == version
    result = api.board_api.get_boards(ctx())
    assert [f["name"] for f in result["results"][0]["folders"]] == [
        "Art",
        "Refs",
    ]
    api.folder_api.remove_folder_boards(
        ctx({"boards": [board.board_id]}), {"folder_id": art["id"]}
    )
    assert _board_folder_ids(board) == [refs["id"]]


def test_moving_a_board_between_folders(ctx, make_board):
    board = make_board()
    art = _create(ctx, name="Art")
    refs = _create(ctx, name="Refs")
    api.folder_api.add_folder_boards(
        ctx({"boards": [board.board_id]}), {"folder_id": art["id"]}
    )
    api.folder_api.add_folder_boards(
        ctx({"boards": [board.board_id], "from": art["id"]}),
        {"folder_id": refs["id"]},
    )
    assert _board_folder_ids(board) == [refs["id"]]


def test_boards_only_go_into_regular_folders(ctx, make_board):
    board = make_board()
    smart = _create(ctx, name="Cats", kind="smart", query="cat")
    with pytest.raises(folders.InvalidFolderKindError):
        api.folder_api.add_folder_boards(
            ctx({"boards": [board.board_id]}), {"folder_id": smart["id"]}
        )


def test_deleting_a_folder_keeps_its_boards(ctx, make_board):
    board = make_board()
    art = _create(ctx, name="Art")
    api.folder_api.add_folder_boards(
        ctx({"boards": [board.board_id]}), {"folder_id": art["id"]}
    )
    api.folder_api.delete_folder(
        ctx({"version": art["version"]}), {"folder_id": art["id"]}
    )
    db.session.expire_all()
    assert db.session.get(model.Board, board.board_id) is not None
    assert _board_folder_ids(board) == []


def test_filing_boards_needs_privilege(
    ctx, context_factory, user_factory, make_board
):
    board = make_board()
    art = _create(ctx, name="Art")
    user = user_factory(rank=model.User.RANK_RESTRICTED)
    db.session.add(user)
    db.session.flush()
    with pytest.raises(errors.AuthError):
        api.folder_api.add_folder_boards(
            context_factory(params={"boards": [board.board_id]}, user=user),
            {"folder_id": art["id"]},
        )
