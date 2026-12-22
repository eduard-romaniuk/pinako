"""Saving from the browser extension."""

import logging
from typing import Dict, List

import sqlalchemy as sa

from pinako import db, errors, model, rest
from pinako.api.item_api import create_snapshots_for_item
from pinako.func import (
    auth,
    autotag,
    browser_jobs,
    browser_send,
    cache,
    folders,
    gallery_dl,
    items,
    user_preferences,
)

logger = logging.getLogger(__name__)

# images taken from a page by one send (more when going on from where the
# first send stopped), and how many gallery-dl fetches at a time
MORE_FROM_PAGE = 200
CHUNK = 20

# the Upload page's "Auto-tag after upload", which saving from the browser
# follows too
UPLOAD_AUTOTAG_PREF = "pref.uploadAutotag"


def _autotag_choice(user: model.User) -> Dict[str, bool]:
    value = user_preferences.get_preferences(user).get(UPLOAD_AUTOTAG_PREF)
    value = value if isinstance(value, dict) else {}
    return {
        "autotag": value.get("autotag") is True
        and auth.has_privilege(user, "items:autotag"),
        "saucenao": value.get("saucenao") is not False,
    }


def _create(
    user: model.User,
    file: gallery_dl.FetchedFile,
    tag_names: List[str],
    folder_ids: List[int],
) -> model.Item:
    names = list(dict.fromkeys(file.tags + tag_names))
    imported_tags = (
        autotag.create_imported_tags(file.tag_types, names)
        if file.tag_types
        else []
    )
    item, new_tags = items.create_item(file.content, names, user)
    new_tags = imported_tags + new_tags
    if new_tags:
        auth.verify_privilege(user, "tags:create")
    items.update_item_name(item, browser_send.name_for(file))
    items.update_item_sources(item, file.sources)
    items.update_item_description(item, file.description)
    db.session.add(item)
    db.session.flush()
    if folder_ids:
        folders.update_item_folders(item, folder_ids)
    if file.tag_types:
        autotag.mark_imported_tags(item, file.tag_types)
    create_snapshots_for_item(item, new_tags, user)
    choice = _autotag_choice(user)
    if choice["autotag"]:
        autotag.queue_item(
            item,
            user,
            tagger=True,
            saucenao=choice["saucenao"] and not file.tag_types,
        )
    return item


def _serialize(ctx: rest.Context, item: model.Item) -> rest.Response:
    return items.serialize_item(
        item,
        ctx.user,
        options=[
            "id",
            "name",
            "thumbnailUrl",
            "creationTime",
            "folders",
            "inbox",
            "trashedTime",
            "tagCount",
        ],
    )


def _create_with_retry(
    user: model.User,
    file: gallery_dl.FetchedFile,
    tag_names: List[str],
    folder_ids: List[int],
) -> model.Item:
    """Create and commit an item. Saves running side by side may both
    create the same new tag (the artist of a list of posts); the one that
    loses tries again, now with the tag in place."""
    for attempt in range(3):
        try:
            item = _create(user, file, tag_names, folder_ids)
            db.session.commit()
            # the request that started the save may be long over, and lists
            # opened since then are cached without this item
            cache.purge()
            return item
        except sa.exc.IntegrityError:
            db.session.rollback()
            if attempt == 2:
                raise
            user = db.session.get(model.User, user.user_id)
    raise AssertionError("unreachable")


def _save(
    job: browser_jobs.Job,
    user_id: int,
    fetched: List[browser_send.Fetched],
    force: bool,
    tag_names: List[str],
    folder_ids: List[int],
) -> int:
    """Save files one by one, each in its own transaction, so they show up
    in the library as they are ready and one bad file doesn't stop the
    rest. Returns how many were dealt with before a stop."""
    job.found += len(fetched)
    user = db.session.get(model.User, user_id)
    for done, (file, check_url) in enumerate(fetched):
        if job.stop_asked:
            return done
        found = browser_send.split_already_saved([(file, check_url)], force)
        if found.already:
            job.already.append(found.already[0].item_id)
            job.same_file = job.same_file or found.same_file
        else:
            try:
                item = _create_with_retry(user, file, tag_names, folder_ids)
                job.created.append(item.item_id)
            except errors.AuthError:
                raise
            except Exception as ex:  # noqa: BLE001
                logger.warning("Couldn't save %s: %s", file.name, ex)
                db.session.rollback()
                job.failed += 1
                if len(fetched) == 1:
                    raise
        job.checked += 1
    return len(fetched)


