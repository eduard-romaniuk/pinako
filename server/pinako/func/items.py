import hmac
import logging
import re
from datetime import timedelta
from typing import Any, Callable, Dict, List, Optional, Tuple

import sqlalchemy as sa

from pinako import config, db, errors, model, rest
from pinako.func import (
    art_files,
    auth,
    colors,
    files,
    folders,
    image_hash,
    images,
    mime,
    serialization,
    snapshots,
    tags,
    users,
    util,
)

logger = logging.getLogger(__name__)


EMPTY_PIXEL = (
    b"\x47\x49\x46\x38\x39\x61\x01\x00\x01\x00\x80\x01\x00\x00\x00\x00"
    b"\xff\xff\xff\x21\xf9\x04\x01\x00\x00\x01\x00\x2c\x00\x00\x00\x00"
    b"\x01\x00\x01\x00\x00\x02\x02\x4c\x01\x00\x3b"
)


class ItemNotFoundError(errors.NotFoundError):
    pass


class ItemAlreadyUploadedError(errors.ValidationError):
    def __init__(self, other_item: model.Item) -> None:
        super().__init__(
            "Item already uploaded (%d)" % other_item.item_id,
            {
                "otherItemUrl": get_item_content_url(other_item),
                "otherItemId": other_item.item_id,
            },
        )


class InvalidItemIdError(errors.ValidationError):
    pass


class InvalidItemSourceError(errors.ValidationError):
    pass


class InvalidItemNameError(errors.ValidationError):
    pass


class InvalidItemDescriptionError(errors.ValidationError):
    pass


MAX_DESCRIPTION_LENGTH = 10000
MAX_NAME_LENGTH = 200
# extensions taken off a file name to make an item name
_NAME_EXTENSIONS = re.compile(
    r"\.(jpe?g|jfif|png|gif|webp|bmp|avif|heic|heif|tiff?)$",
    re.IGNORECASE,
)


class InvalidItemContentError(errors.ValidationError):
    pass


class InvalidItemThumbnailCropError(errors.ValidationError):
    pass


class InvalidItemMergeError(errors.ValidationError):
    pass


NOTE_TEXT_MAX = 1000
SOURCES_MAX = 100


class InvalidItemNoteError(errors.ValidationError):
    pass


class InvalidItemTagError(errors.ValidationError):
    pass


TYPE_MAP = {
    model.Item.TYPE_IMAGE: "image",
    model.Item.TYPE_ANIMATION: "animation",
}


def get_item_security_hash(id: int) -> str:
    return hmac.new(
        config.config["secret"].encode("utf8"),
        msg=str(id).encode("utf-8"),
        digestmod="md5",
    ).hexdigest()[0:16]


def get_item_content_url(item: model.Item) -> str:
    assert item
    return files.get_url(get_item_content_path(item))


def _thumbnail_stamp(item: model.Item) -> str:
    """Changes when the thumbnail does, so browsers don't show a cached one."""
    return "%s-%d" % ((item.checksum or "")[:8], item.thumbnail_version or 0)


def get_item_thumbnail_url(item: model.Item) -> str:
    assert item
    return "%s?v=%s" % (
        files.get_url(get_item_thumbnail_path(item)),
        _thumbnail_stamp(item),
    )


def get_item_large_thumbnail_url(item: model.Item) -> str:
    assert item
    return "%s?v=%s" % (
        files.get_url(get_item_large_thumbnail_path(item)),
        _thumbnail_stamp(item),
    )


def get_item_preview_url(item: model.Item) -> Optional[str]:
    """The image to draw for an item.

    The item's own file for an image, the flattened image stored inside it
    for a drawing program's file, and None where the file holds none.
    """
    assert item
    if not mime.is_art_file(item.mime_type):
        return get_item_content_url(item)
    if not item.has_preview:
        return None
    return "%s?v=%s" % (
        files.get_url(get_item_preview_path(item)),
        (item.checksum or "")[:8],
    )


def get_item_preview_path(item: model.Item) -> str:
    assert item
    assert item.item_id
    return "previews/%d_%s.png" % (
        item.item_id,
        get_item_security_hash(item.item_id),
    )


def get_item_image_content(item: model.Item) -> Optional[bytes]:
    """The bytes of the image to process: the file of an image, the
    flattened image of a drawing program's file, None if it has none."""
    assert item
    if not mime.is_art_file(item.mime_type):
        return files.get(get_item_content_path(item))
    if not item.has_preview:
        return None
    return files.get(get_item_preview_path(item))


def get_item_content_path(item: model.Item) -> str:
    assert item
    assert item.item_id
    return "items/%d_%s.%s" % (
        item.item_id,
        get_item_security_hash(item.item_id),
        mime.get_extension(item.mime_type) or "dat",
    )


DEFAULT_DOWNLOAD_NAME = "{artist}_{character}_{id}"
# names per tag type that go into a file name; more are dropped
_MAX_NAMES_PER_TYPE = {"artist": 2, "character": 1, "series": 1, "meta": 2}
_MAX_NAME_LENGTH = 32
_MAX_BASE_LENGTH = 150


