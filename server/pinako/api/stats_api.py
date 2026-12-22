from typing import Dict

from pinako import rest
from pinako.func import auth, items, maintenance


@rest.routes.get("/stats/?")
def get_stats(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Totals for the whole library, for dashboards."""
    auth.verify_privilege(ctx.user, "stats:view")
    return {
        "items": items.count_in_library(),
        "addedThisWeek": items.count_in_library(added="7d"),
        # counted by the worker (see the Maintenance section)
        "storage": maintenance.get_stored_total(),
    }
