import re
from typing import Any, Callable, Dict, List, Optional

import sqlalchemy as sa

from pinako import db, errors, model, rest
from pinako.func import serialization, util


class FolderNotFoundError(errors.NotFoundError):
    pass


class InvalidFolderIdError(errors.ValidationError):
    pass


class InvalidFolderNameError(errors.ValidationError):
    pass


class InvalidFolderDescriptionError(errors.ValidationError):
    pass


class InvalidFolderKindError(errors.ValidationError):
    pass


class InvalidFolderParentError(errors.ValidationError):
    pass


class InvalidFolderQueryError(errors.ValidationError):
    pass


class InvalidFolderSortError(errors.ValidationError):
    pass


class InvalidFolderIconError(errors.ValidationError):
    pass


class InvalidFolderColorError(errors.ValidationError):
    pass


class InvalidFolderAutoTagsError(errors.ValidationError):
    pass


MAX_DESCRIPTION_LENGTH = 10000
ICON_REGEX = re.compile(r"^[a-z0-9-]{1,32}$")
COLOR_REGEX = re.compile(r"^#[0-9a-f]{6}$")


def _micro_item(item: Optional[model.Item]) -> Optional[rest.Response]:
    # local import: items imports this module
    from pinako.func import items

    if not item:
        return None
    return {
        "id": item.item_id,
        "thumbnailUrl": items.get_item_thumbnail_url(item),
    }


def _micro_tag(tag: model.Tag) -> rest.Response:
    from pinako.func import tags

    return {
        "names": [name.name for name in tag.names],
        "type": tag.type,
        "category": tags.get_category_name(tag),
        "usages": tag.item_count,
    }


def _sorted_tags(tag_list: List[model.Tag]) -> List[model.Tag]:
    from pinako.func import tags

    return tags.sort_tags(list(tag_list))


def _ancestors(folder: model.Folder) -> List[model.Folder]:
    """The folders above this one, nearest first."""
    result = []
    parent = folder.parent
    while parent is not None:
        result.append(parent)
        parent = parent.parent
    return result


def get_cover_item(folder: model.Folder) -> Optional[model.Item]:
    """The chosen cover, or else the first item of a regular folder."""
    if folder.cover_item:
        return folder.cover_item
    if folder.kind != model.Folder.KIND_FOLDER:
        return None
    row = (
        db.session.query(model.FolderItem)
        .join(model.Item)
        .filter(model.FolderItem.folder_id == folder.folder_id)
        .filter(model.Item.trashed_time == None)  # noqa: E711
        .order_by(
            model.FolderItem.added_time.desc(),
            model.FolderItem.item_id.desc(),
        )
        .first()
    )
    return row.item if row else None


class FolderSerializer(serialization.BaseSerializer):
    def __init__(self, folder: model.Folder) -> None:
        self.folder = folder

    def _serializers(self) -> Dict[str, Callable[[], Any]]:
        return {
            "id": lambda: self.folder.folder_id,
            "version": lambda: self.folder.version,
            "parent": lambda: self.folder.parent_id,
            "kind": lambda: self.folder.kind,
            "name": lambda: self.folder.name,
            "description": lambda: self.folder.description,
            "position": lambda: self.folder.position,
            "query": lambda: self.folder.query,
            "sort": lambda: self.folder.sort,
            "icon": lambda: self.folder.icon,
            "color": lambda: self.folder.color,
            "itemCount": self.serialize_item_count,
            "treeItemCount": self.serialize_tree_item_count,
            "coverItem": lambda: _micro_item(get_cover_item(self.folder)),
            "autoTags": self.serialize_auto_tags,
            "inheritedAutoTags": self.serialize_inherited_auto_tags,
            "creationTime": lambda: self.folder.creation_time,
            "lastEditTime": lambda: self.folder.last_edit_time,
        }

    def serialize_item_count(self) -> Any:
        if self.folder.kind == model.Folder.KIND_SMART:
            return count_smart_items(self.folder)
        return self.folder.item_count

    def serialize_auto_tags(self) -> Any:
        return [_micro_tag(tag) for tag in _sorted_tags(self.folder.auto_tags)]

    def serialize_inherited_auto_tags(self) -> Any:
        result = []
        seen = {tag.tag_id for tag in self.folder.auto_tags}
        for ancestor in _ancestors(self.folder):
            for tag in _sorted_tags(ancestor.auto_tags):
                if tag.tag_id in seen:
                    continue
                seen.add(tag.tag_id)
                result.append(
                    {
                        "tag": _micro_tag(tag),
                        "folder": serialize_micro_folder(ancestor),
                    }
                )
        return result

    def serialize_tree_item_count(self) -> Any:
        if self.folder.kind == model.Folder.KIND_SMART:
            return None
        return self.folder.tree_item_count