def _clean_file_name_part(text: str, spaces: bool = False) -> str:
    """Make text safe in a file name on Windows, macOS and Linux."""
    text = re.sub(r'[<>:"/\\|?*\x00-\x1f\x7f]+', "_", text)
    text = re.sub(r"\s+", " " if spaces else "_", text)
    return text.strip("._ ")


DOWNLOAD_NAME_FIELDS = tuple(_MAX_NAMES_PER_TYPE) + ("id",)


def get_download_name_examples() -> List[model.Item]:
    """Two items to preview download names on: one with tags, one without.

    Items with their own name are skipped, since the format doesn't apply.
    """
    base = db.session.query(model.Item).filter(
        model.Item.name.is_(None), model.Item.trashed_time.is_(None)
    )
    tagged = (
        base.filter(model.Item.tag_count > 0)
        .order_by(model.Item.item_id.desc())
        .first()
    )
    bare = (
        base.filter(model.Item.tag_count == 0)
        .order_by(model.Item.item_id.desc())
        .first()
    )
    return [i for i in (tagged, bare) if i is not None]


def check_download_name_format(name_format: str) -> None:
    """Refuse an unknown {part} or a character a file name can't hold."""
    import string

    try:
        parts = list(string.Formatter().parse(name_format))
    except ValueError as ex:
        raise errors.ValidationError(
            "Braces must come in pairs, like {artist}."
        ) from ex
    problems = []
    for _literal, field, spec, conversion in parts:
        if field is None:
            continue
        if field not in DOWNLOAD_NAME_FIELDS or spec or conversion:
            problems.append("{%s} isn't a known part." % field)
    bad = sorted(
        set(
            c
            for literal, _f, _s, _c in parts
            for c in literal
            if c in '/\\:*?"<>|'
        )
    )
    if bad:
        problems.append("%s can't be in a file name." % " ".join(bad))
    if problems:
        raise errors.ValidationError(" ".join(problems))


def get_item_download_name(
    item: model.Item, name_format: Optional[str] = None
) -> str:
    """
    A readable file name for an item, e.g. "hiro_sato_rem_123.png", built
    from downloads.name_format in the config. {artist} and {meta} hold
    up to two tag names joined with "+", {character} and {series} one;
    {id} is the item id. An empty field is dropped with one separator next
    to it. A name that would be the bare id becomes "pinako_<id>".
    An item with its own name (e.g. the original file name) uses that.
    """
    assert item
    extension = mime.get_extension(item.mime_type) or "dat"
    if item.name:
        own = _clean_file_name_part(item.name, spaces=True)
        own = own[:_MAX_BASE_LENGTH].rstrip("._ ")
        if own:
            return "%s.%s" % (own, extension)
    names = {}  # type: Dict[str, List[str]]
    for tag in tags.sort_tags(item.tags):
        part = _clean_file_name_part(tag.names[0].name)[:_MAX_NAME_LENGTH]
        if part:
            names.setdefault(tag.type, []).append(part)
    empty = "\x00"
    fields = {
        tag_type: "+".join(names.get(tag_type, [])[:limit]) or empty
        for tag_type, limit in _MAX_NAMES_PER_TYPE.items()
    }
    fields["id"] = str(item.item_id)
    if name_format is None:
        name_format = (config.config.get("downloads") or {}).get("name_format")
    name_format = name_format or DEFAULT_DOWNLOAD_NAME
    try:
        base = name_format.format(**fields)
    except (KeyError, IndexError, ValueError):
        base = DEFAULT_DOWNLOAD_NAME.format(**fields)
    # drop empty fields with one separator next to them:
    # "{artist}_{character}_{id}" without characters -> "hiro_sato_123"
    base = re.sub(empty + r"[_\- ]", "", base)
    base = re.sub(r"[_\- ]?" + empty, "", base)
    base = _clean_file_name_part(base, spaces=True)
    base = base[:_MAX_BASE_LENGTH].rstrip("._ ")
    if not base or base == str(item.item_id):
        base = "pinako_%d" % item.item_id
    return "%s.%s" % (base, extension)


def get_item_thumbnail_path(item: model.Item) -> str:
    assert item
    return "generated-thumbnails/%d_%s.webp" % (
        item.item_id,
        get_item_security_hash(item.item_id),
    )


def get_item_large_thumbnail_path(item: model.Item) -> str:
    """The sharper thumbnail that big tiles load."""
    assert item
    return "generated-thumbnails/large/%d_%s.webp" % (
        item.item_id,
        get_item_security_hash(item.item_id),
    )


def get_item_thumbnail_backup_path(item: model.Item) -> str:
    assert item
    return "items/custom-thumbnails/%d_%s.dat" % (
        item.item_id,
        get_item_security_hash(item.item_id),
    )


def serialize_note(note: model.ItemNote) -> rest.Response:
    assert note
    return {
        "polygon": note.polygon,
        "text": note.text,
    }


