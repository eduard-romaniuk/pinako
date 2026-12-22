import re
from typing import Any, Callable, Dict, List, Optional, Tuple

import sqlalchemy as sa

from pinako import config, db, errors, model, rest
from pinako.func import serialization, tag_categories, util


class TagNotFoundError(errors.NotFoundError):
    pass


class TagAlreadyExistsError(errors.ValidationError):
    pass


class InvalidTagNameError(errors.ValidationError):
    pass


class InvalidTagRelationError(errors.ValidationError):
    pass


class InvalidTagCategoryError(errors.ValidationError):
    pass


class InvalidTagDescriptionError(errors.ValidationError):
    pass


class InvalidTagTypeError(errors.ValidationError):
    pass


class InvalidTagLinkError(errors.ValidationError):
    pass


MAX_LINKS = 50
LINK_REGEX = re.compile(r"https?://[^\s/]+\S*", re.IGNORECASE)


# prefixes that set the type of a tag when it gets created from a name,
# e.g. "artist:name" creates an Artist tag called "name"
TYPE_PREFIXES = {
    "artist": model.Tag.TYPE_ARTIST,
    "series": model.Tag.TYPE_SERIES,
    "char": model.Tag.TYPE_CHARACTER,
    "character": model.Tag.TYPE_CHARACTER,
    "general": model.Tag.TYPE_GENERAL,
    "meta": model.Tag.TYPE_META,
}


def split_type_prefix(name: str) -> Tuple[Optional[str], str]:
    """Split "artist:name" into ("artist", "name").

    Names without a known prefix come back unchanged with no type.
    """
    prefix, sep, rest = name.partition(":")
    if sep and rest and prefix.lower() in TYPE_PREFIXES:
        return TYPE_PREFIXES[prefix.lower()], rest
    return None, name


def _verify_name_validity(name: str) -> None:
    if util.value_exceeds_column_size(name, model.TagName.name):
        raise InvalidTagNameError("Name is too long.")
    name_regex = config.config["tag_name_regex"]
    if not re.fullmatch(name_regex, name):
        raise InvalidTagNameError("Name must satisfy regex %r." % name_regex)
    if name in [".", ".."]:
        raise InvalidTagNameError(f"Tag `{name}` is not allowed.")


def _get_names(tag: model.Tag) -> List[str]:
    assert tag
    return [tag_name.name for tag_name in tag.names]


def _lower_list(names: List[str]) -> List[str]:
    return [name.lower() for name in names]


def _check_name_intersection(
    names1: List[str], names2: List[str], case_sensitive: bool
) -> bool:
    if not case_sensitive:
        names1 = _lower_list(names1)
        names2 = _lower_list(names2)
    return len(set(names1).intersection(names2)) > 0


def _type_order(tag_type: str) -> int:
    try:
        return model.Tag.TYPES.index(tag_type)
    except ValueError:
        return len(model.Tag.TYPES)


def sort_tags(tags: List[model.Tag]) -> List[model.Tag]:
    default_category_name = (
        tag_categories.get_default_category_name()
        if any(tag.category for tag in tags)
        else None
    )

    def key(tag: model.Tag) -> Tuple[Any, ...]:
        category = tag.category
        return (
            _type_order(tag.type),
            category.order if category else 0,
            category is not None and default_category_name == category.name,
            category.name if category else "",
            tag.names[0].name,
        )

    return sorted(tags, key=key)


def get_category_name(tag: model.Tag) -> Optional[str]:
    return tag.category.name if tag.category else None


def serialize_relation(tag):
    return {
        "names": [tag_name.name for tag_name in tag.names],
        "type": tag.type,
        "category": get_category_name(tag),
        "usages": tag.item_count,
    }


# how many of a tag's newest items coverItems returns
COVER_ITEM_COUNT = 3