def count_smart_items(folder: model.Folder) -> Optional[int]:
    """How many items a smart folder's search finds (None if it can't run)."""
    from pinako import search

    global _item_search_executor
    if _item_search_executor is None:
        _item_search_executor = search.Executor(
            search.configs.ItemSearchConfig()
        )
    try:
        count, _ = _item_search_executor.execute(folder.query or "", 0, 0)
    except errors.BaseError:
        return None
    return count


_item_search_executor = None  # type: Any


def serialize_folder(
    folder: Optional[model.Folder], options: List[str] = []
) -> Optional[rest.Response]:
    if not folder:
        return None
    return FolderSerializer(folder).serialize(options)


def serialize_micro_folder(folder: model.Folder) -> rest.Response:
    return {
        "id": folder.folder_id,
        "name": folder.name,
        "kind": folder.kind,
        "icon": folder.icon,
        "color": folder.color,
    }


def try_get_folder_by_id(folder_id: int) -> Optional[model.Folder]:
    return (
        db.session.query(model.Folder)
        .filter(model.Folder.folder_id == folder_id)
        .one_or_none()
    )


def get_folder_by_id(folder_id: int) -> model.Folder:
    folder = try_get_folder_by_id(folder_id)
    if not folder:
        raise FolderNotFoundError("Folder %r not found." % folder_id)
    return folder


def get_folders_by_ids(folder_ids: List[int]) -> List[model.Folder]:
    if not folder_ids:
        return []
    return (
        db.session.query(model.Folder)
        .filter(model.Folder.folder_id.in_(folder_ids))
        .all()
    )


def get_all_folders() -> List[model.Folder]:
    return (
        db.session.query(model.Folder)
        .order_by(
            model.Folder.parent_id.asc().nulls_first(),
            model.Folder.position.asc(),
            model.Folder.name.asc(),
        )
        .all()
    )


def _next_sibling_position(parent_id: Optional[int]) -> int:
    current = (
        db.session.query(sa.func.max(model.Folder.position))
        .filter(model.Folder.parent_id == parent_id)
        .scalar()
    )
    return 0 if current is None else current + 1


def create_folder(
    name: str,
    parent_id: Optional[int] = None,
    kind: str = model.Folder.KIND_FOLDER,
    query: Optional[str] = None,
) -> model.Folder:
    if kind not in model.Folder.KINDS:
        raise InvalidFolderKindError(
            "Invalid folder kind: %r. Valid kinds: %r."
            % (kind, list(model.Folder.KINDS))
        )
    folder = model.Folder()
    folder.kind = kind
    folder.creation_time = util.utcnow()
    update_folder_name(folder, name)
    update_folder_parent(folder, parent_id)
    folder.position = _next_sibling_position(folder.parent_id)
    if kind == model.Folder.KIND_SMART:
        update_folder_query(folder, query or "")
    elif query:
        raise InvalidFolderQueryError("Only smart folders have a query.")
    return folder


def update_folder_name(folder: model.Folder, name: str) -> None:
    assert folder
    name = (name or "").strip()
    if not name:
        raise InvalidFolderNameError("Name cannot be empty.")
    if util.value_exceeds_column_size(name, model.Folder.name):
        raise InvalidFolderNameError("Name is too long.")
    folder.name = name


def update_folder_description(
    folder: model.Folder, description: Optional[str]
) -> None:
    assert folder
    if description and len(description) > MAX_DESCRIPTION_LENGTH:
        raise InvalidFolderDescriptionError("Description is too long.")
    folder.description = description or None