class ItemSerializer(serialization.BaseSerializer):
    def __init__(self, item: model.Item, auth_user: model.User) -> None:
        self.item = item
        self.auth_user = auth_user

    def _serializers(self) -> Dict[str, Callable[[], Any]]:
        return {
            "id": self.serialize_id,
            "version": self.serialize_version,
            "creationTime": self.serialize_creation_time,
            "lastEditTime": self.serialize_last_edit_time,
            "name": self.serialize_name,
            "sources": self.serialize_sources,
            "description": self.serialize_description,
            "type": self.serialize_type,
            "mimeType": self.serialize_mime,
            "previewUrl": self.serialize_preview_url,
            "checksum": self.serialize_checksum,
            "checksumMD5": self.serialize_checksum_md5,
            "fileSize": self.serialize_file_size,
            "canvasWidth": self.serialize_canvas_width,
            "canvasHeight": self.serialize_canvas_height,
            "contentUrl": self.serialize_content_url,
            "downloadName": self.serialize_download_name,
            "thumbnailUrl": self.serialize_thumbnail_url,
            "largeThumbnailUrl": self.serialize_large_thumbnail_url,
            "tags": self.serialize_tags,
            "user": self.serialize_user,
            "tagCount": self.serialize_tag_count,
            "noteCount": self.serialize_note_count,
            "folders": self.serialize_folders,
            "folderCount": self.serialize_folder_count,
            "boards": self.serialize_boards,
            "inbox": self.serialize_inbox,
            "trashedTime": self.serialize_trashed_time,
            "hasCustomThumbnail": self.serialize_has_custom_thumbnail,
            "thumbnailCrop": self.serialize_thumbnail_crop,
            "colors": self.serialize_colors,
            "dominantColor": self.serialize_dominant_color,
            "notes": self.serialize_notes,
            "autotag": self.serialize_autotag,
        }

    def serialize_id(self) -> Any:
        return self.item.item_id

    def serialize_version(self) -> Any:
        return self.item.version

    def serialize_creation_time(self) -> Any:
        return self.item.creation_time

    def serialize_last_edit_time(self) -> Any:
        return self.item.last_edit_time

    def serialize_sources(self) -> Any:
        return [source.text for source in self.item.sources]

    def serialize_name(self) -> Any:
        return self.item.name

    def serialize_description(self) -> Any:
        return self.item.description

    def serialize_type(self) -> Any:
        return TYPE_MAP[self.item.type]

    def serialize_mime(self) -> Any:
        return self.item.mime_type

    def serialize_checksum(self) -> Any:
        return self.item.checksum

    def serialize_checksum_md5(self) -> Any:
        return self.item.checksum_md5

    def serialize_file_size(self) -> Any:
        return self.item.file_size

    def serialize_canvas_width(self) -> Any:
        return self.item.canvas_width

    def serialize_canvas_height(self) -> Any:
        return self.item.canvas_height

    def serialize_content_url(self) -> Any:
        return get_item_content_url(self.item)

    def serialize_download_name(self) -> Any:
        return get_item_download_name(self.item)

    def serialize_thumbnail_url(self) -> Any:
        if not self._has_thumbnail():
            return None
        return get_item_thumbnail_url(self.item)

    def _has_thumbnail(self) -> bool:
        return bool(self.item.has_preview) or files.has(
            get_item_thumbnail_backup_path(self.item)
        )

    def serialize_preview_url(self) -> Any:
        return get_item_preview_url(self.item)

    def serialize_tags(self) -> Any:
        flags = get_item_tag_flags(self.item)
        default = (model.ItemTag.SOURCE_MANUAL, True, None)
        result = []
        for tag in tags.sort_tags(self.item.tags):
            source, confirmed, confidence = flags.get(tag.tag_id, default)
            result.append(
                {
                    "names": [name.name for name in tag.names],
                    "type": tag.type,
                    "category": tags.get_category_name(tag),
                    "usages": tag.item_count,
                    "source": source,
                    "confirmed": confirmed,
                    "confidence": confidence,
                }
            )
        return result

    def serialize_user(self) -> Any:
        return users.serialize_micro_user(self.item.user, self.auth_user)

    def serialize_tag_count(self) -> Any:
        return self.item.tag_count

    def serialize_note_count(self) -> Any:
        return self.item.note_count

    def serialize_folders(self) -> Any:
        return [
            folders.serialize_micro_folder(folder)
            for folder in folders.get_item_folders(self.item)
        ]

    def serialize_boards(self) -> Any:
        """The boards the item is on, by name; empty without boards:list."""
        if not self.item.item_id or not auth.has_privilege(
            self.auth_user, "boards:list"
        ):
            return []
        return [
            {"id": board_id, "name": name}
            for board_id, name in db.session.query(
                model.Board.board_id, model.Board.name
            )
            .join(model.BoardItem)
            .filter(model.BoardItem.item_id == self.item.item_id)
            .order_by(sa.func.lower(model.Board.name), model.Board.board_id)
            .all()
        ]

    def serialize_folder_count(self) -> Any:
        return self.item.folder_count

    def serialize_inbox(self) -> Any:
        return self.item.inbox

    def serialize_trashed_time(self) -> Any:
        return self.item.trashed_time

    def serialize_large_thumbnail_url(self) -> Any:
        if not self._has_thumbnail():
            return None
        return get_item_large_thumbnail_url(self.item)

    def serialize_thumbnail_crop(self) -> Any:
        return self.item.thumbnail_crop

    def serialize_has_custom_thumbnail(self) -> Any:
        return files.has(get_item_thumbnail_backup_path(self.item))

    def serialize_colors(self) -> Any:
        return colors.serialize_colors(self.item)

    def serialize_dominant_color(self) -> Any:
        # colours are ordered by rank, the most dominant first
        return self.item.colors[0].color if self.item.colors else None

    def serialize_autotag(self) -> Any:
        """Auto-tagging jobs waiting or running for this item."""
        if not self.item.item_id:
            return []
        rows = (
            db.session.query(model.Job.kind, model.Job.status)
            .filter(model.Job.item_id == self.item.item_id)
            .filter(
                model.Job.status.in_(
                    (model.Job.STATUS_QUEUED, model.Job.STATUS_RUNNING)
                )
            )
            .filter(
                model.Job.kind.in_(
                    (model.Job.KIND_AUTOTAG, model.Job.KIND_SAUCENAO)
                )
            )
            .order_by(model.Job.job_id)
            .all()
        )
        return [{"kind": kind, "status": status} for kind, status in rows]

    def serialize_notes(self) -> Any:
        return sorted(
            [serialize_note(note) for note in self.item.notes],
            key=lambda x: x["polygon"],
        )