class TagSerializer(serialization.BaseSerializer):
    _on_request = ("coverItems",)

    def __init__(
        self, tag: model.Tag, auth_user: Optional[model.User] = None
    ) -> None:
        self.tag = tag
        self.auth_user = auth_user

    def _serializers(self) -> Dict[str, Callable[[], Any]]:
        return {
            "names": self.serialize_names,
            "type": self.serialize_type,
            "category": self.serialize_category,
            "version": self.serialize_version,
            "description": self.serialize_description,
            "creationTime": self.serialize_creation_time,
            "lastEditTime": self.serialize_last_edit_time,
            "usages": self.serialize_usages,
            "links": self.serialize_links,
            "suggestions": self.serialize_suggestions,
            "implications": self.serialize_implications,
            "coverItems": self.serialize_cover_items,
        }

    def serialize_names(self) -> Any:
        return [tag_name.name for tag_name in self.tag.names]

    def serialize_type(self) -> Any:
        return self.tag.type

    def serialize_category(self) -> Any:
        return get_category_name(self.tag)

    def serialize_version(self) -> Any:
        return self.tag.version

    def serialize_description(self) -> Any:
        return self.tag.description

    def serialize_creation_time(self) -> Any:
        return self.tag.creation_time

    def serialize_last_edit_time(self) -> Any:
        return self.tag.last_edit_time

    def serialize_usages(self) -> Any:
        return self.tag.item_count

    def serialize_links(self) -> Any:
        return [link.url for link in self.tag.links]

    def serialize_suggestions(self) -> Any:
        return [
            serialize_relation(relation)
            for relation in sort_tags(self.tag.suggestions)
        ]

    def serialize_implications(self) -> Any:
        return [
            serialize_relation(relation)
            for relation in sort_tags(self.tag.implications)
        ]

    def serialize_cover_items(self) -> Any:
        """The tag's newest items outside Trash, for cover images."""
        # pinako.func.items imports this module
        from pinako.func import auth, items

        if not self.auth_user or not auth.has_privilege(
            self.auth_user, "items:list"
        ):
            return []
        newest = (
            db.session.query(model.Item)
            .options(
                sa.orm.lazyload("*"), sa.orm.selectinload(model.Item.colors)
            )
            .join(model.ItemTag, model.ItemTag.item_id == model.Item.item_id)
            .filter(model.ItemTag.tag_id == self.tag.tag_id)
            .filter(model.Item.trashed_time == None)  # noqa: E711
            .order_by(model.Item.item_id.desc())
            .limit(COVER_ITEM_COUNT)
            .all()
        )
        return [
            items.serialize_item(
                item,
                self.auth_user,
                options=["id", "thumbnailUrl", "dominantColor"],
            )
            for item in newest
        ]


def serialize_tag(
    tag: model.Tag,
    options: List[str] = [],
    auth_user: Optional[model.User] = None,
) -> Optional[rest.Response]:
    if not tag:
        return None
    return TagSerializer(tag, auth_user).serialize(options)


def try_get_tag_by_name(name: str) -> Optional[model.Tag]:
    return (
        db.session.query(model.Tag)
        .join(model.TagName)
        .filter(sa.func.lower(model.TagName.name) == name.lower())
        .one_or_none()
    )


def get_tag_by_name(name: str) -> model.Tag:
    tag = try_get_tag_by_name(name)
    if not tag:
        raise TagNotFoundError("Tag %r not found." % name)
    return tag


def get_tags_by_names(
    names: List[str], prefixes: bool = True
) -> List[model.Tag]:
    """Find tags by name. With `prefixes`, "artist:name" finds "name"."""
    if prefixes:
        names = [split_type_prefix(name)[1] for name in names]
    names = util.icase_unique(names)
    if len(names) == 0:
        return []
    return (
        db.session.query(model.Tag)
        .join(model.TagName)
        .filter(
            sa.sql.or_(
                sa.func.lower(model.TagName.name) == name.lower()
                for name in names
            )
        )
        .all()
    )


