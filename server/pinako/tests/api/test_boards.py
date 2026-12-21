from unittest.mock import patch

import pytest

from pinako import api, db, errors, model
from pinako.func import boards, files


@pytest.fixture(autouse=True)
def inject_config(config_injector, tmpdir):
    config_injector(
        {
            "secret": "test",
            "delete_source_files": False,
            "data_dir": str(tmpdir.mkdir("data")),
            "privileges": {
                "boards:list": model.User.RANK_REGULAR,
                "boards:view": model.User.RANK_REGULAR,
                "boards:create": model.User.RANK_REGULAR,
                "boards:edit": model.User.RANK_REGULAR,
                "boards:delete": model.User.RANK_REGULAR,
            },
        }
    )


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

    def factory(params=None, files=None):
        return context_factory(params=params or {}, files=files, user=user)

    return factory


@pytest.fixture
def make_items(item_factory):
    def factory(count, size=None):
        result = []
        for i in range(count):
            item = item_factory(id=i + 1)
            if size:
                item.canvas_width, item.canvas_height = size
            result.append(item)
        db.session.add_all(result)
        db.session.flush()
        return result

    return factory


def _element(id, x=0, y=0, **extra):
    return dict({"id": id, "type": "text", "x": x, "y": y}, **extra)


def _doc(*elements):
    return {"background": "dots", "elements": list(elements)}


def test_creating_a_board_with_defaults(ctx):
    result = api.board_api.create_board(ctx({}))
    assert result["name"] == "Untitled board"
    assert result["doc"]["elements"] == []
    assert result["version"] == 1
    assert result["elementCount"] == 0
    assert result["previewUrl"] is None
    assert result["items"] == []


def test_creating_with_a_name_and_doc(ctx):
    doc = _doc(_element("a"))
    result = api.board_api.create_board(ctx({"name": " Refs ", "doc": doc}))
    assert result["name"] == "Refs"
    assert result["doc"] == doc
    assert result["elementCount"] == 1


@pytest.mark.parametrize("name", ["", "   ", "x" * 129])
def test_creating_with_a_bad_name(ctx, name):
    with pytest.raises(boards.InvalidBoardNameError):
        api.board_api.create_board(ctx({"name": name}))


def test_listing_boards_without_contents(ctx):
    first = api.board_api.create_board(ctx({"name": "First"}))
    second = api.board_api.create_board(ctx({"name": "Second"}))
    api.board_api.update_board(
        ctx({"version": 1, "name": "First again"}), {"board_id": first["id"]}
    )
    result = api.board_api.get_boards(ctx())["results"]
    assert [r["name"] for r in result] == ["First again", "Second"]
    assert "doc" not in result[0]
    assert "items" not in result[0]
    assert result[1]["id"] == second["id"]


def test_getting_a_board_lists_its_items(ctx, make_items):
    make_items(3)
    doc = _doc(
        {"id": "a", "type": "item", "item": 2, "x": 0, "y": 0},
        {"id": "b", "type": "item", "item": 3, "x": 5, "y": 5},
        {"id": "c", "type": "item", "item": 2, "x": 9, "y": 9},
    )
    created = api.board_api.create_board(ctx({"doc": doc}))
    assert created["itemCount"] == 2
    result = api.board_api.get_board(ctx(), {"board_id": created["id"]})
    assert result["items"] == [{"id": 2}, {"id": 3}]


def test_missing_board(ctx):
    with pytest.raises(boards.BoardNotFoundError):
        api.board_api.get_board(ctx(), {"board_id": 999})
    with pytest.raises(boards.InvalidBoardIdError):
        api.board_api.get_board(ctx(), {"board_id": "x"})


def test_saving_bumps_the_version(ctx):
    created = api.board_api.create_board(ctx({}))
    doc = _doc(_element("a"), _element("b"))
    result = api.board_api.update_board(
        ctx({"version": 1, "doc": doc}), {"board_id": created["id"]}
    )
    assert result["version"] == 2
    assert result["elementCount"] == 2
    assert result["doc"] == doc


def test_saving_with_an_old_version_fails(ctx):
    created = api.board_api.create_board(ctx({}))
    api.board_api.update_board(
        ctx({"version": 1, "name": "A"}), {"board_id": created["id"]}
    )
    with pytest.raises(errors.IntegrityError):
        api.board_api.update_board(
            ctx({"version": 1, "name": "B"}), {"board_id": created["id"]}
        )