def serialize_item(
    item: Optional[model.Item], auth_user: model.User, options: List[str] = []
) -> Optional[rest.Response]:
    if not item:
        return None
    return ItemSerializer(item, auth_user).serialize(options)


def serialize_micro_item(
    item: model.Item, auth_user: model.User
) -> Optional[rest.Response]:
    return serialize_item(
        item, auth_user=auth_user, options=["id", "thumbnailUrl"]
    )


def get_item_count() -> int:
    return db.session.query(sa.func.count(model.Item.item_id)).one()[0]


def count_in_library(added: Optional[str] = None) -> int:
    """Items outside the Trash, optionally added in a period like "7d"."""
    query = db.session.query(sa.func.count(model.Item.item_id)).filter(
        model.Item.trashed_time.is_(None)
    )
    if added:
        first, last = util.parse_time_range(added)
        query = query.filter(model.Item.creation_time.between(first, last))
    return query.scalar()


def try_get_item_by_id(item_id: int) -> Optional[model.Item]:
    return (
        db.session.query(model.Item)
        .filter(model.Item.item_id == item_id)
        .one_or_none()
    )


def get_item_by_id(item_id: int) -> model.Item:
    item = try_get_item_by_id(item_id)
    if not item:
        raise ItemNotFoundError("Item %r not found." % item_id)
    return item


def get_items_by_ids(ids: List[int]) -> List[model.Item]:
    if len(ids) == 0:
        return []
    items = (
        db.session.query(model.Item)
        .filter(sa.sql.or_(model.Item.item_id == item_id for item_id in ids))
        .all()
    )
    id_order = {v: k for k, v in enumerate(ids)}
    return sorted(items, key=lambda item: id_order.get(item.item_id))


def create_item(
    content: bytes, tag_names: List[str], user: Optional[model.User]
) -> Tuple[model.Item, List[model.Tag]]:
    item = model.Item()
    item.user = user
    item.creation_time = util.utcnow()
    # new items land in the Inbox; filing them into a folder clears this
    item.inbox = True

    item.type = ""
    item.checksum = ""
    item.mime_type = ""

    update_item_content(item, content)
    new_tags = update_item_tags(item, tag_names)

    db.session.add(item)
    return item, new_tags


def update_item_sources(item: model.Item, sources: List[str]) -> None:
    """Set the item's sources, in order; blank and repeated ones are dropped."""
    assert item
    texts = list(
        dict.fromkeys(
            text for text in (" ".join(s.split()) for s in sources) if text
        )
    )
    if len(texts) > SOURCES_MAX:
        raise InvalidItemSourceError(
            "An item can have at most %d sources." % SOURCES_MAX
        )
    for text in texts:
        if util.value_exceeds_column_size(text, model.ItemSource.text):
            raise InvalidItemSourceError("Source is too long.")
    existing = {source.text: source for source in item.sources}
    rows = []
    for position, text in enumerate(texts):
        row = existing.get(text) or model.ItemSource(text=text)
        row.position = position
        rows.append(row)
    item.sources = rows