def get_or_create_tags_by_names(
    names: List[str], prefixes: bool = True
) -> Tuple[List[model.Tag], List[model.Tag]]:
    """Return (existing tags, new tags) for the names.

    With `prefixes`, "artist:name" makes an Artist tag called "name";
    without, names are taken as they are.
    """
    typed_names = []  # type: List[Tuple[Optional[str], str]]
    seen = set()  # type: Set[str]
    for raw_name in names:
        tag_type, name = (
            split_type_prefix(raw_name) if prefixes else (None, raw_name)
        )
        if name.lower() not in seen:
            seen.add(name.lower())
            typed_names.append((tag_type, name))
    existing_tags = get_tags_by_names(
        [name for _, name in typed_names], prefixes=False
    )
    new_tags = []
    for tag_type, name in typed_names:
        found = False
        for existing_tag in existing_tags:
            if _check_name_intersection(
                _get_names(existing_tag), [name], False
            ):
                found = True
                break
        if not found:
            new_tag = create_tag(
                names=[name],
                category_name=None,
                suggestions=[],
                implications=[],
                tag_type=tag_type or model.Tag.TYPE_GENERAL,
            )
            db.session.add(new_tag)
            new_tags.append(new_tag)
    return existing_tags, new_tags


def get_tag_siblings(tag: model.Tag) -> List[model.Tag]:
    assert tag
    tag_alias = sa.orm.aliased(model.Tag)
    pt_alias1 = sa.orm.aliased(model.ItemTag)
    pt_alias2 = sa.orm.aliased(model.ItemTag)
    result = (
        db.session.query(tag_alias, sa.func.count(pt_alias2.item_id))
        .join(pt_alias1, pt_alias1.tag_id == tag_alias.tag_id)
        .join(pt_alias2, pt_alias2.item_id == pt_alias1.item_id)
        .filter(pt_alias2.tag_id == tag.tag_id)
        .filter(pt_alias1.tag_id != tag.tag_id)
        .group_by(tag_alias.tag_id)
        .order_by(sa.func.count(pt_alias2.item_id).desc())
        .order_by(tag_alias.first_name)
        .limit(50)
    )
    return result


def delete(source_tag: model.Tag) -> None:
    assert source_tag
    db.session.execute(
        sa.sql.expression.delete(model.TagSuggestion).where(
            model.TagSuggestion.child_id == source_tag.tag_id
        )
    )
    db.session.execute(
        sa.sql.expression.delete(model.TagImplication).where(
            model.TagImplication.child_id == source_tag.tag_id
        )
    )
    db.session.delete(source_tag)