@pytest.mark.parametrize(
    "doc",
    [
        [],
        {},
        {"elements": "no"},
        dict(_doc(), snap="yes"),
        dict(_doc(), guides=0),
        _doc("not an object"),
        _doc({"type": "text", "x": 0, "y": 0}),
        _doc(_element("a"), _element("a")),
        _doc({"id": "a", "type": "banana", "x": 0, "y": 0}),
        _doc({"id": "a", "type": "text", "x": "0", "y": 0}),
        _doc({"id": "a", "type": "text", "x": float("inf"), "y": 0}),
        _doc({"id": "a", "type": "item", "x": 0, "y": 0}),
        _doc({"id": "a", "type": "item", "item": "1", "x": 0, "y": 0}),
        _doc(_element("a", flipX="yes")),
        _doc(_element("a", flipY=1)),
        _doc(_element("a", opacity=1.5)),
        _doc(_element("a", opacity="half")),
        _doc(*[_element(str(i)) for i in range(boards.MAX_ELEMENTS + 1)]),
        _doc(_element("a", text="x" * (boards.MAX_DOC_BYTES + 1))),
        _doc(_element("a", text="x" * (boards.MAX_TEXT_LENGTH + 1))),
        _doc(_element("a", text=5)),
        _doc(_element("a", type="note")),
        _doc(_element("a", background=5)),
        _doc(_element("a", type="path")),
        _doc(_element("a", type="path", points=[1, 2, 3])),
        _doc(_element("a", type="path", points=[1, "2"])),
        _doc(_element("a", type="path", points=[0, 0] * (boards.MAX_POINTS + 1))),
        _doc(_element("a", type="arrow", points=[0, 0])),
        _doc(_element("a", type="arrow", points=[0, 0, 1, 1], start=3)),
        _doc(_element("a", type="arrow", points=[0, 0, 1, 1], end="x" * 65)),
        _doc(_element("a", type="palette")),
        _doc(_element("a", type="palette", colors=[])),
        _doc(_element("a", type="palette", colors=["#aabbcc"] * 11)),
        _doc(_element("a", type="palette", colors=["#AABBCC"])),
        _doc(_element("a", type="palette", colors=["#abc"])),
        _doc(_element("a", type="palette", colors=[5])),
        _doc(_element("a", type="palette", colors="#aabbcc")),
        _doc(_element("a", type="palette", colors=["#aabbcc"], codes="no")),
        _doc(_element("a", locked="yes")),
        _doc(_element("a", hidden=1)),
        _doc(_element("f", type="frame", name=5)),
        _doc(_element("f", type="frame", name="x" * (boards.MAX_NAME_LENGTH + 1))),
        # a parent that is missing, not a frame or group, or itself
        _doc(_element("a", parent="nope")),
        _doc(_element("a", parent=3)),
        _doc(_element("a"), _element("b", parent="a")),
        _doc(_element("f", type="frame", parent="f")),
        # a frame is never inside anything; a group is only inside a frame
        _doc(
            _element("f", type="frame"),
            _element("g", type="frame", parent="f"),
        ),
        _doc(
            _element("g", type="group"),
            _element("h", type="group", parent="g"),
        ),
        _doc(
            _element("g", type="group"),
            _element("f", type="frame", parent="g"),
        ),
    ],
)
def test_saving_an_invalid_doc(ctx, doc):
    created = api.board_api.create_board(ctx({}))
    with pytest.raises(boards.InvalidBoardDocError):
        api.board_api.update_board(
            ctx({"version": 1, "doc": doc}), {"board_id": created["id"]}
        )


def test_saving_flip_and_opacity(ctx):
    created = api.board_api.create_board(ctx({}))
    doc = _doc(_element("a", flipX=True, flipY=False, opacity=0.5))
    saved = api.board_api.update_board(
        ctx({"version": 1, "doc": doc}), {"board_id": created["id"]}
    )
    assert saved["doc"]["elements"][0]["flipX"] is True
    assert saved["doc"]["elements"][0]["opacity"] == 0.5