def add_item_sources(item: model.Item, sources: List[str]) -> bool:
    """Add the sources the item doesn't have yet, as many as fit.

    Returns whether any were added.
    """
    current = [source.text for source in item.sources]
    new = [
        source
        for source in dict.fromkeys(sources)
        if source
        and source not in current
        and not util.value_exceeds_column_size(source, model.ItemSource.text)
    ][: max(0, SOURCES_MAX - len(current))]
    if not new:
        return False
    update_item_sources(item, current + new)
    return True


def name_from_file_name(file_name: Optional[str]) -> Optional[str]:
    """An item name from a file name: no folders, no image extension."""
    if not file_name:
        return None
    base = re.split(r"[\\/]", file_name.strip())[-1]
    base = _NAME_EXTENSIONS.sub("", base).strip()
    return base[:MAX_NAME_LENGTH].strip() or None


def update_item_name(item: model.Item, name: Optional[str]) -> None:
    assert item
    name = (name or "").strip()
    if len(name) > MAX_NAME_LENGTH:
        raise InvalidItemNameError(
            "Name is too long (max %d characters)." % MAX_NAME_LENGTH
        )
    if re.search(r"[\x00-\x1f\x7f]", name):
        raise InvalidItemNameError("Name can't contain control characters.")
    item.name = name or None


def update_item_description(
    item: model.Item, description: Optional[str]
) -> None:
    assert item
    if description and len(description) > MAX_DESCRIPTION_LENGTH:
        raise InvalidItemDescriptionError(
            "Description is too long (max %d characters)."
            % MAX_DESCRIPTION_LENGTH
        )
    item.description = description or None


@sa.event.listens_for(model.Item, "after_insert")
def _after_item_insert(
    _mapper: Any, _connection: Any, item: model.Item
) -> None:
    _sync_item_content(item)


@sa.event.listens_for(model.Item, "after_update")
def _after_item_update(
    _mapper: Any, _connection: Any, item: model.Item
) -> None:
    _sync_item_content(item)


@sa.event.listens_for(model.Item, "before_delete")
def _before_item_delete(
    _mapper: Any, _connection: Any, item: model.Item
) -> None:
    if item.item_id:
        if config.config["delete_source_files"]:
            files.delete(get_item_content_path(item))
            files.delete(get_item_preview_path(item))
            files.delete(get_item_thumbnail_path(item))
            files.delete(get_item_large_thumbnail_path(item))


def _sync_item_content(item: model.Item) -> None:
    regenerate_thumb = False

    if hasattr(item, "__content"):
        content = getattr(item, "__content")
        files.save(get_item_content_path(item), content)
        delattr(item, "__content")
        regenerate_thumb = True

    if hasattr(item, "__preview"):
        preview = getattr(item, "__preview")
        if preview:
            files.save(get_item_preview_path(item), preview)
        else:
            files.delete(get_item_preview_path(item))
        delattr(item, "__preview")

    if hasattr(item, "__thumbnail"):
        if getattr(item, "__thumbnail"):
            files.save(
                get_item_thumbnail_backup_path(item),
                getattr(item, "__thumbnail"),
            )
        else:
            files.delete(get_item_thumbnail_backup_path(item))
        delattr(item, "__thumbnail")
        regenerate_thumb = True

    if regenerate_thumb:
        generate_item_thumbnail(item)


def purge_item_signature(item: model.Item) -> None:
    (
        db.session.query(model.ItemSignature)
        .filter(model.ItemSignature.item_id == item.item_id)
        .delete()
    )


def generate_item_signature(item: model.Item, content: bytes) -> None:
    try:
        unpacked_signature = image_hash.generate_signature(content)
        packed_signature = image_hash.pack_signature(unpacked_signature)
        words = image_hash.generate_words(unpacked_signature)

        db.session.add(
            model.ItemSignature(
                item=item, signature=packed_signature, words=words
            )
        )
    except errors.ProcessingError as ex:
        if not config.config["allow_broken_uploads"]:
            raise InvalidItemContentError(
                "Unable to generate image hash data."
            ) from ex


