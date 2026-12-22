"""What a set of selected items has in common, and edits to all of them."""

from collections import Counter
from typing import Dict, List, Optional, Tuple

import sqlalchemy as sa

from pinako import db, errors, model, rest
from pinako.func import downloads, folders, items, tags


class ItemSummaryError(errors.ValidationError):
    pass


def _load(item_ids: List[int]) -> List[model.Item]:
    ids = list(dict.fromkeys(item_ids))
    if not ids:
        raise ItemSummaryError("No items given.")
    limit = downloads.get_max_items()
    if len(ids) > limit:
        raise ItemSummaryError("At most %d items at a time." % limit)
    found = (
        db.session.query(model.Item).filter(model.Item.item_id.in_(ids)).all()
    )
    if len(found) != len(ids):
        missing = sorted(set(ids) - {item.item_id for item in found})
        raise items.ItemNotFoundError("Item %r not found." % missing[0])
    return found


def _lock(item_ids: List[int]) -> None:
    """Make other changes to these items wait until this one is saved.

    Two edits sent right after each other would otherwise start from the same
    version, and the second would fail. Call it before loading the items, so
    they are read as the other edit left them.
    """
    db.session.query(model.Item.item_id).filter(
        model.Item.item_id.in_(item_ids)
    ).order_by(model.Item.item_id).with_for_update().all()


def _iso(value) -> Optional[str]:
    return value.isoformat() if value else None


def summarize(item_ids: List[int]) -> rest.Response:
    """Count, size, file types, dates, and each tag and folder with how
    many of the items have it."""
    found = _load(item_ids)
    ids = [item.item_id for item in found]

    types = Counter(
        (item.mime_type.split("/")[-1] or "bin").replace("jpeg", "jpg")
        for item in found
    )
    times = [item.creation_time for item in found]

    tag_rows = (
        db.session.query(model.ItemTag.tag_id, model.ItemTag.confirmed)
        .filter(model.ItemTag.item_id.in_(ids))
        .all()
    )
    tag_counts = Counter(row[0] for row in tag_rows)
    unconfirmed = Counter(row[0] for row in tag_rows if not row[1])
    tag_list = (
        db.session.query(model.Tag)
        .filter(model.Tag.tag_id.in_(list(tag_counts)))
        .all()
        if tag_counts
        else []
    )

    folder_rows = (
        db.session.query(model.FolderItem.folder_id, sa.func.count())
        .filter(model.FolderItem.item_id.in_(ids))
        .group_by(model.FolderItem.folder_id)
        .all()
    )
    folder_counts: Dict[int, int] = dict(folder_rows)
    folder_list = folders.get_folders_by_ids(list(folder_counts))

    return {
        "items": ids,
        "count": len(found),
        "totalSize": sum(item.file_size or 0 for item in found),
        "types": dict(types.most_common()),
        "animated": sum(
            1 for item in found if item.type == model.Item.TYPE_ANIMATION
        ),
        "inbox": sum(1 for item in found if item.inbox),
        "trashed": sum(1 for item in found if item.trashed_time),
        "firstTime": _iso(min(times)),
        "lastTime": _iso(max(times)),
        "tags": [
            {
                "names": [name.name for name in tag.names],
                "type": tag.type,
                "category": tags.get_category_name(tag),
                "usages": tag.item_count,
                "count": tag_counts[tag.tag_id],
                "unconfirmed": unconfirmed[tag.tag_id],
            }
            for tag in tags.sort_tags(tag_list)
        ],
        "folders": sorted(
            (
                {
                    **folders.serialize_micro_folder(folder),
                    "count": folder_counts[folder.folder_id],
                }
                for folder in folder_list
            ),
            key=lambda f: f["name"].lower(),
        ),
    }


def edit_tags(
    item_ids: List[int],
    add: List[str],
    remove: List[str],
    user: Optional[model.User],
) -> Tuple[List[model.Item], List[model.Tag]]:
    """Add and remove tags on every item in one go.

    Names are taken as they are, without type prefixes. Tags that the added
    ones imply come along, except those being removed. Items whose tags
    don't change are left alone. Returns the changed items and the tags
    this created.
    """
    _lock(item_ids)
    found = _load(item_ids)
    drop = {name.strip().lower() for name in remove if name.strip()}
    adding = [
        name
        for name in add
        if name.strip() and name.strip().lower() not in drop
    ]
    added = tags.get_tags_by_names(adding, prefixes=False)
    implied = tags.with_implications(
        added,
        skip=lambda tag: any(name.name.lower() in drop for name in tag.names),
    )[len(added) :]
    adding += [tag.names[0].name for tag in implied]
    changed = []
    created: List[model.Tag] = []
    for item in found:
        before = {tag.tag_id for tag in item.tags}
        keep = [
            tag.names[0].name
            for tag in item.tags
            if not drop & {name.name.lower() for name in tag.names}
        ]
        if len(keep) == len(before) and not adding:
            continue
        created += items.update_item_tags(
            item, keep + adding, prefixes=False
        )
        db.session.flush()
        if {tag.tag_id for tag in item.tags} != before:
            changed.append(item)
    return changed, created