def test_saving_text_strokes_and_arrows(ctx):
    created = api.board_api.create_board(ctx({}))
    doc = _doc(
        _element("t", text="Hello", color="#e5484d", size=24, auto=True, background="#ecd97a"),
        _element("n", text="Second"),
        _element("p", type="path", points=[0, 0, 5, 5, 9, 2], thickness=4),
        _element("s", type="shape", shape="ellipse", fill=None),
        _element(
            "a",
            type="arrow",
            points=[0, 0, 10, 10],
            start="t",
            end="n",
            heads="both",
        ),
    )
    saved = api.board_api.update_board(
        ctx({"version": 1, "doc": doc}), {"board_id": created["id"]}
    )
    assert [e["type"] for e in saved["doc"]["elements"]] == [
        "text",
        "text",
        "path",
        "shape",
        "arrow",
    ]
    assert saved["doc"]["elements"][4]["start"] == "t"
    assert saved["elementCount"] == 5


def test_saving_a_palette(ctx):
    created = api.board_api.create_board(ctx({}))
    doc = _doc(
        _element(
            "p",
            type="palette",
            name="Sunset study",
            colors=["#1d2b4a", "#e0a46a"],
            codes=False,
        ),
        _element("q", type="palette", colors=["#000000"] * 10),
    )
    saved = api.board_api.update_board(
        ctx({"version": 1, "doc": doc}), {"board_id": created["id"]}
    )
    first = saved["doc"]["elements"][0]
    assert first["type"] == "palette"
    assert first["colors"] == ["#1d2b4a", "#e0a46a"]
    assert first["codes"] is False
    assert first["name"] == "Sunset study"
    assert saved["elementCount"] == 2


def test_saving_frames_groups_lock_and_hide(ctx):
    created = api.board_api.create_board(ctx({}))
    doc = _doc(
        _element("f", type="frame", name="Palette", fill="#3b6fe0", w=500, h=400),
        _element("g", type="group", parent="f", name="Pair"),
        _element("a", parent="g", locked=True),
        _element("b", parent="g", hidden=True),
        _element("c", parent="f"),
    )
    saved = api.board_api.update_board(
        ctx({"version": 1, "doc": doc}), {"board_id": created["id"]}
    )
    elements = {e["id"]: e for e in saved["doc"]["elements"]}
    assert elements["f"]["name"] == "Palette"
    assert elements["g"]["parent"] == "f"
    assert elements["a"]["parent"] == "g"
    assert elements["a"]["locked"] is True
    assert elements["b"]["hidden"] is True
    assert saved["elementCount"] == 5


def test_item_links_follow_the_doc(ctx, make_items):
    make_items(3)
    created = api.board_api.create_board(
        ctx(
            {
                "doc": _doc(
                    {"id": "a", "type": "item", "item": 1, "x": 0, "y": 0},
                    {"id": "b", "type": "item", "item": 2, "x": 0, "y": 0},
                    # an item that doesn't exist (any more) is not linked
                    {"id": "c", "type": "item", "item": 99, "x": 0, "y": 0},
                )
            }
        )
    )
    links = lambda: sorted(  # noqa: E731
        row.item_id for row in db.session.query(model.BoardItem)
    )
    assert links() == [1, 2]
    api.board_api.update_board(
        ctx(
            {
                "version": 1,
                "doc": _doc(
                    {"id": "b", "type": "item", "item": 2, "x": 0, "y": 0},
                    {"id": "d", "type": "item", "item": 3, "x": 0, "y": 0},
                ),
            }
        ),
        {"board_id": created["id"]},
    )
    assert links() == [2, 3]


def test_deleting_an_item_removes_its_links(ctx, make_items):
    items = make_items(2)
    api.board_api.create_board(
        ctx(
            {
                "doc": _doc(
                    {"id": "a", "type": "item", "item": 1, "x": 0, "y": 0},
                    {"id": "b", "type": "item", "item": 2, "x": 0, "y": 0},
                )
            }
        )
    )
    db.session.delete(items[0])
    db.session.flush()
    assert [r.item_id for r in db.session.query(model.BoardItem)] == [2]


def test_deleting_a_board_keeps_its_items(ctx, make_items):
    make_items(1)
    created = api.board_api.create_board(
        ctx(
            {
                "doc": _doc(
                    {"id": "a", "type": "item", "item": 1, "x": 0, "y": 0}
                )
            }
        )
    )
    api.board_api.delete_board(
        ctx({"version": 1}), {"board_id": created["id"]}
    )
    assert db.session.query(model.Board).count() == 0
    assert db.session.query(model.BoardItem).count() == 0
    assert db.session.query(model.Item).count() == 1