def update_folder_parent(
    folder: model.Folder, parent_id: Optional[int]
) -> None:
    """Move a folder under another one (None for the top level)."""
    assert folder
    if parent_id is None:
        folder.parent = None
        folder.parent_id = None
        return
    parent = try_get_folder_by_id(parent_id)
    if not parent:
        raise InvalidFolderParentError(
            "Parent folder %r not found." % parent_id
        )
    if parent.kind != model.Folder.KIND_FOLDER:
        raise InvalidFolderParentError("Nothing can go inside a smart folder.")
    ancestor = parent  # type: Optional[model.Folder]
    while ancestor is not None:
        if folder.folder_id and ancestor.folder_id == folder.folder_id:
            raise InvalidFolderParentError(
                "A folder cannot be moved into itself or its subfolders."
            )
        ancestor = ancestor.parent
    folder.parent = parent
    folder.parent_id = parent.folder_id


def update_folder_position(folder: model.Folder, position: int) -> None:
    assert folder
    folder.position = position


def update_folder_query(folder: model.Folder, query: str) -> None:
    """Set a smart folder's search query, checking that it runs."""
    from pinako.search.parser import Parser

    assert folder
    if folder.kind != model.Folder.KIND_SMART:
        raise InvalidFolderQueryError("Only smart folders have a query.")
    query = (query or "").strip()
    if not query:
        raise InvalidFolderQueryError("A smart folder needs a query.")
    try:
        Parser().parse(query)
    except errors.SearchError as ex:
        raise InvalidFolderQueryError("Invalid query: %s" % ex) from ex
    folder.query = query


def _valid_sort_names() -> List[str]:
    from pinako import search

    names = list(search.configs.ItemSearchConfig().sort_columns.keys())
    return names


def update_folder_sort(folder: model.Folder, sort: Optional[str]) -> None:
    """Default sort of the folder's items: a sort token like "file-size"."""
    assert folder
    sort = (sort or "").strip()
    if not sort:
        folder.sort = None
        return
    name, _, order = sort.partition(",")
    if name not in _valid_sort_names() or order not in ("", "asc", "desc"):
        raise InvalidFolderSortError(
            "Invalid sort: %r. Use an item sort name such as %r, "
            "optionally followed by ,asc or ,desc." % (sort, "file-size")
        )
    if util.value_exceeds_column_size(sort, model.Folder.sort):
        raise InvalidFolderSortError("Sort is too long.")
    folder.sort = sort


def update_folder_icon(folder: model.Folder, icon: Optional[str]) -> None:
    """The folder's icon name, e.g. "star"; empty resets to the default."""
    icon = (icon or "").strip()
    if not icon:
        folder.icon = None
        return
    if not ICON_REGEX.match(icon):
        raise InvalidFolderIconError(
            "Invalid icon: %r. Use an icon name such as %r." % (icon, "star")
        )
    folder.icon = icon


def update_folder_color(folder: model.Folder, color: Optional[str]) -> None:
    """The folder's colour as "#rrggbb"; empty resets to the default."""
    color = (color or "").strip().lower()
    if not color:
        folder.color = None
        return
    if not COLOR_REGEX.match(color):
        raise InvalidFolderColorError(
            "Invalid colour: %r. Use a hex colour such as %r."
            % (color, "#3b6fe0")
        )
    folder.color = color


def update_folder_cover(folder: model.Folder, item_id: Optional[int]) -> None:
    from pinako.func import items

    assert folder
    if item_id is None:
        folder.cover_item = None
        folder.cover_item_id = None
        return
    item = items.get_item_by_id(item_id)
    folder.cover_item = item
    folder.cover_item_id = item.item_id


def _verify_regular(folder: model.Folder) -> None:
    if folder.kind != model.Folder.KIND_FOLDER:
        raise InvalidFolderKindError(
            "Items can only be filed into regular folders, "
            "not smart folders."
        )


def _get_folder_item(
    folder: model.Folder, item: model.Item
) -> Optional[model.FolderItem]:
    return (
        db.session.query(model.FolderItem)
        .filter(model.FolderItem.folder_id == folder.folder_id)
        .filter(model.FolderItem.item_id == item.item_id)
        .one_or_none()
    )