def update_item_content(item: model.Item, content: Optional[bytes]) -> None:
    assert item
    if not content:
        raise InvalidItemContentError("Item content missing.")

    flat = None  # type: Optional[art_files.FlatImage]
    item.mime_type = mime.get_mime_type(content)
    if mime.is_image(item.mime_type):
        if mime.is_animated_gif(content):
            item.type = model.Item.TYPE_ANIMATION
        else:
            item.type = model.Item.TYPE_IMAGE
    elif mime.is_art_file(item.mime_type):
        item.type = model.Item.TYPE_IMAGE
        try:
            flat = art_files.extract_flat_image(content, item.mime_type)
        except errors.ProcessingError as ex:
            raise InvalidItemContentError(str(ex)) from ex
    else:
        raise InvalidItemContentError(
            "Unhandled file type: %r" % item.mime_type
        )
    # the bytes everything that looks at the picture works on
    image_content = flat.preview if flat else content
    item.has_preview = bool(image_content)

    item.checksum = util.get_sha1(content)
    item.checksum_md5 = util.get_md5(content)
    other_item = (
        db.session.query(model.Item)
        .filter(model.Item.checksum == item.checksum)
        .filter(model.Item.item_id != item.item_id)
        .one_or_none()
    )
    if (
        other_item
        and other_item.item_id
        and other_item.item_id != item.item_id
    ):
        raise ItemAlreadyUploadedError(other_item)

    purge_item_signature(item)
    if image_content:
        generate_item_signature(item, image_content)
        colors.update_item_colors(item, image_content)
    else:
        item.colors = []

    item.file_size = len(content)
    # A crop chosen on the old image may not fit the new one; a crop on a
    # custom thumbnail stays.
    if item.thumbnail_crop and not files.has(
        get_item_thumbnail_backup_path(item)
    ):
        item.thumbnail_crop = None
    try:
        if flat:
            # the canvas of a drawing program's file, not of its preview
            item.canvas_width = flat.width
            item.canvas_height = flat.height
        else:
            image = images.Image(content)
            item.canvas_width = image.width
            item.canvas_height = image.height
    except errors.ProcessingError as ex:
        logger.exception(ex)
        if not config.config["allow_broken_uploads"]:
            raise InvalidItemContentError(
                "Unable to process image metadata"
            ) from ex
        else:
            item.canvas_width = None
            item.canvas_height = None
    if (item.canvas_width is not None and item.canvas_width <= 0) or (
        item.canvas_height is not None and item.canvas_height <= 0
    ):
        if not config.config["allow_broken_uploads"]:
            raise InvalidItemContentError(
                "Invalid image dimensions returned during processing"
            )
        else:
            item.canvas_width = None
            item.canvas_height = None
    setattr(item, "__content", content)
    setattr(item, "__preview", flat.preview if flat else None)


def update_item_thumbnail(
    item: model.Item, content: Optional[bytes] = None
) -> None:
    """Set or (with empty content) clear the custom thumbnail.

    Either way the crop goes, since it was chosen on the old image.
    """
    assert item
    setattr(item, "__thumbnail", content)
    item.thumbnail_crop = None
    item.thumbnail_version = (item.thumbnail_version or 0) + 1


def update_item_thumbnail_crop(item: model.Item, crop: Any) -> None:
    """Set the square of the thumbnail that grid tiles show.

    `crop` is None (the default centre crop) or {"x", "y", "size"}: the
    top-left corner as fractions of the image's width and height, and the
    side as a fraction of its shorter side. Clients keep the square inside
    the image when they draw it.
    """
    assert item
    if crop is None:
        item.thumbnail_crop = None
        return
    if not isinstance(crop, dict) or set(crop.keys()) != {"x", "y", "size"}:
        raise InvalidItemThumbnailCropError(
            "Thumbnail crop must be null or have x, y and size."
        )
    values = {}
    for key in ("x", "y", "size"):
        value = crop[key]
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise InvalidItemThumbnailCropError(
                "Thumbnail crop %r must be a number." % key
            )
        values[key] = round(float(value), 4)
    if not 0 <= values["x"] < 1 or not 0 <= values["y"] < 1:
        raise InvalidItemThumbnailCropError(
            "Thumbnail crop x and y must be between 0 and 1."
        )
    if not 0.05 <= values["size"] <= 1:
        raise InvalidItemThumbnailCropError(
            "Thumbnail crop size must be between 0.05 and 1."
        )
    item.thumbnail_crop = values


def generate_item_thumbnail(item: model.Item) -> None:
    """Make the small and the large thumbnail of an item."""
    assert item
    if files.has(get_item_thumbnail_backup_path(item)):
        content = files.get(get_item_thumbnail_backup_path(item))
    else:
        content = get_item_image_content(item)
        if content is None and mime.is_art_file(item.mime_type):
            # nothing to draw: the client shows a placeholder
            files.delete(get_item_thumbnail_path(item))
            files.delete(get_item_large_thumbnail_path(item))
            return
    sizes = config.config["thumbnails"]
    for path, size in (
        (get_item_thumbnail_path(item), sizes["item_size"]),
        (get_item_large_thumbnail_path(item), sizes["item_large_size"]),
    ):
        try:
            assert content
            image = images.Image(content)
            image.resize_fill(int(size), int(size))
            files.save(path, image.to_webp())
        except errors.ProcessingError:
            files.save(path, EMPTY_PIXEL)


def update_item_tags(
    item: model.Item, tag_names: List[str], prefixes: bool = True
) -> List[model.Tag]:
    """Set the item's tags. Returns the tags this created.

    With `prefixes`, "artist:name" makes an Artist tag called "name".
    """
    assert item
    existing_tags, new_tags = tags.get_or_create_tags_by_names(
        tag_names, prefixes
    )
    _record_rejections(item, existing_tags)
    item.tags = existing_tags + new_tags
    return new_tags