def test_duplicating_a_board(ctx, make_items):
    make_items(1)
    created = api.board_api.create_board(
        ctx(
            {
                "name": "Refs",
                "doc": _doc(
                    {"id": "a", "type": "item", "item": 1, "x": 3, "y": 4}
                ),
            }
        )
    )
    copy = api.board_api.duplicate_board(ctx(), {"board_id": created["id"]})
    assert copy["id"] != created["id"]
    assert copy["name"] == "Refs copy"
    assert copy["doc"] == created["doc"]
    assert copy["itemCount"] == 1
    assert db.session.query(model.BoardItem).count() == 2


def test_adding_items_places_them_in_a_row(ctx, make_items):
    make_items(3, size=(800, 400))
    created = api.board_api.create_board(ctx({}))
    result = api.board_api.add_board_items(
        ctx({"items": [1, 2]}), {"board_id": created["id"]}
    )
    assert result["added"] == 2
    assert result["version"] == 2
    board = api.board_api.get_board(ctx(), {"board_id": created["id"]})
    first, second = board["doc"]["elements"]
    assert (first["x"], first["y"], first["w"], first["h"]) == (0, 0, 400, 200)
    assert second["x"] == 440
    assert second["y"] == 0

    # more items go to the right of what is there, and none twice
    result = api.board_api.add_board_items(
        ctx({"items": [2, 3]}), {"board_id": created["id"]}
    )
    assert result["added"] == 1
    board = api.board_api.get_board(ctx(), {"board_id": created["id"]})
    third = board["doc"]["elements"][2]
    assert third["item"] == 3
    assert third["x"] == 440 + 400 + 80
    assert len({e["id"] for e in board["doc"]["elements"]}) == 3


def test_adding_items_wraps_long_rows(ctx, make_items):
    make_items(8, size=(400, 400))
    created = api.board_api.create_board(ctx({}))
    api.board_api.add_board_items(
        ctx({"items": list(range(1, 9))}), {"board_id": created["id"]}
    )
    board = api.board_api.get_board(ctx(), {"board_id": created["id"]})
    ys = sorted({e["y"] for e in board["doc"]["elements"]})
    assert ys == [0, 440]


def test_adding_nothing_new_keeps_the_version(ctx, make_items):
    make_items(1)
    created = api.board_api.create_board(ctx({}))
    api.board_api.add_board_items(
        ctx({"items": [1]}), {"board_id": created["id"]}
    )
    result = api.board_api.add_board_items(
        ctx({"items": [1]}), {"board_id": created["id"]}
    )
    assert result["added"] == 0
    assert result["version"] == 2


def test_adding_a_missing_item(ctx):
    created = api.board_api.create_board(ctx({}))
    with pytest.raises(errors.NotFoundError):
        api.board_api.add_board_items(
            ctx({"items": [5]}), {"board_id": created["id"]}
        )


WEBP = b"RIFF\x04\x00\x00\x00WEBPVP8 "


def test_storing_a_preview(ctx):
    created = api.board_api.create_board(ctx({}))
    result = api.board_api.update_board_preview(
        ctx(files={"preview": WEBP}), {"board_id": created["id"]}
    )
    assert result["previewUrl"].startswith(
        "data/board-previews/%d_" % created["id"]
    )
    board = boards.get_board_by_id(created["id"])
    assert files.get(boards.get_preview_path(board)) == WEBP
    assert board.version == 1


@pytest.mark.parametrize(
    "content", [b"junk", WEBP + b"x" * boards.MAX_PREVIEW_BYTES]
)
def test_rejecting_a_bad_preview(ctx, content):
    created = api.board_api.create_board(ctx({}))
    with pytest.raises(boards.InvalidBoardPreviewError):
        api.board_api.update_board_preview(
            ctx(files={"preview": content}), {"board_id": created["id"]}
        )


def test_deleting_a_board_removes_its_preview(ctx):
    created = api.board_api.create_board(ctx({}))
    api.board_api.update_board_preview(
        ctx(files={"preview": WEBP}), {"board_id": created["id"]}
    )
    path = boards.get_preview_path(boards.get_board_by_id(created["id"]))
    api.board_api.delete_board(
        ctx({"version": 1}), {"board_id": created["id"]}
    )
    assert files.get(path) is None


def test_privileges(context_factory, user_factory):
    user = user_factory(rank=model.User.RANK_RESTRICTED)
    db.session.add(user)
    db.session.flush()
    ctx = lambda **kw: context_factory(user=user, **kw)  # noqa: E731
    with pytest.raises(errors.AuthError):
        api.board_api.get_boards(ctx())
    with pytest.raises(errors.AuthError):
        api.board_api.create_board(ctx(params={}))