def add_items(
    folder: model.Folder, items: List[model.Item]
) -> List[model.Item]:
    """File items into a folder. Filing an item takes it out of the Inbox.

    The items get the folder's auto-tags; returns those whose tags changed.
    """
    assert folder
    _verify_regular(folder)
    now = util.utcnow()
    added = []
    for item in items:
        if _get_folder_item(folder, item):
            continue
        added.append(item)
        folder_item = model.FolderItem()
        folder_item.folder = folder
        folder_item.item = item
        folder_item.added_time = now
        db.session.add(folder_item)
        item.inbox = False
    db.session.flush()
    return apply_auto_tags(added, [folder])


def remove_items(folder: model.Folder, items: List[model.Item]) -> None:
    assert folder
    item_ids = [item.item_id for item in items]
    if not item_ids:
        return
    (
        db.session.query(model.FolderItem)
        .filter(model.FolderItem.folder_id == folder.folder_id)
        .filter(model.FolderItem.item_id.in_(item_ids))
        .delete(synchronize_session=False)
    )
    db.session.expire(folder)
    db.session.flush()


def add_boards(
    folder: model.Folder,
    boards: List[model.Board],
    from_folder: Optional[model.Folder] = None,
) -> int:
    """File boards into a folder; with from_folder, take them out of it.

    Doesn't touch the boards themselves (version, last edit time), so an
    open board editor isn't disturbed. Returns how many were newly filed.
    """
    assert folder
    if folder.kind != model.Folder.KIND_FOLDER:
        raise InvalidFolderKindError(
            "Boards can only be filed into regular folders, "
            "not smart folders."
        )
    now = util.utcnow()
    added = 0
    for board in boards:
        if any(bf.folder_id == folder.folder_id for bf in board.board_folders):
            continue
        link = model.BoardFolder()
        link.folder_id = folder.folder_id
        link.added_time = now
        board.board_folders.append(link)
        added += 1
    if from_folder is not None and from_folder.folder_id != folder.folder_id:
        remove_boards(from_folder, boards)
    db.session.flush()
    return added


def remove_boards(folder: model.Folder, boards: List[model.Board]) -> None:
    assert folder
    for board in boards:
        board.board_folders = [
            bf
            for bf in board.board_folders
            if bf.folder_id != folder.folder_id
        ]
    db.session.flush()


def update_item_folders(item: model.Item, folder_ids: List[int]) -> bool:
    """Set exactly which folders an item is filed in.

    Returns whether the item got new auto-tags from folders it was filed in.
    """
    assert item
    folder_ids = list(dict.fromkeys(int(fid) for fid in folder_ids))
    folders = get_folders_by_ids(folder_ids)
    if len(folders) != len(folder_ids):
        raise InvalidFolderIdError("One of the folders does not exist.")
    for folder in folders:
        _verify_regular(folder)
    current = (
        db.session.query(model.FolderItem)
        .filter(model.FolderItem.item_id == item.item_id)
        .all()
        if item.item_id
        else []
    )
    for folder_item in current:
        if folder_item.folder_id not in folder_ids:
            db.session.delete(folder_item)
    current_ids = [fp.folder_id for fp in current]
    tagged = False
    for folder in folders:
        if folder.folder_id not in current_ids:
            tagged = bool(add_items(folder, [item])) or tagged
    db.session.flush()
    return tagged


def get_item_folders(item: model.Item) -> List[model.Folder]:
    if not item.item_id:
        return []
    return (
        db.session.query(model.Folder)
        .join(model.FolderItem)
        .filter(model.FolderItem.item_id == item.item_id)
        .order_by(model.Folder.name.asc())
        .all()
    )


def get_auto_tags(folder: model.Folder) -> List[model.Tag]:
    """Tags an item filed here gets: the folder's own and its parents'."""
    result = []  # type: List[model.Tag]
    seen = set()  # type: Set[int]
    for source in [folder] + _ancestors(folder):
        for tag in source.auto_tags:
            if tag.tag_id not in seen:
                seen.add(tag.tag_id)
                result.append(tag)
    return result


