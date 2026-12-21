from typing import Dict

from pinako import rest, search
from pinako.func import auth, downloads, items

_search_executor_config = search.configs.ItemSearchConfig()
_search_executor = search.Executor(_search_executor_config)


@rest.routes.post("/items/zip/?")
def create_zip_export(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """
    Prepare a zip of items, given as a list of item ids ("items") or as a
    search query ("query"). "name" names the zip. The zip is then
    downloaded from /items/zip/<token>.
    """
    auth.verify_privilege(ctx.user, "items:view")
    max_items = downloads.get_max_items()
    if ctx.has_param("items"):
        ids = ctx.get_param_as_int_list("items")
        if len(ids) > max_items:
            raise downloads.ZipExportError(
                "A zip can hold up to %d items; this one would have %d."
                % (max_items, len(ids))
            )
        item_list = items.get_items_by_ids(list(dict.fromkeys(ids)))
    else:
        auth.verify_privilege(ctx.user, "items:list")
        query = ctx.get_param_as_string("query", default="")
        total, item_list = _search_executor.execute(query, 0, max_items + 1)
        if total > max_items:
            raise downloads.ZipExportError(
                "A zip can hold up to %d items; this one would have %d."
                % (max_items, total)
            )
    return downloads.create_export(
        item_list,
        name=ctx.get_param_as_string("name", default="pinako"),
    )


@rest.routes.get("/items/zip/(?P<token>[^/]+)/?")
@rest.any_accept
@rest.cookie_auth
def get_zip_export(
    ctx: rest.Context, params: Dict[str, str] = {}
) -> rest.StreamResponse:
    """
    Stream a zip prepared by POST /items/zip. Takes the file access cookie,
    as browsers can't send an Authorization header when following a link.
    The token expires after an hour.
    """
    file_name, entries = downloads.get_export_entries(params["token"])
    return rest.StreamResponse(
        downloads.stream_zip(entries),
        content_type="application/zip",
        file_name=file_name,
    )