def _record_rejections(item: model.Item, kept: List[model.Tag]) -> None:
    """Remember auto tags someone takes off the item.

    Running auto-tagging again then won't add them back.
    """
    if not item.item_id:
        return
    flags = get_item_tag_flags(item)
    kept_ids = {tag.tag_id for tag in kept}
    removed = [
        tag
        for tag in item.tags
        if tag.tag_id not in kept_ids
        and flags.get(tag.tag_id, (model.ItemTag.SOURCE_MANUAL,))[0]
        != model.ItemTag.SOURCE_MANUAL
    ]
    if not removed:
        return
    known = {
        row[0]
        for row in db.session.query(model.ItemTagRejection.name)
        .filter(model.ItemTagRejection.item_id == item.item_id)
        .all()
    }
    for tag in removed:
        for tag_name in tag.names:
            name = tag_name.name.strip().lower()
            if name not in known:
                known.add(name)
                db.session.add(model.ItemTagRejection(item.item_id, name))


def get_item_tag_flags(
    item: model.Item,
) -> Dict[int, Tuple[str, bool, Optional[float]]]:
    """Map tag id to (source, confirmed, confidence) for an item's tags."""
    if not item.item_id:
        return {}
    rows = (
        db.session.query(
            model.ItemTag.tag_id,
            model.ItemTag.source,
            model.ItemTag.confirmed,
            model.ItemTag.confidence,
        )
        .filter(model.ItemTag.item_id == item.item_id)
        .all()
    )
    return {row[0]: (row[1], row[2], row[3]) for row in rows}


def set_item_tag_flags(
    item: model.Item,
    tag: model.Tag,
    source: str,
    confirmed: bool,
    confidence: Optional[float] = None,
) -> None:
    """Record where a tag on the item came from (for the auto-tagger)."""
    assert item
    assert tag
    if source not in model.ItemTag.SOURCES:
        raise InvalidItemTagError("Invalid tag source: %r." % source)
    db.session.flush()
    item_tag = db.session.get(model.ItemTag, (item.item_id, tag.tag_id))
    if not item_tag:
        raise InvalidItemTagError(
            "Tag %r is not on this item." % tag.first_name
        )
    item_tag.source = source
    item_tag.confirmed = confirmed
    item_tag.confidence = confidence


def confirm_item_tags(item: model.Item, tag_names: List[str]) -> None:
    """Mark unconfirmed tags as reviewed and kept."""
    assert item
    if not tag_names:
        return
    db.session.flush()
    tag_ids = [
        tag.tag_id for tag in tags.get_tags_by_names(tag_names, prefixes=False)
    ]
    on_item = {tag.tag_id for tag in item.tags}
    if len(tag_ids) != len(set(tag_names)) or not set(tag_ids) <= on_item:
        raise InvalidItemTagError(
            "Only tags that are on the item can be confirmed."
        )
    (
        db.session.query(model.ItemTag)
        .filter(model.ItemTag.item_id == item.item_id)
        .filter(model.ItemTag.tag_id.in_(tag_ids))
        .update({"confirmed": True}, synchronize_session=False)
    )


def update_item_notes(item: model.Item, notes: Any) -> None:
    assert item
    item.notes = []
    for note in notes:
        for field in ("polygon", "text"):
            if field not in note:
                raise InvalidItemNoteError("Note is missing %r field." % field)
        if not isinstance(note["text"], str) or not note["text"].strip():
            raise InvalidItemNoteError("A note's text cannot be empty.")
        if not isinstance(note["polygon"], (list, tuple)):
            raise InvalidItemNoteError(
                "A note's polygon must be a list of points."
            )
        if len(note["polygon"]) < 3:
            raise InvalidItemNoteError(
                "A note's polygon must have at least 3 points."
            )
        for point in note["polygon"]:
            if not isinstance(point, (list, tuple)):
                raise InvalidItemNoteError(
                    "A note's polygon point must be a list of length 2."
                )
            if len(point) != 2:
                raise InvalidItemNoteError(
                    "A point in note's polygon must have two coordinates."
                )
            try:
                pos_x = float(point[0])
                pos_y = float(point[1])
                if not 0 <= pos_x <= 1 or not 0 <= pos_y <= 1:
                    raise InvalidItemNoteError(
                        "All points must fit in the image (0..1 range)."
                    )
            except ValueError as ex:
                raise InvalidItemNoteError(
                    "A point in note's polygon must be numeric."
                ) from ex
        if len(note["text"]) > NOTE_TEXT_MAX:
            raise InvalidItemNoteError(
                "A note's text can be at most %d characters." % NOTE_TEXT_MAX
            )
        item.notes.append(
            model.ItemNote(polygon=note["polygon"], text=note["text"])
        )


def delete(item: model.Item) -> None:
    """Delete an item for good (see trash() for the restorable delete)."""
    assert item
    db.session.delete(item)


def trash(item: model.Item) -> None:
    """Move an item to the Trash; it's purged after trash_days days."""
    assert item
    if not item.trashed_time:
        item.trashed_time = util.utcnow()


def restore(item: model.Item) -> None:
    """Take an item back out of the Trash."""
    assert item
    item.trashed_time = None


def get_trash_days() -> int:
    return int(config.config.get("trash_days", 30))


