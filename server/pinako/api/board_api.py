from typing import Dict, List

from pinako import model, rest
from pinako.func import auth, boards, items, versions


def _get_board(params: Dict[str, str]) -> model.Board:
    try:
        board_id = int(params["board_id"])
    except (TypeError, ValueError) as ex:
        raise boards.InvalidBoardIdError(
            "Invalid board ID: %r." % params["board_id"]
        ) from ex
    return boards.get_board_by_id(board_id)


def _serialize_full(ctx: rest.Context, board: model.Board) -> rest.Response:
    return boards.serialize_board(board, ctx.user)


def _serialize_light(ctx: rest.Context, board: model.Board) -> rest.Response:
    return boards.serialize_board(board, ctx.user, boards.LIST_FIELDS)


@rest.routes.get("/boards/?")
def get_boards(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """All boards, most recently edited first, without their contents."""
    auth.verify_privilege(ctx.user, "boards:list")
    return {
        "results": [
            _serialize_light(ctx, board) for board in boards.get_all_boards()
        ]
    }


@rest.routes.post("/boards/?")
def create_board(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "boards:create")
    board = boards.create_board(
        name=ctx.get_param_as_string("name", default=boards.DEFAULT_NAME),
        doc=ctx.get_param_as_object("doc") if ctx.has_param("doc") else None,
    )
    ctx.session.commit()
    return _serialize_full(ctx, board)


@rest.routes.get("/board/(?P<board_id>[^/]+)/?")
def get_board(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "boards:view")
    return _serialize_full(ctx, _get_board(params))


@rest.routes.put("/board/(?P<board_id>[^/]+)/?")
def update_board(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "boards:edit")
    board = _get_board(params)
    versions.verify_version(board, ctx)
    versions.bump_version(board)
    if ctx.has_param("name"):
        board.name = boards.validate_name(ctx.get_param_as_string("name"))
    if ctx.has_param("doc"):
        boards.set_doc(board, ctx.get_param_as_object("doc"))
    boards.touch(board)
    ctx.session.flush()
    ctx.session.commit()
    return _serialize_full(ctx, board)


@rest.routes.delete("/board/(?P<board_id>[^/]+)/?")
def delete_board(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    board = _get_board(params)
    versions.verify_version(board, ctx)
    auth.verify_privilege(ctx.user, "boards:delete")
    boards.delete_board(board)
    ctx.session.commit()
    return {}


@rest.routes.post("/board/(?P<board_id>[^/]+)/duplicate/?")
def duplicate_board(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    source = _get_board(params)
    auth.verify_privilege(ctx.user, "boards:view")
    auth.verify_privilege(ctx.user, "boards:create")
    board = boards.duplicate_board(source)
    ctx.session.commit()
    return _serialize_full(ctx, board)


@rest.routes.post("/board/(?P<board_id>[^/]+)/items/?")
def add_board_items(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    """Place items on the board without opening it: {"items": [ids]}."""
    board = _get_board(params)
    auth.verify_privilege(ctx.user, "boards:edit")
    item_ids = ctx.get_param_as_int_list("items")
    found = {item.item_id: item for item in items.get_items_by_ids(item_ids)}
    missing = [i for i in item_ids if i not in found]
    if missing:
        raise items.ItemNotFoundError("Item %r not found." % missing[0])
    ordered: List[model.Item] = [found[i] for i in dict.fromkeys(item_ids)]
    added = boards.append_items(board, ordered)
    if added:
        versions.bump_version(board)
        boards.touch(board)
    ctx.session.flush()
    ctx.session.commit()
    ret = _serialize_light(ctx, board)
    ret["added"] = added
    return ret


@rest.routes.post("/board/(?P<board_id>[^/]+)/preview/?")
def update_board_preview(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    """Store the small picture shown on the board's card: a WebP file."""
    board = _get_board(params)
    auth.verify_privilege(ctx.user, "boards:edit")
    boards.save_preview(board, ctx.get_file("preview"))
    ctx.session.commit()
    return _serialize_light(ctx, board)
