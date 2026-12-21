import pytest

from pinako.func import cache
from pinako.middleware import cache_purger


@pytest.fixture(autouse=True)
def no_server_settings(monkeypatch):
    monkeypatch.setattr(cache_purger.server_settings, "sync", lambda: None)
    monkeypatch.setattr(cache, "sync_shared_version", lambda: None)
    cache.purge()
    yield
    cache.purge()


@pytest.mark.parametrize("method", ["POST", "PUT", "DELETE"])
def test_write_purges_what_was_cached_during_it(context_factory, method):
    ctx = context_factory()
    ctx.method = method
    cache_purger.process_request(ctx)
    # another thread caches a search before this request commits
    cache.put("search", "before the commit")
    cache_purger.process_response(ctx)
    assert not cache.has("search")


def test_read_keeps_the_cache(context_factory):
    ctx = context_factory()
    ctx.method = "GET"
    cache.put("search", "result")
    cache_purger.process_request(ctx)
    cache_purger.process_response(ctx)
    assert cache.has("search")
