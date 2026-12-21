import json
import math
import re
from typing import Any, Callable, Dict, List, Optional


from pinako import db, errors, model, rest
from pinako.func import files, items, serialization, util


class BoardNotFoundError(errors.NotFoundError):
    pass


class InvalidBoardIdError(errors.ValidationError):
    pass


class InvalidBoardNameError(errors.ValidationError):
    pass


class InvalidBoardDocError(errors.ValidationError):
    pass


class InvalidBoardPreviewError(errors.ValidationError):
    pass


DEFAULT_NAME = "Untitled board"
ELEMENT_TYPES = (
    "item",
    "text",
    "path",
    "shape",
    "arrow",
    "frame",
    "group",
    "palette",
)
MAX_DOC_BYTES = 5 * 1024 * 1024
MAX_ELEMENTS = 5000
MAX_TEXT_LENGTH = 10000
MAX_NAME_LENGTH = 128
MAX_PALETTE_COLORS = 10
# a freehand stroke or an arrow: x, y pairs in board units
MAX_POINTS = 20000
MAX_PREVIEW_BYTES = 512 * 1024
# new items are 400 board units on their long side, in rows at most this wide
PLACED_ITEM_SIZE = 400
PLACED_ROW_WIDTH = 2400
PLACED_GAP = 40

# what the client needs to draw an item on a board
ITEM_FIELDS = [
    "id",
    "name",
    "type",
    "mimeType",
    "canvasWidth",
    "canvasHeight",
    "thumbnailUrl",
    "largeThumbnailUrl",
    "previewUrl",
    "contentUrl",
    "colors",
    "trashedTime",
    # the lightbox needs these to show an item
    "thumbnailCrop",
    "inbox",
    "downloadName",
    "checksumMD5",
]
LIST_FIELDS = [
    "id",
    "version",
    "name",
    "elementCount",
    "itemCount",
    "previewUrl",
    "creationTime",
    "lastEditTime",
    "folders",
]


def empty_doc() -> Dict[str, Any]:
    return {"background": "dots", "snap": True, "guides": True, "elements": []}


def get_preview_path(board: model.Board) -> str:
    return "board-previews/%d_%s.webp" % (
        board.board_id,
        items.get_item_security_hash(board.board_id),
    )


def get_preview_url(board: model.Board) -> Optional[str]:
    if not board.has_preview:
        return None
    return "%s?v=%d" % (
        files.get_url(get_preview_path(board)),
        int(board.last_edit_time.timestamp()),
    )


def _board_items(board: model.Board) -> List[model.Item]:
    ids = {
        element["item"]
        for element in board.doc.get("elements", [])
        if element.get("type") == "item"
    }
    if not ids:
        return []
    return (
        db.session.query(model.Item)
        .filter(model.Item.item_id.in_(ids))
        .order_by(model.Item.item_id)
        .all()
    )


class BoardSerializer(serialization.BaseSerializer):
    def __init__(self, board: model.Board, auth_user: model.User) -> None:
        self.board = board
        self.auth_user = auth_user

    def _serializers(self) -> Dict[str, Callable[[], Any]]:
        return {
            "id": lambda: self.board.board_id,
            "version": lambda: self.board.version,
            "name": lambda: self.board.name,
            "elementCount": lambda: self.board.element_count,
            "itemCount": lambda: self.board.item_count,
            "previewUrl": lambda: get_preview_url(self.board),
            "creationTime": lambda: self.board.creation_time,
            "lastEditTime": lambda: self.board.last_edit_time,
            "doc": lambda: self.board.doc,
            "items": self.serialize_items,
            "folders": self.serialize_folders,
        }

    def serialize_folders(self) -> Any:
        from pinako.func import folders

        return [
            folders.serialize_micro_folder(link.folder)
            for link in self.board.board_folders
        ]

    def serialize_items(self) -> Any:
        return [
            items.serialize_item(item, self.auth_user, options=ITEM_FIELDS)
            for item in _board_items(self.board)
        ]


