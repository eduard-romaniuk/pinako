import uuid
from typing import Any

from pinako.func import util

# The worker changes items in another process, so it can't purge this
# in-memory cache. It bumps a shared version in worker_state instead, and
# the API purges when it sees a new one.
SHARED_KEY = "cache"


class LruCacheItem:
    def __init__(self, key: object, value: Any) -> None:
        self.key = key
        self.value = value
        self.timestamp = util.utcnow()


class LruCache:
    def __init__(self, length: int) -> None:
        self.length = length
        self.hash = {}  # type: Dict[object, LruCacheItem]
        self.item_list = []  # type: List[LruCacheItem]

    def insert_item(self, item: LruCacheItem) -> None:
        if item.key in self.hash:
            item_index = next(
                i for i, v in enumerate(self.item_list) if v.key == item.key
            )
            self.item_list[:] = (
                self.item_list[:item_index] + self.item_list[item_index + 1 :]
            )
            self.item_list.insert(0, item)
        else:
            if len(self.item_list) > self.length:
                self.remove_item(self.item_list[-1])
            self.hash[item.key] = item
            self.item_list.insert(0, item)

    def remove_all(self) -> None:
        self.hash = {}
        self.item_list = []

    def remove_item(self, item: LruCacheItem) -> None:
        del self.hash[item.key]
        del self.item_list[self.item_list.index(item)]


_CACHE = LruCache(length=100)


def purge() -> None:
    _CACHE.remove_all()


def has(key: object) -> bool:
    return key in _CACHE.hash


def get(key: object) -> Any:
    return _CACHE.hash[key].value


def remove(key: object) -> None:
    if has(key):
        del _CACHE.hash[key]


def put(key: object, value: Any) -> None:
    _CACHE.insert_item(LruCacheItem(key, value))


_seen_version = None  # type: Optional[str]


def bump_shared_version() -> None:
    """Tell API processes their cache is out of date (call before commit)."""
    from pinako import db, model

    state = db.session.get(model.WorkerState, SHARED_KEY)
    if not state:
        state = model.WorkerState(SHARED_KEY)
        db.session.add(state)
    state.value = {"version": uuid.uuid4().hex}
    state.update_time = util.utcnow()


def sync_shared_version() -> None:
    """Purge if the worker changed anything since the last check."""
    global _seen_version
    from pinako import db, model

    state = db.session.get(model.WorkerState, SHARED_KEY)
    version = (state.value or {}).get("version") if state else None
    if version != _seen_version:
        purge()
        _seen_version = version
