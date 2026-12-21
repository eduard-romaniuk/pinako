from typing import Dict, List, Optional

from pinako import model, rest, search
from pinako.func import (
    auth,
    boards,
    folders,
    items,
    serialization,
    snapshots,
    util,
    versions,
)

_item_search_config = search.configs.ItemSearchConfig()
_item_search_executor = search.Executor(_item_search_config)


def _get_folder(params: Dict[str, str]) -> model.Folder:
    try:
        folder_id = int(params["folder_id"])
    except (TypeError, ValueError) as ex:
        raise folders.InvalidFolderIdError(
            "Invalid folder ID: %r." % params["folder_id"]
        ) from ex
    return folders.get_folder_by_id(folder_id)


def _serialize(ctx: rest.Context, folder: model.Folder) -> rest.Response:
    return folders.serialize_folder(
        folder, options=serialization.get_serialization_options(ctx)
    )


def _get_optional_int(ctx: rest.Context, name: str) -> Optional[int]:
    if ctx.get_param_as_string(name, default="") == "":
        return None
    return ctx.get_param_as_int(name)


def _update_look(ctx: rest.Context, folder: model.Folder) -> None:
    # null and "" reset to the default look
    if ctx.has_param("icon"):
        folders.update_folder_icon(folder, ctx.get_param_as_string("icon"))
    if ctx.has_param("color"):
        folders.update_folder_color(folder, ctx.get_param_as_string("color"))


def _record_tagged(ctx: rest.Context, changed: List[model.Item]) -> None:
    """Bump versions and write history for items that got auto-tags."""
    for item in changed:
        versions.bump_version(item)
        item.last_edit_time = util.utcnow()
    ctx.session.flush()
    for item in changed:
        snapshots.modify(item, ctx.user)