def serialize_board(
    board: model.Board, auth_user: model.User, options: List[str] = []
) -> rest.Response:
    return BoardSerializer(board, auth_user).serialize(options)


def try_get_board_by_id(board_id: int) -> Optional[model.Board]:
    return (
        db.session.query(model.Board)
        .filter(model.Board.board_id == board_id)
        .one_or_none()
    )


def get_board_by_id(board_id: int) -> model.Board:
    board = try_get_board_by_id(board_id)
    if not board:
        raise BoardNotFoundError("Board %r not found." % board_id)
    return board


def get_boards_by_ids(board_ids: List[int]) -> List[model.Board]:
    if not board_ids:
        return []
    found = (
        db.session.query(model.Board)
        .filter(model.Board.board_id.in_(board_ids))
        .all()
    )
    if len(found) != len(set(board_ids)):
        raise BoardNotFoundError("One of the boards does not exist.")
    return found


def get_all_boards() -> List[model.Board]:
    return (
        db.session.query(model.Board)
        .order_by(model.Board.last_edit_time.desc(), model.Board.board_id)
        .all()
    )


def validate_name(name: Optional[str]) -> str:
    name = (name or "").strip()
    if not name:
        raise InvalidBoardNameError("Name cannot be empty.")
    if util.value_exceeds_column_size(name, model.Board.name):
        raise InvalidBoardNameError("Name is too long.")
    return name


def _is_number(value: Any) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
    )


def _validate_drawn_fields(element: Dict[str, Any]) -> None:
    """Check the fields of text, strokes, arrows and palettes."""
    element_id = element["id"]
    kind = element["type"]
    if kind == "palette":
        colors = element.get("colors")
        if (
            not isinstance(colors, list)
            or not 1 <= len(colors) <= MAX_PALETTE_COLORS
            or not all(
                isinstance(c, str) and re.fullmatch(r"#[0-9a-f]{6}", c)
                for c in colors
            )
        ):
            raise InvalidBoardDocError(
                "Element %r needs 1 to %d colours (#rrggbb)."
                % (element_id, MAX_PALETTE_COLORS)
            )
        if "codes" in element and not isinstance(element["codes"], bool):
            raise InvalidBoardDocError(
                "Element %r needs true or false for 'codes'." % element_id
            )
    if kind == "text" and "text" in element:
        text = element["text"]
        if not isinstance(text, str) or len(text) > MAX_TEXT_LENGTH:
            raise InvalidBoardDocError(
                "Element %r needs text of at most %d characters."
                % (element_id, MAX_TEXT_LENGTH)
            )
    if (
        kind == "text"
        and "background" in element
        and not isinstance(element["background"], str)
    ):
        raise InvalidBoardDocError(
            "Element %r needs a colour for 'background'." % element_id
        )
    if kind in ("path", "arrow"):
        points = element.get("points")
        wanted = 4 if kind == "arrow" else None
        if (
            not isinstance(points, list)
            or len(points) < 2
            or len(points) % 2 != 0
            or len(points) > MAX_POINTS * 2
            or (wanted is not None and len(points) != wanted)
            or not all(_is_number(point) for point in points)
        ):
            raise InvalidBoardDocError(
                "Element %r needs a list of points (x, y pairs)." % element_id
            )
    if kind == "arrow":
        for key in ("start", "end"):
            value = element.get(key)
            if key in element and (
                not isinstance(value, str) or len(value) > 64
            ):
                raise InvalidBoardDocError(
                    "Element %r needs an element id for %r."
                    % (element_id, key)
                )