def _with_implications(tag_list: List[model.Tag]) -> List[model.Tag]:
    result = []  # type: List[model.Tag]
    seen = set()  # type: Set[int]
    pending = list(tag_list)
    while pending:
        tag = pending.pop(0)
        if tag.tag_id in seen:
            continue
        seen.add(tag.tag_id)
        result.append(tag)
        pending.extend(tag.implications)
    return result


def apply_auto_tags(
    items: List[model.Item], folder_list: List[model.Folder]
) -> List[model.Item]:
    """Give items the auto-tags of the folders (and their parents).

    Tags are added, never removed. Implied tags come along. Returns the
    items that got at least one new tag.
    """
    auto_tags = []  # type: List[model.Tag]
    for folder in folder_list:
        auto_tags.extend(get_auto_tags(folder))
    return _add_tags(items, _with_implications(auto_tags))


def _add_tags(
    items: List[model.Item], auto_tags: List[model.Tag]
) -> List[model.Item]:
    if not auto_tags:
        return []
    changed = []
    for item in items:
        have = {tag.tag_id for tag in item.tags}
        missing = [tag for tag in auto_tags if tag.tag_id not in have]
        if missing:
            item.tags = list(item.tags) + missing
            changed.append(item)
    if changed:
        db.session.flush()
    return changed


def tag_tree_items(folder: model.Folder) -> List[model.Item]:
    """Give every item in the folder and its subfolders the auto-tags.

    Each subfolder's items also get that subfolder's own auto-tags, which
    they would have got when filed. Returns the items that changed.
    """
    changed = {}  # type: Dict[int, model.Item]
    for sub in [folder] + _descendants(folder):
        own_tags = _with_implications(get_auto_tags(sub))
        missing = _direct_items_missing(sub, own_tags)
        for item in _add_tags(missing, own_tags):
            changed[item.item_id] = item
    return list(changed.values())


def _descendants(folder: model.Folder) -> List[model.Folder]:
    result = []
    pending = list(folder.children)
    while pending:
        child = pending.pop(0)
        result.append(child)
        pending.extend(child.children)
    return result


def _direct_items_missing(
    folder: model.Folder, tag_list: List[model.Tag]
) -> List[model.Item]:
    """Items filed directly in the folder lacking any of the tags."""
    tag_ids = [tag.tag_id for tag in tag_list]
    if not tag_ids:
        return []
    have = (
        sa.select(sa.func.count(model.ItemTag.tag_id))
        .where(model.ItemTag.item_id == model.Item.item_id)
        .where(model.ItemTag.tag_id.in_(tag_ids))
        .correlate(model.Item)
        .scalar_subquery()
    )
    return (
        db.session.query(model.Item)
        .join(model.FolderItem, model.FolderItem.item_id == model.Item.item_id)
        .filter(model.FolderItem.folder_id == folder.folder_id)
        .filter(have < len(tag_ids))
        .order_by(model.Item.item_id)
        .all()
    )


def update_folder_auto_tags(
    folder: model.Folder, tag_names: List[str]
) -> List[model.Tag]:
    """Set the folder's own auto-tags. Returns tags that had to be created.

    Doesn't tag any items: call tag_tree_items() after flushing.
    """
    from pinako.func import tags

    assert folder
    if folder.kind != model.Folder.KIND_FOLDER:
        raise InvalidFolderAutoTagsError(
            "Only regular folders can have auto-tags."
        )
    names = [name.strip() for name in tag_names if name and name.strip()]
    existing, new = tags.get_or_create_tags_by_names(names)
    folder.auto_tags = existing + new
    return new


def build_item_query(folder: model.Folder, extra_query: str = "") -> str:
    """The item search query that lists a folder's contents."""
    extra_query = (extra_query or "").strip()
    if folder.kind == model.Folder.KIND_SMART:
        parts = [folder.query or ""]
    else:
        parts = ["folder:%d" % folder.folder_id]
    has_sort = any(
        token.startswith("sort:") or token.startswith("-sort:")
        for token in (folder.query or "").split() + extra_query.split()
    )
    if not has_sort:
        if folder.sort:
            parts.append("sort:" + folder.sort)
    parts.append(extra_query)
    return " ".join(part for part in parts if part)


def delete(folder: model.Folder) -> None:
    """Delete a folder and its subfolders; the items stay."""
    assert folder
    db.session.delete(folder)
