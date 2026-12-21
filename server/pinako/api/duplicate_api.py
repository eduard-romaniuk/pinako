from typing import Dict

from pinako import db, errors, model, rest
from pinako.func import auth, duplicates, items, serialization

MAX_LIMIT = 100


@rest.routes.get("/duplicates/?")
def get_duplicates(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Lookalike pairs across the library, closest first."""
    auth.verify_privilege(ctx.user, "items:duplicates:list")
    level = ctx.get_param_as_string("level", default=duplicates.DEFAULT_LEVEL)
    cutoff = duplicates.get_cutoff(level)
    offset = max(0, ctx.get_param_as_int("offset", default=0))
    limit = min(
        MAX_LIMIT, max(1, ctx.get_param_as_int("limit", default=20))
    )
    rescan = ctx.get_param_as_bool("rescan", default=False)
    pairs = duplicates.find_pairs(cutoff, rescan)
    page = pairs[offset : offset + limit]
    options = serialization.get_serialization_options(ctx)
    by_id = {
        item.item_id: item
        for item in items.get_items_by_ids(duplicates.unique_item_ids(page))
    }
    scanned = (
        db.session.query(model.ItemSignature)
        .join(model.Item, model.Item.item_id == model.ItemSignature.item_id)
        .filter(model.Item.trashed_time == None)  # noqa: E711
        .count()
    )
    return {
        "level": level,
        "levels": duplicates.LEVELS,
        "scanned": scanned,
        "dismissed": duplicates.count_dismissed(),
        "offset": offset,
        "limit": limit,
        "total": len(pairs),
        "results": [
            {
                "distance": distance,
                "items": [
                    items.serialize_item(by_id[a], ctx.user, options),
                    items.serialize_item(by_id[b], ctx.user, options),
                ],
            }
            for distance, a, b in page
        ],
    }


@rest.routes.post("/duplicates/dismiss/?")
def dismiss_duplicate(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Mark a pair as "not duplicates", so later scans skip it."""
    auth.verify_privilege(ctx.user, "items:duplicates:dismiss")
    ids = ctx.get_param_as_int_list("ids")
    if len(ids) != 2:
        raise errors.ValidationError("Give exactly two item IDs.")
    for item_id in ids:
        items.get_item_by_id(item_id)
    duplicates.dismiss(ids[0], ids[1])
    ctx.session.commit()
    return {}


@rest.routes.delete("/duplicates/dismissed/?")
def clear_dismissed_duplicates(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Forget every "not duplicates" mark."""
    auth.verify_privilege(ctx.user, "items:duplicates:dismiss")
    cleared = duplicates.clear_dismissed()
    ctx.session.commit()
    return {"cleared": cleared}