def _validate_structure(elements: List[Dict[str, Any]]) -> None:
    """Check lock, hide, names and which frame or group an element is in."""
    kinds = {e["id"]: e["type"] for e in elements}
    for element in elements:
        element_id = element["id"]
        kind = element["type"]
        for key in ("locked", "hidden"):
            if key in element and not isinstance(element[key], bool):
                raise InvalidBoardDocError(
                    "Element %r needs true or false for %r."
                    % (element_id, key)
                )
        if "name" in element and (
            not isinstance(element["name"], str)
            or len(element["name"]) > MAX_NAME_LENGTH
        ):
            raise InvalidBoardDocError(
                "Element %r needs a name of at most %d characters."
                % (element_id, MAX_NAME_LENGTH)
            )
        if "parent" not in element:
            continue
        parent = element["parent"]
        parent_kind = kinds.get(parent) if isinstance(parent, str) else None
        # a frame holds elements and groups; a group holds elements; a frame
        # is never inside anything
        allowed = (
            (parent_kind == "frame" and kind != "frame")
            or (parent_kind == "group" and kind not in ("frame", "group"))
        ) and parent != element_id
        if not allowed:
            raise InvalidBoardDocError(
                "Element %r is in %r, which is not a frame or group it can be in."
                % (element_id, parent)
            )


def validate_doc(doc: Any) -> Dict[str, Any]:
    if not isinstance(doc, dict):
        raise InvalidBoardDocError("The board must be an object.")
    elements = doc.get("elements")
    if not isinstance(elements, list):
        raise InvalidBoardDocError("The board needs a list of elements.")
    for key in ("snap", "guides"):
        if key in doc and not isinstance(doc[key], bool):
            raise InvalidBoardDocError("%r must be true or false." % key)
    if len(elements) > MAX_ELEMENTS:
        raise InvalidBoardDocError(
            "A board can have at most %d elements." % MAX_ELEMENTS
        )
    seen = set()
    for element in elements:
        if not isinstance(element, dict):
            raise InvalidBoardDocError("Every element must be an object.")
        element_id = element.get("id")
        if (
            not isinstance(element_id, str)
            or not element_id
            or len(element_id) > 64
        ):
            raise InvalidBoardDocError("Every element needs an id.")
        if element_id in seen:
            raise InvalidBoardDocError(
                "Duplicate element id: %r." % element_id
            )
        seen.add(element_id)
        if element.get("type") not in ELEMENT_TYPES:
            raise InvalidBoardDocError(
                "Invalid element type: %r. Valid types: %r."
                % (element.get("type"), list(ELEMENT_TYPES))
            )
        for key in ("x", "y"):
            if not _is_number(element.get(key)):
                raise InvalidBoardDocError(
                    "Element %r needs a number for %r." % (element_id, key)
                )
        if element["type"] == "item" and (
            not isinstance(element.get("item"), int)
            or isinstance(element.get("item"), bool)
        ):
            raise InvalidBoardDocError(
                "Element %r needs an item id." % element_id
            )
        for key in ("flipX", "flipY"):
            if key in element and not isinstance(element[key], bool):
                raise InvalidBoardDocError(
                    "Element %r needs true or false for %r."
                    % (element_id, key)
                )
        if "opacity" in element and not (
            _is_number(element["opacity"]) and 0 <= element["opacity"] <= 1
        ):
            raise InvalidBoardDocError(
                "Element %r needs an opacity from 0 to 1." % element_id
            )
        _validate_drawn_fields(element)
    _validate_structure(elements)
    size = len(json.dumps(doc, separators=(",", ":")).encode("utf-8"))
    if size > MAX_DOC_BYTES:
        raise InvalidBoardDocError("The board is too large.")
    return doc


def _sync(board: model.Board) -> None:
    """Refresh the counts and the item links from the doc."""
    elements = board.doc["elements"]
    wanted = {e["item"] for e in elements if e["type"] == "item"}
    if wanted:
        existing = {
            row[0]
            for row in db.session.query(model.Item.item_id).filter(
                model.Item.item_id.in_(wanted)
            )
        }
    else:
        existing = set()
    board.element_count = len(elements)
    board.item_count = len(wanted)
    have = {link.item_id for link in board.board_items}
    for link in list(board.board_items):
        if link.item_id not in existing:
            board.board_items.remove(link)
    for item_id in sorted(existing - have):
        board.board_items.append(model.BoardItem(item_id=item_id))