def merge_tags(source_tag: model.Tag, target_tag: model.Tag) -> None:
    assert source_tag
    assert target_tag
    if source_tag.tag_id == target_tag.tag_id:
        raise InvalidTagRelationError("Cannot merge tag with itself.")

    def merge_items(source_tag_id: int, target_tag_id: int) -> None:
        alias1 = model.ItemTag
        alias2 = sa.orm.aliased(model.ItemTag)
        update_stmt = sa.sql.expression.update(alias1).where(
            alias1.tag_id == source_tag_id
        )
        update_stmt = update_stmt.where(
            ~sa.exists()
            .where(alias1.item_id == alias2.item_id)
            .where(alias2.tag_id == target_tag_id)
        )
        update_stmt = update_stmt.values(tag_id=target_tag_id)
        db.session.execute(update_stmt)

    def merge_relations(
        table: model.Base, source_tag_id: int, target_tag_id: int
    ) -> None:
        alias1 = table
        alias2 = sa.orm.aliased(table)
        update_stmt = (
            sa.sql.expression.update(alias1)
            .where(alias1.parent_id == source_tag_id)
            .where(alias1.child_id != target_tag_id)
            .where(
                ~sa.exists()
                .where(alias2.child_id == alias1.child_id)
                .where(alias2.parent_id == target_tag_id)
            )
            .values(parent_id=target_tag_id)
        )
        db.session.execute(update_stmt)

        update_stmt = (
            sa.sql.expression.update(alias1)
            .where(alias1.child_id == source_tag_id)
            .where(alias1.parent_id != target_tag_id)
            .where(
                ~sa.exists()
                .where(alias2.parent_id == alias1.parent_id)
                .where(alias2.child_id == target_tag_id)
            )
            .values(child_id=target_tag_id)
        )
        db.session.execute(update_stmt)

    def merge_suggestions(source_tag_id: int, target_tag_id: int) -> None:
        merge_relations(model.TagSuggestion, source_tag_id, target_tag_id)

    def merge_implications(source_tag_id: int, target_tag_id: int) -> None:
        merge_relations(model.TagImplication, source_tag_id, target_tag_id)

    def merge_links(source_tag: model.Tag, target_tag: model.Tag) -> None:
        urls = [link.url for link in target_tag.links]
        for link in source_tag.links:
            if link.url not in urls:
                urls.append(link.url)
        update_tag_links(target_tag, urls[:MAX_LINKS])

    def merge_folder_auto_tags(source_tag_id: int, target_tag_id: int) -> None:
        # rows left on the source go with it when it's deleted
        alias1 = model.FolderAutoTag
        alias2 = sa.orm.aliased(model.FolderAutoTag)
        db.session.execute(
            sa.sql.expression.update(alias1)
            .where(alias1.tag_id == source_tag_id)
            .where(
                ~sa.exists()
                .where(alias2.folder_id == alias1.folder_id)
                .where(alias2.tag_id == target_tag_id)
            )
            .values(tag_id=target_tag_id)
        )

    def merge_names(source_tag: model.Tag, target_tag: model.Tag) -> None:
        # names are unique across all tags, so these can't clash
        order = max(tag_name.order for tag_name in target_tag.names) + 1
        for i, tag_name in enumerate(source_tag.names[:]):
            source_tag.names.remove(tag_name)
            tag_name.order = order + i
            target_tag.names.append(tag_name)

    merge_items(source_tag.tag_id, target_tag.tag_id)
    merge_folder_auto_tags(source_tag.tag_id, target_tag.tag_id)
    merge_links(source_tag, target_tag)
    merge_names(source_tag, target_tag)
    merge_suggestions(source_tag.tag_id, target_tag.tag_id)
    merge_implications(source_tag.tag_id, target_tag.tag_id)
    delete(source_tag)


def create_tag(
    names: List[str],
    category_name: Optional[str],
    suggestions: List[str],
    implications: List[str],
    tag_type: str = model.Tag.TYPE_GENERAL,
) -> model.Tag:
    tag = model.Tag()
    tag.creation_time = util.utcnow()
    update_tag_names(tag, names)
    update_tag_type(tag, tag_type)
    if category_name:
        update_tag_category_name(tag, category_name)
    update_tag_suggestions(tag, suggestions)
    update_tag_implications(tag, implications)
    return tag


def update_tag_type(tag: model.Tag, tag_type: str) -> None:
    """Set the fixed type of a tag.

    Only General tags have a custom category: switching to another type
    clears it, and switching to General puts the tag in the default one.
    """
    assert tag
    tag_type = (tag_type or "").lower()
    if tag_type not in model.Tag.TYPES:
        raise InvalidTagTypeError(
            "Invalid tag type: %r. Valid types: %r."
            % (tag_type, list(model.Tag.TYPES))
        )
    tag.type = tag_type
    if tag_type == model.Tag.TYPE_GENERAL:
        if not tag.category:
            tag.category = tag_categories.get_default_category()
    else:
        tag.category = None


def update_tag_category_name(tag: model.Tag, category_name: str) -> None:
    assert tag
    category = tag_categories.get_category_by_name(category_name)
    if (tag.type or model.Tag.TYPE_GENERAL) != model.Tag.TYPE_GENERAL:
        raise InvalidTagCategoryError(
            "Only General tags have a category; this tag is %r." % tag.type
        )
    tag.category = category