def get_expired_trash(
    older_than: Optional[timedelta] = None,
) -> List[model.Item]:
    """Items in the Trash for longer than older_than (default: trash_days).

    Pass timedelta(0) to get everything in the Trash.
    """
    if older_than is None:
        older_than = timedelta(days=get_trash_days())
    cutoff = util.utcnow() - older_than
    return (
        db.session.query(model.Item)
        .filter(model.Item.trashed_time != None)  # noqa: E711
        .filter(model.Item.trashed_time <= cutoff)
        .order_by(model.Item.item_id.asc())
        .all()
    )


def purge_trash(
    older_than: Optional[timedelta] = None,
    auth_user: Optional[model.User] = None,
) -> int:
    """Delete items that stayed in the Trash too long. Returns the count."""
    expired = get_expired_trash(older_than)
    for item in expired:
        snapshots.delete(item, auth_user)
        purge_item_signature(item)
        delete(item)
    db.session.flush()
    return len(expired)


def merge_items(
    source_item: model.Item, target_item: model.Item, replace_content: bool
) -> None:
    assert source_item
    assert target_item
    if source_item.item_id == target_item.item_id:
        raise InvalidItemMergeError("Cannot merge item with itself.")

    def merge_tables(
        table: model.Base,
        anti_dup_func: Optional[Callable[[model.Base, model.Base], bool]],
        source_item_id: int,
        target_item_id: int,
    ) -> None:
        alias1 = table
        alias2 = sa.orm.aliased(table)
        update_stmt = sa.sql.expression.update(alias1).where(
            alias1.item_id == source_item_id
        )

        if anti_dup_func is not None:
            update_stmt = update_stmt.where(
                ~sa.exists()
                .where(anti_dup_func(alias1, alias2))
                .where(alias2.item_id == target_item_id)
            )

        update_stmt = update_stmt.values(item_id=target_item_id)
        db.session.execute(update_stmt)

    def merge_tags(source_item_id: int, target_item_id: int) -> None:
        merge_tables(
            model.ItemTag,
            lambda alias1, alias2: alias1.tag_id == alias2.tag_id,
            source_item_id,
            target_item_id,
        )

    def merge_folders(source_item_id: int, target_item_id: int) -> None:
        merge_tables(
            model.FolderItem,
            lambda alias1, alias2: alias1.folder_id == alias2.folder_id,
            source_item_id,
            target_item_id,
        )

    merge_tags(source_item.item_id, target_item.item_id)
    merge_folders(source_item.item_id, target_item.item_id)
    # filing either copy takes the merged item out of the Inbox
    target_item.inbox = target_item.inbox and source_item.inbox
    add_item_sources(target_item, [s.text for s in source_item.sources])

    content = None
    if replace_content:
        content = files.get(get_item_content_path(source_item))

    # fixes unknown issue with SA's cascade deletions
    purge_item_signature(source_item)
    delete(source_item)
    db.session.flush()

    if content is not None:
        update_item_content(target_item, content)


def _flat_image_of(content: bytes) -> bytes:
    """The flattened image if the file is a drawing program's, else as is."""
    mime_type = mime.get_mime_type(content)
    if not mime.is_art_file(mime_type):
        return content
    flat = art_files.extract_flat_image(content, mime_type)
    if not flat.preview:
        raise errors.ProcessingError("The file has no flattened image.")
    return flat.preview


def search_by_image_exact(image_content: bytes) -> Optional[model.Item]:
    checksum = util.get_sha1(image_content)
    return (
        db.session.query(model.Item)
        .filter(model.Item.checksum == checksum)
        .one_or_none()
    )


def search_by_image(image_content: bytes) -> List[Tuple[float, model.Item]]:
    image_content = _flat_image_of(image_content)
    query_signature = image_hash.generate_signature(image_content)
    query_words = image_hash.generate_words(query_signature)

    """
    The unnest function is used here to expand one row containing the 'words'
    array into multiple rows each containing a singular word.

    Documentation of the unnest function can be found here:
    https://www.postgresql.org/docs/9.2/functions-array.html
    """

    dbquery = """
    SELECT s.item_id, s.signature, count(a.query) AS score
    FROM item_signature AS s, unnest(s.words, :q) AS a(word, query)
    WHERE a.word = a.query
    GROUP BY s.item_id
    ORDER BY score DESC LIMIT 100;
    """

    candidates = db.session.execute(sa.text(dbquery), {"q": query_words})
    data = tuple(
        zip(
            *[
                (item_id, image_hash.unpack_signature(packedsig))
                for item_id, packedsig, score in candidates
            ]
        )
    )
    if data:
        candidate_item_ids, sigarray = data
        distances = image_hash.normalized_distance(sigarray, query_signature)
        return [
            (distance, try_get_item_by_id(candidate_item_id))
            for candidate_item_id, distance in zip(
                candidate_item_ids, distances
            )
            if distance < image_hash.DISTANCE_CUTOFF
        ]
    else:
        return []
