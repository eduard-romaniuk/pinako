from datetime import timedelta
from typing import Dict, List, Optional

import sqlalchemy as sa

from pinako import db, errors, model, rest, search
from pinako.func import (
    auth,
    autotag,
    colors,
    file_access,
    file_uploads,
    folders,
    item_summary,
    items,
    serialization,
    sites,
    snapshots,
    util,
    versions,
)

_search_executor_config = search.configs.ItemSearchConfig()
_search_executor = search.Executor(_search_executor_config)


def _get_item_id(params: Dict[str, str]) -> int:
    try:
        return int(params["item_id"])
    except TypeError as ex:
        raise items.InvalidItemIdError(
            "Invalid item ID: %r." % params["item_id"]
        ) from ex


def _get_item(params: Dict[str, str]) -> model.Item:
    return items.get_item_by_id(_get_item_id(params))


def _serialize_item(
    ctx: rest.Context, item: Optional[model.Item]
) -> rest.Response:
    return items.serialize_item(
        item, ctx.user, options=serialization.get_serialization_options(ctx)
    )


@rest.routes.get("/items/?")
def get_items(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "items:list")
    return _search_executor.execute_and_serialize(
        ctx, lambda item: _serialize_item(ctx, item)
    )


@rest.routes.get("/item-sources/sites/?")
def get_source_sites(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """The sites the library's sources come from, with how many items have a
    source from each, most first. Items in the trash don't count."""
    auth.verify_privilege(ctx.user, "items:list")
    count = sa.func.count(sa.distinct(model.ItemSource.item_id))
    rows = (
        db.session.query(model.ItemSource.site, count)
        .join(model.Item, model.Item.item_id == model.ItemSource.item_id)
        .filter(model.Item.trashed_time == None)  # noqa: E711
        .group_by(model.ItemSource.site)
        .order_by(count.desc(), model.ItemSource.site)
        .all()
    )
    return {
        "results": [
            {"site": site, "name": sites.site_name(site), "count": n}
            for site, n in rows
        ]
    }


@rest.routes.post("/items/summary/?")
def get_items_summary(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Count and total file size of everything a search query matches.

    With "items" (a list of ids) instead: the summary of those items,
    with every tag and folder and how many of them have it.
    """
    auth.verify_privilege(ctx.user, "items:list")
    if ctx.has_param("items"):
        return item_summary.summarize(ctx.get_param_as_int_list("items"))
    query = ctx.get_param_as_string("query", default="")
    count, total_size = _search_executor.aggregate(
        query,
        [
            sa.func.count(),
            sa.func.coalesce(sa.func.sum(model.Item.file_size), 0),
        ],
    )
    return {"query": query, "count": count, "totalSize": int(total_size)}


@rest.routes.post("/items/bulk/?")
def bulk_edit_items(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Add and remove tags on many items in one transaction."""
    auth.verify_privilege(ctx.user, "items:edit:tags")
    changed, new_tags = item_summary.edit_tags(
        ctx.get_param_as_int_list("items"),
        ctx.get_param_as_string_list("addTags", default=[]),
        ctx.get_param_as_string_list("removeTags", default=[]),
        ctx.user,
    )
    if new_tags:
        auth.verify_privilege(ctx.user, "tags:create")
        for tag in new_tags:
            snapshots.create(tag, ctx.user)
    now = util.utcnow()
    for item in changed:
        versions.bump_version(item)
        item.last_edit_time = now
    ctx.session.flush()
    for item in changed:
        snapshots.modify(item, ctx.user)
    ctx.session.commit()
    return {"changed": [item.item_id for item in changed]}


@rest.routes.post("/items/?")
def create_item(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "items:create")
    content = ctx.get_file("content")
    tag_names = ctx.get_param_as_string_list("tags", default=[])
    sources = ctx.get_param_as_string_list("sources", default=[])
    description = ctx.get_param_as_string("description", default="")
    # the uploaded file's name; its extension is dropped
    name = items.name_from_file_name(
        ctx.get_param_as_string("name", default="")
    )
    if ctx.has_param("contentUrl") and not sources:
        sources = [ctx.get_param_as_string("contentUrl", default="")]
    notes = ctx.get_param_as_list("notes", default=[])
    folder_ids = ctx.get_param_as_int_list("folders", default=[])
    # tags and sources that came with a page-URL import (gallery-dl)
    imported = file_uploads.get_metadata(
        ctx.get_param_as_string("contentToken", default="")
    )
    imported_tags = []  # type: List[model.Tag]
    if imported:
        if not sources:
            sources = imported.get("sources") or []
        if not ctx.has_param("description"):
            description = imported.get("description") or ""
        imported_tags = autotag.create_imported_tags(
            imported.get("tags") or {}, tag_names
        )

    item, new_tags = items.create_item(content, tag_names, ctx.user)
    new_tags = imported_tags + new_tags
    if len(new_tags):
        auth.verify_privilege(ctx.user, "tags:create")
    items.update_item_name(item, name)
    items.update_item_sources(item, sources)
    items.update_item_description(item, description)
    items.update_item_notes(item, notes)
    if ctx.has_file("thumbnail"):
        items.update_item_thumbnail(item, ctx.get_file("thumbnail"))
    ctx.session.add(item)
    ctx.session.flush()
    if folder_ids:
        auth.verify_privilege(ctx.user, "items:edit:folders")
        # filing on upload skips the Inbox
        folders.update_item_folders(item, folder_ids)
    if imported:
        autotag.mark_imported_tags(item, imported.get("tags") or {})
    create_snapshots_for_item(item, new_tags, ctx.user)
    if ctx.get_param_as_bool("autotag", default=False):
        # "Auto-tag after upload"; saucenao=false skips the lookup
        auth.verify_privilege(ctx.user, "items:autotag")
        autotag.queue_item(
            item,
            ctx.user,
            tagger=True,
            # imports already bring their sources and artist
            saucenao=not imported
            and ctx.get_param_as_bool("saucenao", default=True),
        )
    ctx.session.commit()
    return _serialize_item(ctx, item)


def create_snapshots_for_item(
    item: model.Item, new_tags: List[model.Tag], user: Optional[model.User]
):
    snapshots.create(item, user)
    for tag in new_tags:
        snapshots.create(tag, user)


@rest.routes.get("/item/(?P<item_id>[^/]+)/?")
def get_item(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "items:view")
    item = _get_item(params)
    return _serialize_item(ctx, item)


@rest.routes.put("/item/(?P<item_id>[^/]+)/?")
def update_item(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    item = _get_item(params)
    versions.verify_version(item, ctx)
    versions.bump_version(item)
    if ctx.has_file("content"):
        auth.verify_privilege(ctx.user, "items:edit:content")
        items.update_item_content(item, ctx.get_file("content"))
    if ctx.has_param("tags"):
        auth.verify_privilege(ctx.user, "items:edit:tags")
        new_tags = items.update_item_tags(
            item, ctx.get_param_as_string_list("tags"), prefixes=False
        )
        if len(new_tags):
            auth.verify_privilege(ctx.user, "tags:create")
            db.session.flush()
            for tag in new_tags:
                snapshots.create(tag, ctx.user)
    if ctx.has_param("confirmTags"):
        # review of auto tags: keep these unconfirmed tags
        auth.verify_privilege(ctx.user, "items:edit:tags")
        items.confirm_item_tags(
            item, ctx.get_param_as_string_list("confirmTags")
        )
    if ctx.has_param("sources"):
        auth.verify_privilege(ctx.user, "items:edit:source")
        items.update_item_sources(
            item, ctx.get_param_as_string_list("sources")
        )
    elif ctx.has_param("contentUrl"):
        items.update_item_sources(
            item, [ctx.get_param_as_string("contentUrl")]
        )
    if ctx.has_param("name"):
        auth.verify_privilege(ctx.user, "items:edit:name")
        items.update_item_name(item, ctx.get_param_as_string("name"))
    if ctx.has_param("description"):
        auth.verify_privilege(ctx.user, "items:edit:description")
        items.update_item_description(
            item, ctx.get_param_as_string("description")
        )
    if ctx.has_param("notes"):
        auth.verify_privilege(ctx.user, "items:edit:notes")
        items.update_item_notes(item, ctx.get_param_as_list("notes"))
    if ctx.has_param("folders"):
        auth.verify_privilege(ctx.user, "items:edit:folders")
        folders.update_item_folders(item, ctx.get_param_as_int_list("folders"))
    if ctx.has_param("inbox"):
        # "Mark as filed" sends inbox=false
        auth.verify_privilege(ctx.user, "items:edit:folders")
        item.inbox = ctx.get_param_as_bool("inbox")
    if ctx.has_file("thumbnail"):
        auth.verify_privilege(ctx.user, "items:edit:thumbnail")
        # an empty file goes back to the generated thumbnail
        items.update_item_thumbnail(
            item, ctx.get_file("thumbnail", default=b"")
        )
    if ctx.has_param("thumbnailCrop"):
        auth.verify_privilege(ctx.user, "items:edit:thumbnail")
        items.update_item_thumbnail_crop(
            item, ctx.get_param_as_object("thumbnailCrop")
        )
    if ctx.has_param("primaryColors"):
        auth.verify_privilege(ctx.user, "items:edit:colors")
        colors.update_primary_colors(
            item, ctx.get_param_as_list("primaryColors")
        )
    item.last_edit_time = util.utcnow()
    ctx.session.flush()
    snapshots.modify(item, ctx.user)
    ctx.session.commit()
    return _serialize_item(ctx, item)


@rest.routes.delete("/item/(?P<item_id>[^/]+)/?")
def delete_item(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    """Move an item to the Trash.

    An item that's already in the Trash, or a request with
    "permanent": true, is deleted for good.
    """
    auth.verify_privilege(ctx.user, "items:delete")
    item = _get_item(params)
    versions.verify_version(item, ctx)
    permanent = ctx.get_param_as_bool("permanent", default=False)
    if permanent or item.trashed_time:
        snapshots.delete(item, ctx.user)
        items.delete(item)
        ctx.session.commit()
        return {}
    versions.bump_version(item)
    items.trash(item)
    ctx.session.flush()
    snapshots.modify(item, ctx.user)
    # opportunistic clean-up of items whose grace period is over
    items.purge_trash(auth_user=None)
    ctx.session.commit()
    return _serialize_item(ctx, item)


@rest.routes.post("/item/(?P<item_id>[^/]+)/restore/?")
def restore_item(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    """Take an item back out of the Trash."""
    auth.verify_privilege(ctx.user, "items:delete")
    item = _get_item(params)
    versions.verify_version(item, ctx)
    versions.bump_version(item)
    items.restore(item)
    ctx.session.flush()
    snapshots.modify(item, ctx.user)
    ctx.session.commit()
    return _serialize_item(ctx, item)


@rest.routes.delete("/trash/?")
def empty_trash(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Delete every item in the Trash for good."""
    auth.verify_privilege(ctx.user, "items:delete")
    count = items.purge_trash(timedelta(0), ctx.user)
    ctx.session.commit()
    return {"deleted": count}


@rest.routes.post("/item-merge/?")
def merge_items(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    source_item_id = ctx.get_param_as_int("remove")
    target_item_id = ctx.get_param_as_int("mergeTo")
    source_item = items.get_item_by_id(source_item_id)
    target_item = items.get_item_by_id(target_item_id)
    replace_content = ctx.get_param_as_bool("replaceContent")
    versions.verify_version(source_item, ctx, "removeVersion")
    versions.verify_version(target_item, ctx, "mergeToVersion")
    versions.bump_version(target_item)
    auth.verify_privilege(ctx.user, "items:merge")
    items.merge_items(source_item, target_item, replace_content)
    snapshots.merge(source_item, target_item, ctx.user)
    ctx.session.commit()
    return _serialize_item(ctx, target_item)


@rest.routes.get("/item/(?P<item_id>[^/]+)/around/?")
def get_items_around(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    auth.verify_privilege(ctx.user, "items:list")
    item_id = _get_item_id(params)
    return _search_executor.get_around_and_serialize(
        ctx, item_id, lambda item: _serialize_item(ctx, item)
    )


@rest.routes.post("/items/reverse-search/?")
def get_items_by_image(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "items:reverse_search")
    content = ctx.get_file("content")

    try:
        lookalikes = items.search_by_image(content)
    except (errors.ThirdPartyError, errors.ProcessingError):
        lookalikes = []

    return {
        "exactItem": _serialize_item(
            ctx, items.search_by_image_exact(content)
        ),
        "similarItems": [
            {
                "distance": distance,
                "item": _serialize_item(ctx, item),
            }
            for distance, item in lookalikes
        ],
    }


@rest.routes.post("/item/(?P<item_id>[^/]+)/search-link/?")
def create_item_search_link(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    """
    A link to the item's image that works for a minute without signing in,
    for reverse image search sites to fetch it from.
    """
    auth.verify_privilege(ctx.user, "items:view")
    auth.verify_privilege(ctx.user, "items:reverse_search")
    item = _get_item(params)
    url = items.get_item_preview_url(item) or items.get_item_content_url(item)
    return {"url": file_access.make_link(url)}