def set_doc(board: model.Board, doc: Any) -> None:
    board.doc = validate_doc(doc)
    _sync(board)


def create_board(
    name: str = DEFAULT_NAME, doc: Optional[Dict[str, Any]] = None
) -> model.Board:
    board = model.Board()
    board.name = validate_name(name)
    now = util.utcnow()
    board.creation_time = now
    board.last_edit_time = now
    board.has_preview = False
    board.element_count = 0
    board.item_count = 0
    board.doc = empty_doc()
    if doc is not None:
        board.doc = validate_doc(doc)
    db.session.add(board)
    db.session.flush()
    _sync(board)
    return board


def duplicate_board(board: model.Board) -> model.Board:
    return create_board(
        name=_copy_name(board.name),
        doc=json.loads(json.dumps(board.doc)),
    )


def _copy_name(name: str) -> str:
    return (name + " copy")[:MAX_NAME_LENGTH]


def touch(board: model.Board) -> None:
    board.last_edit_time = util.utcnow()


def delete_board(board: model.Board) -> None:
    files.delete(get_preview_path(board))
    db.session.delete(board)


def _bounds_right_top(elements: List[Dict[str, Any]]) -> Any:
    right, top = None, None
    for element in elements:
        w = element.get("w") if _is_number(element.get("w")) else 0
        edge = element["x"] + w
        right = edge if right is None else max(right, edge)
        top = element["y"] if top is None else min(top, element["y"])
    return right, top


def append_items(board: model.Board, new_items: List[model.Item]) -> int:
    """Place items in rows to the right of what is on the board already."""
    # a copy: changing the stored list in place would hide the change
    elements = list(board.doc["elements"])
    present = {e["item"] for e in elements if e["type"] == "item"}
    todo = [item for item in new_items if item.item_id not in present]
    if not todo:
        return 0
    if len(elements) + len(todo) > MAX_ELEMENTS:
        raise InvalidBoardDocError(
            "A board can have at most %d elements." % MAX_ELEMENTS
        )
    right, top = _bounds_right_top(elements)
    start_x = 0 if right is None else right + PLACED_GAP * 2
    start_y = 0 if top is None else top
    x, y, row_height = start_x, start_y, 0
    used = {e["id"] for e in elements}
    counter = len(elements)
    for item in todo:
        width = item.canvas_width or PLACED_ITEM_SIZE
        height = item.canvas_height or PLACED_ITEM_SIZE
        scale = PLACED_ITEM_SIZE / max(width, height)
        w, h = round(width * scale), round(height * scale)
        if x > start_x and x + w > start_x + PLACED_ROW_WIDTH:
            x = start_x
            y += row_height + PLACED_GAP
            row_height = 0
        counter += 1
        element_id = "i%d" % counter
        while element_id in used:
            counter += 1
            element_id = "i%d" % counter
        used.add(element_id)
        elements.append(
            {
                "id": element_id,
                "type": "item",
                "item": item.item_id,
                "x": x,
                "y": y,
                "w": w,
                "h": h,
                "rotation": 0,
            }
        )
        x += w + PLACED_GAP
        row_height = max(row_height, h)
    board.doc = dict(board.doc, elements=elements)
    _sync(board)
    return len(todo)


def save_preview(board: model.Board, content: bytes) -> None:
    if not content:
        raise InvalidBoardPreviewError("The preview is empty.")
    if len(content) > MAX_PREVIEW_BYTES:
        raise InvalidBoardPreviewError("The preview is too large.")
    if content[:4] != b"RIFF" or content[8:12] != b"WEBP":
        raise InvalidBoardPreviewError("The preview must be a WebP image.")
    files.save(get_preview_path(board), content)
    board.has_preview = True
