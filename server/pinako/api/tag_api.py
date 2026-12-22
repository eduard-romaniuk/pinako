from typing import Dict, List

from pinako import db, errors, model, rest, search
from pinako.func import (
    auth,
    serialization,
    snapshots,
    tag_suggestions,
    tags,
    util,
    versions,
)

_search_executor = search.Executor(search.configs.TagSearchConfig())


def _serialize(ctx: rest.Context, tag: model.Tag) -> rest.Response:
    return tags.serialize_tag(
        tag,
        options=serialization.get_serialization_options(ctx),
        auth_user=ctx.user,
    )


def _get_tag(params: Dict[str, str]) -> model.Tag:
    return tags.get_tag_by_name(params["tag_name"])


def _create_if_needed(tag_names: List[str], user: model.User) -> None:
    if not tag_names:
        return
    _existing_tags, new_tags = tags.get_or_create_tags_by_names(tag_names)
    if len(new_tags):
        auth.verify_privilege(user, "tags:create")
    db.session.flush()
    for tag in new_tags:
        snapshots.create(tag, user)


@rest.routes.get("/tags/?")
def get_tags(ctx: rest.Context, _params: Dict[str, str] = {}) -> rest.Response:
    auth.verify_privilege(ctx.user, "tags:list")
    return _search_executor.execute_and_serialize(
        ctx, lambda tag: _serialize(ctx, tag)
    )


@rest.routes.get("/tag-suggestions/?")
def get_tag_suggestions(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "tags:list")
    text = ctx.get_param_as_string("q", default="")
    type_name = ctx.get_param_as_string("type", default="").lower()
    tag_type = None
    if type_name:
        if type_name not in tags.TYPE_PREFIXES:
            raise errors.InvalidParameterError(
                "Unknown tag type %r." % type_name
            )
        tag_type = tags.TYPE_PREFIXES[type_name]
    offset = ctx.get_param_as_int("offset", default=0, min=0)
    limit = ctx.get_param_as_int("limit", default=100, min=1, max=100)
    literal = ctx.get_param_as_bool("literal", default=False)
    total, matches = tag_suggestions.suggest(
        text, tag_type, offset, limit, literal
    )
    results = []
    for tag, matched_name in matches:
        result = _serialize(ctx, tag) or {}
        result["matchedName"] = matched_name
        results.append(result)
    return {
        "query": text,
        "offset": offset,
        "limit": limit,
        "total": total,
        "results": results,
    }


@rest.routes.post("/tags/?")
def create_tag(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "tags:create")

    names = ctx.get_param_as_string_list("names")
    tag_type = ctx.get_param_as_string("type", default=model.Tag.TYPE_GENERAL)
    category = ctx.get_param_as_string("category", default="")
    description = ctx.get_param_as_string("description", default="")
    links = ctx.get_param_as_string_list("links", default=[])
    suggestions = ctx.get_param_as_string_list("suggestions", default=[])
    implications = ctx.get_param_as_string_list("implications", default=[])

    _create_if_needed(suggestions, ctx.user)
    _create_if_needed(implications, ctx.user)

    tag = tags.create_tag(
        names, category or None, suggestions, implications, tag_type
    )
    tags.update_tag_description(tag, description)
    tags.update_tag_links(tag, links)
    ctx.session.add(tag)
    ctx.session.flush()
    snapshots.create(tag, ctx.user)
    ctx.session.commit()
    return _serialize(ctx, tag)


@rest.routes.get("/tag/(?P<tag_name>.+)")
def get_tag(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    auth.verify_privilege(ctx.user, "tags:view")
    tag = _get_tag(params)
    return _serialize(ctx, tag)


@rest.routes.put("/tag/(?P<tag_name>.+)")
def update_tag(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    tag = _get_tag(params)
    versions.verify_version(tag, ctx)
    versions.bump_version(tag)
    if ctx.has_param("names"):
        auth.verify_privilege(ctx.user, "tags:edit:names")
        tags.update_tag_names(tag, ctx.get_param_as_string_list("names"))
    if ctx.has_param("type"):
        auth.verify_privilege(ctx.user, "tags:edit:type")
        tags.update_tag_type(tag, ctx.get_param_as_string("type"))
    if ctx.has_param("category"):
        auth.verify_privilege(ctx.user, "tags:edit:category")
        tags.update_tag_category_name(tag, ctx.get_param_as_string("category"))
    if ctx.has_param("description"):
        auth.verify_privilege(ctx.user, "tags:edit:description")
        tags.update_tag_description(
            tag, ctx.get_param_as_string("description")
        )
    if ctx.has_param("links"):
        auth.verify_privilege(ctx.user, "tags:edit:links")
        tags.update_tag_links(tag, ctx.get_param_as_string_list("links"))
    if ctx.has_param("suggestions"):
        auth.verify_privilege(ctx.user, "tags:edit:suggestions")
        suggestions = ctx.get_param_as_string_list("suggestions")
        _create_if_needed(suggestions, ctx.user)
        tags.update_tag_suggestions(tag, suggestions)
    if ctx.has_param("implications"):
        auth.verify_privilege(ctx.user, "tags:edit:implications")
        implications = ctx.get_param_as_string_list("implications")
        _create_if_needed(implications, ctx.user)
        tags.update_tag_implications(tag, implications)
    tag.last_edit_time = util.utcnow()
    ctx.session.flush()
    snapshots.modify(tag, ctx.user)
    ctx.session.commit()
    return _serialize(ctx, tag)


@rest.routes.delete("/tag/(?P<tag_name>.+)")
def delete_tag(ctx: rest.Context, params: Dict[str, str]) -> rest.Response:
    tag = _get_tag(params)
    versions.verify_version(tag, ctx)
    auth.verify_privilege(ctx.user, "tags:delete")
    snapshots.delete(tag, ctx.user)
    tags.delete(tag)
    ctx.session.commit()
    return {}


@rest.routes.post("/tag-merge/?")
def merge_tags(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    source_tag_name = ctx.get_param_as_string("remove")
    target_tag_name = ctx.get_param_as_string("mergeTo")
    source_tag = tags.get_tag_by_name(source_tag_name)
    target_tag = tags.get_tag_by_name(target_tag_name)
    versions.verify_version(source_tag, ctx, "removeVersion")
    versions.verify_version(target_tag, ctx, "mergeToVersion")
    versions.bump_version(target_tag)
    auth.verify_privilege(ctx.user, "tags:merge")
    # first, as the source tag has no name left once merged
    snapshots.merge(source_tag, target_tag, ctx.user)
    tags.merge_tags(source_tag, target_tag)
    ctx.session.commit()
    return _serialize(ctx, target_tag)


@rest.routes.get("/tag-siblings/(?P<tag_name>.+)")
def get_tag_siblings(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    auth.verify_privilege(ctx.user, "tags:view")
    tag = _get_tag(params)
    result = tags.get_tag_siblings(tag)
    serialized_siblings = []
    for sibling, occurrences in result:
        serialized_siblings.append(
            {"tag": _serialize(ctx, sibling), "occurrences": occurrences}
        )
    return {"results": serialized_siblings}