def update_tag_names(tag: model.Tag, names: List[str]) -> None:
    # sanitize
    assert tag
    names = util.icase_unique([name for name in names if name])
    if not len(names):
        raise InvalidTagNameError("At least one name must be specified.")
    for name in names:
        _verify_name_validity(name)

    # check for existing tags
    expr = sa.sql.false()
    for name in names:
        expr = expr | (sa.func.lower(model.TagName.name) == name.lower())
    if tag.tag_id:
        expr = expr & (model.TagName.tag_id != tag.tag_id)
    taken = db.session.query(model.TagName).filter(expr).first()
    if taken:
        owner = db.session.query(model.Tag).get(taken.tag_id)
        raise TagAlreadyExistsError(
            "\u201c%s\u201d is already a name of the tag \u201c%s\u201d."
            % (taken.name, owner.names[0].name)
        )

    # remove unwanted items
    for tag_name in tag.names[:]:
        if not _check_name_intersection([tag_name.name], names, True):
            tag.names.remove(tag_name)
    # add wanted items
    for name in names:
        if not _check_name_intersection(_get_names(tag), [name], True):
            tag.names.append(model.TagName(name, -1))

    # set alias order to match the request
    for i, name in enumerate(names):
        for tag_name in tag.names:
            if tag_name.name.lower() == name.lower():
                tag_name.order = i


def with_implications(
    tag_list: List[model.Tag],
    skip: Optional[Callable[[model.Tag], bool]] = None,
) -> List[model.Tag]:
    """The tags and everything they imply, directly or through others.

    Implied tags that `skip` is true for are left out, and so is what only
    they imply.
    """
    result = list(dict.fromkeys(tag_list))
    seen = {tag.tag_id for tag in result}
    # grows while it's walked
    for tag in result:
        for implied in tag.implications:
            if implied.tag_id in seen or (skip and skip(implied)):
                continue
            seen.add(implied.tag_id)
            result.append(implied)
    return result


# TODO: what to do with relations that do not yet exist?
def update_tag_implications(tag: model.Tag, relations: List[str]) -> None:
    assert tag
    relations = [split_type_prefix(name)[1] for name in relations]
    if _check_name_intersection(_get_names(tag), relations, False):
        raise InvalidTagRelationError("Tag cannot imply itself.")
    tag.implications = get_tags_by_names(relations)


# TODO: what to do with relations that do not yet exist?
def update_tag_suggestions(tag: model.Tag, relations: List[str]) -> None:
    assert tag
    relations = [split_type_prefix(name)[1] for name in relations]
    if _check_name_intersection(_get_names(tag), relations, False):
        raise InvalidTagRelationError("Tag cannot suggest itself.")
    tag.suggestions = get_tags_by_names(relations)


def update_tag_links(tag: model.Tag, links: List[str]) -> None:
    """Replace the external links of a tag, keeping the given order."""
    assert tag
    urls: List[str] = []
    for link in links:
        url = (link or "").strip()
        if not url:
            continue
        if not LINK_REGEX.fullmatch(url):
            raise InvalidTagLinkError(
                "Link %r must start with http:// or https://." % url
            )
        if util.value_exceeds_column_size(url, model.TagLink.url):
            raise InvalidTagLinkError("Link is too long.")
        if url in urls:
            raise InvalidTagLinkError("Link %r is already there." % url)
        urls.append(url)
    if len(urls) > MAX_LINKS:
        raise InvalidTagLinkError(
            "A tag can have at most %d links." % MAX_LINKS
        )
    if urls == [link.url for link in tag.links]:
        return
    tag.links = [model.TagLink(url, order) for order, url in enumerate(urls)]


def update_tag_description(tag: model.Tag, description: str) -> None:
    assert tag
    if util.value_exceeds_column_size(description, model.Tag.description):
        raise InvalidTagDescriptionError("Description is too long.")
    tag.description = description or None
