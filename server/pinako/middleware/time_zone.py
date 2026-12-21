from pinako import rest
from pinako.func import util
from pinako.rest import middleware


@middleware.pre_hook
def process_request(ctx: rest.Context) -> None:
    """Count days in date filters in the client's time zone (X-Timezone)."""
    util.set_time_zone(ctx.get_header("X-Timezone"))