def _save_page(
    job: browser_jobs.Job,
    user_id: int,
    page: str,
    first: int,
    force: bool,
    tag_names: List[str],
    folder_ids: List[int],
) -> None:
    """A page's images from first on: max_files of them on the first
    send, up to MORE_FROM_PAGE when going on. A chunk at a time: gallery-dl
    lists the chunk first (no downloads), images the library already has
    (by MD5, or by post) are skipped, and only the rest are downloaded.
    The last chunk asks for one extra to tell whether the page has more."""
    limit = gallery_dl.max_files() if first <= 1 else MORE_FROM_PAGE
    end = first + limit  # one past the last image to take
    position = first
    while position < end:
        count = min(CHUNK, end - position)
        last = position + count >= end
        asked = count + 1 if last else count
        try:
            entries, listed = gallery_dl.list_entries(
                page, position, asked
            )  # type: Optional[List[gallery_dl.Entry]], int
        except gallery_dl.GalleryDlError:
            entries = None  # download them all and compare after
        if entries is None:
            fetched = browser_send.fetch_page(page, position, asked)
            listed = len(fetched)
            todo = []  # type: List[int]
        else:
            # the extra one only tells whether the page has more
            entries = [e for e in entries if e.index < position + count]
            known = browser_send.known_entries(entries, force)
            for index in sorted(known):
                job.found += 1
                job.checked += 1
                job.already.append(known[index].item_id)
            todo = [e.index for e in entries if e.index not in known]
            fetched = []
            if todo:
                try:
                    fetched = browser_send.fetch_page(
                        page, position, count, indexes=todo
                    )
                except browser_send.SiteFetchError as ex:
                    # nothing usable left in this chunk (a file too big, or
                    # not an image after all): go on with the next
                    logger.warning("Nothing saved from %s: %s", page, ex)
                    job.found += len(todo)
                    job.checked += len(todo)
                    job.failed += len(todo)
        if last and listed > count:
            fetched = fetched[:count]
            job.next_first = end
        handled = _save(job, user_id, fetched, force, tag_names, folder_ids)
        if job.stop_asked:
            # going on later starts with the first image not dealt with
            job.next_first = (
                todo[handled] if handled < len(todo) else position + handled
            )
            return
        if listed < count:
            break
        position += count


def _answer(ctx: rest.Context, job: browser_jobs.Job) -> rest.Response:
    if not job.done:
        return {
            "job": job.job_id,
            "done": False,
            "found": job.found,
            "checked": job.checked,
        }
    if job.error:
        raise job.error
    ids = job.created + job.already
    by_id = (
        {
            item.item_id: item
            for item in db.session.query(model.Item)
            .filter(model.Item.item_id.in_(ids))
            .all()
        }
        if ids
        else {}
    )
    return {
        "job": job.job_id,
        "done": True,
        "found": job.found,
        "checked": job.checked,
        "items": [
            _serialize(ctx, by_id[i]) for i in job.created if i in by_id
        ],
        "alreadySaved": [
            _serialize(ctx, by_id[i]) for i in job.already if i in by_id
        ],
        "sameFile": job.same_file,
        "failed": job.failed,
        "smallCopy": job.small_copy,
        "next": job.next_first,
        "stopped": job.stop_asked,
    }


@rest.routes.post("/items/from-browser/?")
def create_items_from_browser(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "items:create")
    auth.verify_privilege(ctx.user, "uploads:create:from_url")
    page = ctx.get_param_as_string("page").strip()
    image = ctx.get_param_as_string("image", default="").strip()
    link = ctx.get_param_as_string("link", default="").strip()
    first = max(1, ctx.get_param_as_int("first", default=1))
    force = ctx.get_param_as_bool("force", default=False)
    tag_names = ctx.get_param_as_string_list("tags", default=[])
    folder_ids = ctx.get_param_as_int_list("folders", default=[])
    token = ctx.get_param_as_string("contentToken", default="")
    if folder_ids:
        auth.verify_privilege(ctx.user, "items:edit:folders")
    user_id = ctx.user.user_id

    if token:
        fetched = [browser_send.from_token(token, page, image)]

        def save_sent(job: browser_jobs.Job) -> None:
            job.small_copy = browser_send.is_small_copy(image)
            _save(job, user_id, fetched, force, tag_names, folder_ids)

        job = browser_jobs.start(user_id, save_sent)
    elif image:
        if not force:
            # before the slow fetch: this very image or post was saved
            known = browser_send.items_with_sources(
                [u for u in (image, link) if u]
            )
            if known:
                return {
                    "job": None,
                    "done": True,
                    "found": 1,
                    "checked": 1,
                    "items": [],
                    "alreadySaved": [
                        _serialize(ctx, next(iter(known.values())))
                    ],
                    "sameFile": False,
                    "failed": 0,
                    "smallCopy": False,
                    "next": None,
                    "stopped": False,
                }

        def work(job: browser_jobs.Job) -> None:
            fetched, job.small_copy = browser_send.fetch(page, image, link)
            _save(job, user_id, fetched, force, tag_names, folder_ids)

        job = browser_jobs.start(user_id, work)
    else:
        job = browser_jobs.start(
            user_id,
            lambda job: _save_page(
                job, user_id, page, first, force, tag_names, folder_ids
            ),
        )
    job.wait(browser_jobs.WAIT_SECONDS)
    return _answer(ctx, job)


@rest.routes.get("/items/from-browser/(?P<job_id>[^/]+)/?")
def get_items_from_browser(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    job = browser_jobs.get(params["job_id"], ctx.user.user_id)
    if not job:
        raise browser_send.JobNotFoundError(
            "Pinako doesn't know this save. It may have restarted."
        )
    job.wait(browser_jobs.POLL_SECONDS)
    return _answer(ctx, job)


@rest.routes.delete("/items/from-browser/(?P<job_id>[^/]+)/?")
def stop_items_from_browser(
    ctx: rest.Context, params: Dict[str, str]
) -> rest.Response:
    job = browser_jobs.get(params["job_id"], ctx.user.user_id)
    if not job:
        raise browser_send.JobNotFoundError(
            "Pinako doesn't know this save. It may have restarted."
        )
    job.stop_asked = True
    return {}


@rest.routes.post("/items/saved/?")
def get_saved_urls(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    auth.verify_privilege(ctx.user, "items:list")
    urls = ctx.get_param_as_string_list("urls", default=[])
    if len(urls) > browser_send.MAX_URLS:
        raise browser_send.TooManyUrlsError(
            "Ask about at most %d addresses at a time." % browser_send.MAX_URLS
        )
    found = browser_send.items_with_sources(urls)
    return {"saved": {url: item.item_id for url, item in found.items()}}