@rest.routes.get("/folders/?")
def get_folders(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """All folders as a flat list; parent ids describe the tree."""
    auth.verify_privilege(ctx.user, "folders:list")
    return {
        "results": [
            _serialize(ctx, folder) for folder in folders.get_all_folders()
        ]
    }


@rest.routes.post("/folders/?")
def create_folder(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "folders:create")
    folder = folders.create_folder(
        name=ctx.get_param_as_string("name"),
        parent_id=_get_optional_int(ctx, "parent"),
        kind=ctx.get_param_as_string("kind", default=model.Folder.KIND_FOLDER),
        query=ctx.get_param_as_string("query", default=""),
    )
    if ctx.has_param("description"):
        folders.update_folder_description(
            folder, ctx.get_param_as_string("description")
        )
    if ctx.has_param("sort"):
        folders.update_folder_sort(folder, ctx.get_param_as_string("sort"))
    if ctx.has_param("position"):
        folders.update_folder_position(
            folder, ctx.get_param_as_int("position")
        )
    _update_look(ctx, folder)
    ctx.session.add(folder)
    ctx.session.flush()
    ctx.session.commit()
    return _serialize(ctx, folder)


@rest.routes.get("/folder/(?P<folder_id>[^/]+)/?")
def get_folder(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "folders:view")
    return _serialize(ctx, _get_folder(params))


@rest.routes.put("/folder/(?P<folder_id>[^/]+)/?")
def update_folder(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    folder = _get_folder(params)
    versions.verify_version(folder, ctx)
    versions.bump_version(folder)
    auth.verify_privilege(ctx.user, "folders:edit")
    if ctx.has_param("name"):
        folders.update_folder_name(folder, ctx.get_param_as_string("name"))
    if ctx.has_param("description"):
        folders.update_folder_description(
            folder, ctx.get_param_as_string("description")
        )
    if ctx.has_param("parent"):
        folders.update_folder_parent(folder, _get_optional_int(ctx, "parent"))
    if ctx.has_param("position"):
        folders.update_folder_position(
            folder, ctx.get_param_as_int("position")
        )
    if ctx.has_param("query"):
        folders.update_folder_query(folder, ctx.get_param_as_string("query"))
    if ctx.has_param("sort"):
        folders.update_folder_sort(folder, ctx.get_param_as_string("sort"))
    _update_look(ctx, folder)
    if ctx.has_param("coverItem"):
        folders.update_folder_cover(
            folder, _get_optional_int(ctx, "coverItem")
        )
    retag = ctx.has_param("parent")
    if ctx.has_param("autoTags"):
        auth.verify_privilege(ctx.user, "folders:edit:auto-tags")
        new_tags = folders.update_folder_auto_tags(
            folder, ctx.get_param_as_string_list("autoTags")
        )
        if new_tags:
            auth.verify_privilege(ctx.user, "tags:create")
            ctx.session.flush()
            for tag in new_tags:
                snapshots.create(tag, ctx.user)
        retag = True
    folder.last_edit_time = util.utcnow()
    ctx.session.flush()
    tagged = []  # type: List[model.Item]
    if retag:
        # new auto-tags, or new parents after a move: tag what's inside
        tagged = folders.tag_tree_items(folder)
        _record_tagged(ctx, tagged)
    ctx.session.commit()
    ret = _serialize(ctx, folder)
    ret["taggedItems"] = len(tagged)
    return ret


@rest.routes.delete("/folder/(?P<folder_id>[^/]+)/?")
def delete_folder(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    folder = _get_folder(params)
    versions.verify_version(folder, ctx)
    auth.verify_privilege(ctx.user, "folders:delete")
    folders.delete(folder)
    ctx.session.commit()
    return {}


@rest.routes.get("/folder/(?P<folder_id>[^/]+)/items/?")
def get_folder_items(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    """A folder's items in its order, or a smart folder's search results.

    Takes the same query/offset/limit parameters as GET /items; the query
    narrows the folder down further.
    """
    auth.verify_privilege(ctx.user, "folders:view")
    auth.verify_privilege(ctx.user, "items:list")
    folder = _get_folder(params)
    query = folders.build_item_query(
        folder, ctx.get_param_as_string("query", default="")
    )
    offset = ctx.get_param_as_int("offset", default=0, min=0)
    limit = ctx.get_param_as_int("limit", default=100, min=1, max=100)
    count, entities = _item_search_executor.execute(query, offset, limit)
    options = serialization.get_serialization_options(ctx)
    return {
        "query": query,
        "offset": offset,
        "limit": limit,
        "total": count,
        "results": [
            items.serialize_item(item, ctx.user, options=options)
            for item in entities
        ],
    }


@rest.routes.post("/folder/(?P<folder_id>[^/]+)/items/?")
def add_folder_items(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    """File items into the folder: {"items": [ids]}."""
    folder = _get_folder(params)
    auth.verify_privilege(ctx.user, "items:edit:folders")
    item_ids = ctx.get_param_as_int_list("items")
    tagged = folders.add_items(folder, _get_items(item_ids))
    _record_tagged(ctx, tagged)
    ctx.session.commit()
    return _serialize(ctx, folder)


@rest.routes.delete("/folder/(?P<folder_id>[^/]+)/items/?")
def remove_folder_items(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    """Take items out of the folder: {"items": [ids]}."""
    folder = _get_folder(params)
    auth.verify_privilege(ctx.user, "items:edit:folders")
    item_ids = ctx.get_param_as_int_list("items")
    folders.remove_items(folder, _get_items(item_ids))
    ctx.session.commit()
    return _serialize(ctx, folder)


def _get_items(item_ids):
    found = items.get_items_by_ids(item_ids)
    if len(found) != len(set(item_ids)):
        raise items.ItemNotFoundError("One of the items does not exist.")
    return found


@rest.routes.post("/folder/(?P<folder_id>[^/]+)/boards/?")
def add_folder_boards(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    """File boards into the folder: {"boards": [ids], "from": folder id?}.

    With "from", the boards leave that folder in the same step (a move).
    """
    folder = _get_folder(params)
    auth.verify_privilege(ctx.user, "boards:edit:folders")
    board_ids = ctx.get_param_as_int_list("boards")
    from_id = _get_optional_int(ctx, "from")
    from_folder = folders.get_folder_by_id(from_id) if from_id else None
    folders.add_boards(
        folder, boards.get_boards_by_ids(board_ids), from_folder
    )
    ctx.session.commit()
    return _serialize(ctx, folder)


@rest.routes.delete("/folder/(?P<folder_id>[^/]+)/boards/?")
def remove_folder_boards(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    """Take boards out of the folder: {"boards": [ids]}."""
    folder = _get_folder(params)
    auth.verify_privilege(ctx.user, "boards:edit:folders")
    board_ids = ctx.get_param_as_int_list("boards")
    folders.remove_boards(folder, boards.get_boards_by_ids(board_ids))
    ctx.session.commit()
    return _serialize(ctx, folder)
