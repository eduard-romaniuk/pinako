from pinako import rest
from pinako.func import cache, server_settings
from pinako.rest import middleware


@middleware.pre_hook
def process_request(ctx: rest.Context) -> None:
    server_settings.sync()
    if ctx.method != "GET":
        cache.purge()
    else:
        cache.sync_shared_version()


@middleware.post_hook
def process_response(ctx: rest.Context) -> None:
    # A search that ran in another thread while this request was writing
    # may have cached what the database held before the commit.
    if ctx.method != "GET":
        cache.purge()
