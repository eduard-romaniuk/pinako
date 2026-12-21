import re
from typing import Any, Dict, List, Optional, Tuple

import sqlalchemy as sa

from pinako import db, errors, model
from pinako.func import colors, util
from pinako.search import criteria
from pinako.search.configs import util as search_util
from pinako.search.configs.base_search_config import BaseSearchConfig, Filter
from pinako.search.query import SearchQuery
from pinako.search.typing import SaColumn, SaQuery


def _type_transformer(value: str) -> str:
    available_values = {
        "image": model.Item.TYPE_IMAGE,
        "animation": model.Item.TYPE_ANIMATION,
        "animated": model.Item.TYPE_ANIMATION,
        "anim": model.Item.TYPE_ANIMATION,
        "gif": model.Item.TYPE_ANIMATION,
    }
    return search_util.enum_transformer(available_values, value)


_EXTENSION_MIME_TYPES = {
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
    "gif": "image/gif",
    "webp": "image/webp",
    "avif": "image/avif",
    "bmp": "image/bmp",
    "heic": "image/heic",
    "heif": "image/heif",
    "psd": "image/vnd.adobe.photoshop",
    "kra": "application/x-krita",
    "ora": "image/openraster",
    "clip": "application/x-clip-studio-paint",
}


# The extension each MIME type is shown with, for sorting by extension.
_MIME_TYPE_EXTENSIONS = {
    mime_type: extension
    for extension, mime_type in _EXTENSION_MIME_TYPES.items()
    if extension != "jpeg"
}


def _extension_transformer(value: str) -> str:
    return search_util.enum_transformer(_EXTENSION_MIME_TYPES, value)


def _source_transformer(value: str) -> str:
    return search_util.wildcard_transformer("*" + value + "*")


def _description_transformer(value: str) -> str:
    return search_util.wildcard_transformer("*" + value + "*")


def _name_transformer(value: str) -> str:
    return search_util.wildcard_transformer("*" + value + "*")


def _user_filter(
    query: SaQuery, criterion: Optional[criteria.BaseCriterion], negated: bool
) -> SaQuery:
    assert criterion
    if isinstance(criterion, criteria.PlainCriterion) and not criterion.value:
        expr = model.Item.user_id == None  # noqa: E711
        if negated:
            expr = ~expr
        return query.filter(expr)
    return search_util.create_subquery_filter(
        model.Item.user_id,
        model.User.user_id,
        model.User.name,
        search_util.create_str_filter,
    )(query, criterion, negated)


def _note_filter(
    query: SaQuery, criterion: Optional[criteria.BaseCriterion], negated: bool
) -> SaQuery:
    assert criterion
    return search_util.create_subquery_filter(
        model.Item.item_id,
        model.ItemNote.item_id,
        model.ItemNote.text,
        search_util.create_str_filter,
    )(query, criterion, negated)


# text: matches names (allowing typos), descriptions and note text
TEXT_TYPO_MIN_LENGTH = 4
TEXT_TIER_NAME = 0
TEXT_TIER_NAME_TYPO = 1
TEXT_TIER_OTHER = 2


def text_words(criterion: criteria.BaseCriterion) -> List[str]:
    """The words of a text: value, with escapes removed.

    The raw text is used, so commas and dots are plain characters here.
    """
    raw = re.sub(r"\\(.)", r"\1", criterion.original_text)
    return [w for w in raw.lower().split() if w]


def _contains(column: SaColumn, word: str) -> Any:
    esc = word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return column.ilike("%" + esc + "%", escape="\\")


def _max_typos(word: str) -> int:
    if len(word) < TEXT_TYPO_MIN_LENGTH:
        return 0
    return 1 if len(word) < 8 else 2


def _swaps(word: str) -> List[str]:
    """`word` with two neighbouring letters swapped, every way."""
    return [
        word[:i] + word[i + 1] + word[i] + word[i + 2 :]
        for i in range(len(word) - 1)
        if word[i] != word[i + 1]
    ]


def _name_contains(word: str) -> Any:
    return _contains(model.Item.name, word)


def _name_typo(word: str) -> Any:
    """A word of the name (split on anything but letters and digits) is a
    typo of `word`: one wrong, missing, extra or swapped letter (two for
    long words)."""
    k = _max_typos(word)
    if not k:
        return sa.sql.false()
    name_word = sa.func.regexp_split_to_table(
        sa.func.lower(sa.func.coalesce(model.Item.name, "")),
        "[^[:alnum:]]+",
    ).column_valued("name_word")
    close = sa.func.levenshtein_less_equal(name_word, word, k) <= k
    swaps = _swaps(word)
    if swaps:
        close = sa.or_(close, name_word.in_(swaps))
    return sa.exists(sa.select(sa.literal(1)).where(close))


def _other_text(word: str) -> Any:
    note = (
        sa.select(model.ItemNote.item_id)
        .where(model.ItemNote.item_id == model.Item.item_id)
        .where(_contains(model.ItemNote.text, word))
        .exists()
    )
    return sa.or_(_contains(model.Item.description, word), note)


def _text_filter(
    query: SaQuery, criterion: Optional[criteria.BaseCriterion], negated: bool
) -> SaQuery:
    """text:<words>: every word is in the name (typos allowed), the
    description or a note."""
    assert criterion
    words = text_words(criterion)
    if not words:
        return query
    # name and description may be NULL: NULL counts as no match
    expr = sa.and_(
        *[
            sa.func.coalesce(
                sa.or_(_name_contains(w), _name_typo(w), _other_text(w)),
                sa.false(),
            )
            for w in words
        ]
    )
    if negated:
        expr = ~expr
    return query.filter(expr)


def _text_relevance(words: List[str]) -> Any:
    """Lower is better: per word, 0 for a name match, 1 for a name match
    with typos, 2 for a description or note match."""
    return sum(
        (
            sa.case(
                (
                    sa.func.coalesce(_name_contains(w), sa.false()),
                    TEXT_TIER_NAME,
                ),
                (_name_typo(w), TEXT_TIER_NAME_TYPO),
                else_=TEXT_TIER_OTHER,
            )
            for w in words
        ),
        sa.sql.literal(0),
    )


def _category_filter(
    query: SaQuery, criterion: Optional[criteria.BaseCriterion], negated: bool
) -> SaQuery:
    assert criterion

    # Step 1. find the id for the category
    q1 = db.session.query(model.TagCategory.tag_category_id).filter(
        model.TagCategory.name == criterion.value
    )

    # Step 2. find the tags with that category
    q2 = db.session.query(model.Tag.tag_id).filter(
        model.Tag.category_id.in_(q1)
    )

    # Step 3. find all items that have at least one of those tags
    q3 = db.session.query(model.ItemTag.item_id).filter(
        model.ItemTag.tag_id.in_(q2)
    )

    # Step 4. profit
    expr = model.Item.item_id.in_(q3)
    if negated:
        expr = ~expr

    return query.filter(expr)


def _color_distance(lab: colors.Lab) -> SaColumn:
    """Squared CIE76 distance between a stored colour and `lab`."""
    return (
        (model.ItemColor.lab_l - lab[0]) * (model.ItemColor.lab_l - lab[0])
        + (model.ItemColor.lab_a - lab[1]) * (model.ItemColor.lab_a - lab[1])
        + (model.ItemColor.lab_b - lab[2]) * (model.ItemColor.lab_b - lab[2])
    )


_COLOR_SHARE_WEIGHT = colors.DEFAULT_TOLERANCE**2


def _color_values(criterion: criteria.BaseCriterion) -> List[str]:
    if isinstance(criterion, criteria.PlainCriterion):
        return [criterion.value]
    if isinstance(criterion, criteria.ArrayCriterion):
        return criterion.values
    raise errors.SearchError(
        "Colour search takes a colour, not a range: color:3b6fe0 or "
        "color:red~30."
    )


def _color_filter(
    query: SaQuery, criterion: Optional[criteria.BaseCriterion], negated: bool
) -> SaQuery:
    """color:3b6fe0[~tolerance]: items with a dominant colour close to it.

    Several colours separated by commas match any of them; several color:
    tokens must all match.
    """
    assert criterion
    conditions = []
    for value in _color_values(criterion):
        lab, tolerance = colors.parse_search_value(value)
        conditions.append(_color_distance(lab) <= tolerance * tolerance)
    subquery = (
        db.session.query(model.ItemColor.item_id)
        .filter(
            sa.or_(
                model.ItemColor.ratio >= colors.MATCH_MIN_RATIO,
                model.ItemColor.primary,
            )
        )
        .filter(sa.or_(*conditions))
    )
    expr = model.Item.item_id.in_(subquery)
    if negated:
        expr = ~expr
    return query.filter(expr)


def _typed_tag_filter(tag_type: str) -> Filter:
    return search_util.create_subquery_filter(
        model.Item.item_id,
        model.ItemTag.item_id,
        model.TagName.name,
        search_util.create_str_filter,
        lambda subquery: subquery.join(model.Tag)
        .join(model.TagName)
        .filter(model.Tag.type == tag_type),
    )


def _typed_tag_count(tag_type: str) -> SaColumn:
    return (
        sa.sql.expression.select(
            sa.sql.expression.func.count(ItemTagAlias.tag_id)
        )
        .select_from(ItemTagAlias)
        .join(TagAlias, TagAlias.tag_id == ItemTagAlias.tag_id)
        .where(ItemTagAlias.item_id == model.Item.item_id)
        .where(TagAlias.type == tag_type)
        .correlate(model.Item)
        .scalar_subquery()
    )


ItemTagAlias = sa.orm.aliased(model.ItemTag)
TagAlias = sa.orm.aliased(model.Tag)

# "artist:name", "series:name" etc. match tags of that type only;
# "artist-count:0" etc. count them
_TYPED_TAG_KEYWORDS = [
    (["artist"], model.Tag.TYPE_ARTIST),
    (["series"], model.Tag.TYPE_SERIES),
    (["character", "char"], model.Tag.TYPE_CHARACTER),
    (["general"], model.Tag.TYPE_GENERAL),
    (["meta"], model.Tag.TYPE_META),
]


def _folder_tree_filter(
    query: SaQuery, criterion: Optional[criteria.BaseCriterion], negated: bool
) -> SaQuery:
    """folder-tree:<id>: items in the folder or any of its subfolders."""
    # unnamed, so several folder-tree tokens (folder-tree:1 -folder-tree:2)
    # don't clash
    tree = model.item.folder_tree_cte(None)
    return search_util.create_subquery_filter(
        model.Item.item_id,
        model.FolderItem.item_id,
        tree.c.root_id,
        search_util.create_num_filter,
        lambda subquery: subquery.join(
            tree, tree.c.folder_id == model.FolderItem.folder_id
        ),
    )(query, criterion, negated)


class ItemSearchConfig(BaseSearchConfig):
    def __init__(self) -> None:
        self.show_trash = False
        self.sort_color = None  # type: Optional[colors.Lab]
        self.sort_text = []  # type: List[str]

    def on_search_query_parsed(self, search_query: SearchQuery) -> SaQuery:
        # items in the Trash only show up with special:trash
        self.show_trash = any(
            token.value == "trash" and not token.negated
            for token in search_query.special_tokens
        )
        # sort:color orders by closeness to the first color: filter
        self.sort_color = None
        for token in search_query.named_tokens:
            if token.name in ("color", "colour") and not token.negated:
                self.sort_color = colors.parse_search_value(
                    _color_values(token.criterion)[0]
                )[0]
                break
        # sort:relevance orders by how well the text: filters match
        self.sort_text = [
            word
            for token in search_query.named_tokens
            if token.name == "text" and not token.negated
            for word in text_words(token.criterion)
        ]
        for token in search_query.sort_tokens:
            if token.name == "relevance" and not self.sort_text:
                raise errors.SearchError(
                    "sort:relevance needs a text: filter to sort by."
                )
            if token.name in ("color", "colour") and self.sort_color is None:
                raise errors.SearchError(
                    "sort:color needs a color: filter to sort by."
                )

    def _hide_trash(self, query: SaQuery) -> SaQuery:
        if self.show_trash:
            return query
        return query.filter(model.Item.trashed_time == None)  # noqa: E711

    def create_around_query(self) -> SaQuery:
        return self._hide_trash(
            db.session.query(model.Item).options(sa.orm.lazyload("*"))
        )

    def create_filter_query(self, disable_eager_loads: bool) -> SaQuery:
        strategy = (
            sa.orm.lazyload if disable_eager_loads else sa.orm.subqueryload
        )
        return self._hide_trash(db.session.query(model.Item)).options(
            sa.orm.lazyload("*"),
            # use config optimized for official client
            # sa.orm.defer(model.Item.score),
            sa.orm.defer(model.Item.note_count),
            sa.orm.defer(model.Item.source_count),
            sa.orm.defer(model.Item.tag_count),
            strategy(model.Item.tags).subqueryload(model.Tag.names),
            strategy(model.Item.colors),
            strategy(model.Item.tags).defer(model.Tag.item_count),
            strategy(model.Item.tags).lazyload(model.Tag.implications),
            strategy(model.Item.tags).lazyload(model.Tag.suggestions),
        )

    def create_count_query(self, _disable_eager_loads: bool) -> SaQuery:
        return self._hide_trash(db.session.query(model.Item))

    def finalize_query(self, query: SaQuery) -> SaQuery:
        return query.order_by(model.Item.item_id.desc())

    @property
    def id_column(self) -> SaColumn:
        return model.Item.item_id

    @property
    def anonymous_filter(self) -> Optional[Filter]:
        return search_util.create_subquery_filter(
            model.Item.item_id,
            model.ItemTag.item_id,
            model.TagName.name,
            search_util.create_str_filter,
            lambda subquery: subquery.join(model.Tag).join(model.TagName),
        )

    @property
    def named_filters(self) -> Dict[str, Filter]:
        return util.unalias_dict(
            [
                (["id"], search_util.create_num_filter(model.Item.item_id)),
                (
                    ["tag"],
                    search_util.create_subquery_filter(
                        model.Item.item_id,
                        model.ItemTag.item_id,
                        model.TagName.name,
                        search_util.create_str_filter,
                        lambda subquery: subquery.join(model.Tag).join(
                            model.TagName
                        ),
                    ),
                ),
                (["uploader", "upload", "submit"], _user_filter),
                (
                    ["source"],
                    search_util.create_subquery_filter(
                        model.Item.item_id,
                        model.ItemSource.item_id,
                        model.ItemSource.text,
                        lambda column: search_util.create_str_filter(
                            column, _source_transformer
                        ),
                    ),
                ),
                (
                    ["site"],
                    search_util.create_subquery_filter(
                        model.Item.item_id,
                        model.ItemSource.item_id,
                        model.ItemSource.site,
                        search_util.create_str_filter,
                    ),
                ),
                (
                    ["source-count"],
                    search_util.create_num_filter(model.Item.source_count),
                ),
                (
                    ["name"],
                    search_util.create_str_filter(
                        sa.func.coalesce(model.Item.name, ""),
                        _name_transformer,
                    ),
                ),
                (
                    ["description", "desc"],
                    search_util.create_str_filter(
                        sa.func.coalesce(model.Item.description, ""),
                        _description_transformer,
                    ),
                ),
                (
                    ["tag-count"],
                    search_util.create_num_filter(model.Item.tag_count),
                ),
                (
                    ["note-count"],
                    search_util.create_num_filter(model.Item.note_count),
                ),
                (
                    ["type"],
                    search_util.create_str_filter(
                        model.Item.type, _type_transformer
                    ),
                ),
                (
                    ["ext", "extension"],
                    search_util.create_str_filter(
                        model.Item.mime_type, _extension_transformer
                    ),
                ),
                (
                    ["content-checksum", "sha1"],
                    search_util.create_str_filter(model.Item.checksum),
                ),
                (
                    ["md5"],
                    search_util.create_str_filter(model.Item.checksum_md5),
                ),
                (
                    ["file-size"],
                    search_util.create_num_filter(model.Item.file_size),
                ),
                (
                    ["image-width", "width"],
                    search_util.create_num_filter(model.Item.canvas_width),
                ),
                (
                    ["image-height", "height"],
                    search_util.create_num_filter(model.Item.canvas_height),
                ),
                (
                    ["image-area", "area"],
                    search_util.create_num_filter(model.Item.canvas_area),
                ),
                (
                    ["image-aspect-ratio", "image-ar", "aspect-ratio", "ar"],
                    search_util.create_num_filter(
                        model.Item.canvas_aspect_ratio,
                        transformer=search_util.float_transformer,
                    ),
                ),
                (
                    ["creation-date", "creation-time", "date", "time"],
                    search_util.create_date_filter(model.Item.creation_time),
                ),
                (
                    [
                        "last-edit-date",
                        "last-edit-time",
                        "edit-date",
                        "edit-time",
                    ],
                    search_util.create_date_filter(model.Item.last_edit_time),
                ),
                (
                    ["folder"],
                    search_util.create_subquery_filter(
                        model.Item.item_id,
                        model.FolderItem.item_id,
                        model.FolderItem.folder_id,
                        search_util.create_num_filter,
                    ),
                ),
                (["folder-tree"], _folder_tree_filter),
                (
                    ["folder-count"],
                    search_util.create_num_filter(model.Item.folder_count),
                ),
                (["note-text"], _note_filter),
                (["text"], _text_filter),
                (["color", "colour"], _color_filter),
                (["category"], _category_filter),
            ]
            + [
                (names, _typed_tag_filter(tag_type))
                for names, tag_type in _TYPED_TAG_KEYWORDS
            ]
            + [
                (
                    [name + "-count" for name in names],
                    search_util.create_num_filter(_typed_tag_count(tag_type)),
                )
                for names, tag_type in _TYPED_TAG_KEYWORDS
            ]
        )

    @property
    def sort_columns(self) -> Dict[str, Tuple[SaColumn, str]]:
        extra_order = []  # type: List[Any]
        sort_color = getattr(self, "sort_color", None)
        if sort_color is not None:
            extra_order = [
                (
                    ["color", "colour"],
                    (
                        sa.sql.expression.select(
                            # closest colour first; among equally close
                            # ones, the one covering more of the image
                            sa.func.min(
                                _color_distance(sort_color)
                                + _COLOR_SHARE_WEIGHT
                                * (
                                    1
                                    - sa.case(
                                        (model.ItemColor.primary, 1.0),
                                        else_=model.ItemColor.ratio,
                                    )
                                )
                            )
                        )
                        .where(model.ItemColor.item_id == model.Item.item_id)
                        .where(
                            sa.or_(
                                model.ItemColor.ratio
                                >= colors.MATCH_MIN_RATIO,
                                model.ItemColor.primary,
                            )
                        )
                        .correlate(model.Item)
                        .scalar_subquery(),
                        self.SORT_ASC,
                    ),
                )
            ]
        sort_text = getattr(self, "sort_text", [])
        if sort_text:
            extra_order.append(
                (["relevance"], (_text_relevance(sort_text), self.SORT_ASC))
            )
        return util.unalias_dict(
            extra_order
            + [
                (
                    ["random"],
                    (sa.sql.expression.func.random(), self.SORT_NONE),
                ),
                (["id"], (model.Item.item_id, self.SORT_DESC)),
                (["name"], (sa.func.lower(model.Item.name), self.SORT_ASC)),
                (
                    ["extension", "ext"],
                    (
                        sa.case(
                            _MIME_TYPE_EXTENSIONS,
                            value=model.Item.mime_type,
                            else_=model.Item.mime_type,
                        ),
                        self.SORT_ASC,
                    ),
                ),
                (["tag-count"], (model.Item.tag_count, self.SORT_DESC)),
                (["note-count"], (model.Item.note_count, self.SORT_DESC)),
                (["file-size"], (model.Item.file_size, self.SORT_DESC)),
                (
                    ["image-width", "width"],
                    (model.Item.canvas_width, self.SORT_DESC),
                ),
                (
                    ["image-height", "height"],
                    (model.Item.canvas_height, self.SORT_DESC),
                ),
                (
                    ["image-area", "area"],
                    (model.Item.canvas_area, self.SORT_DESC),
                ),
                (
                    ["creation-date", "creation-time", "date", "time"],
                    (model.Item.creation_time, self.SORT_DESC),
                ),
                (
                    ["trashed-date", "trashed-time"],
                    (model.Item.trashed_time, self.SORT_DESC),
                ),
                (
                    [
                        "last-edit-date",
                        "last-edit-time",
                        "edit-date",
                        "edit-time",
                    ],
                    (model.Item.last_edit_time, self.SORT_DESC),
                ),
            ]
        )

    @property
    def special_filters(self) -> Dict[str, Filter]:
        return {
            "inbox": self.inbox_filter,
            "unconfirmed": self.unconfirmed_filter,
            "trash": self.trash_filter,
        }

    def trash_filter(
        self,
        query: SaQuery,
        _criterion: Optional[criteria.BaseCriterion],
        negated: bool,
    ) -> SaQuery:
        expr = model.Item.trashed_time != None  # noqa: E711
        if negated:
            expr = ~expr
        return query.filter(expr)

    def unconfirmed_filter(
        self,
        query: SaQuery,
        _criterion: Optional[criteria.BaseCriterion],
        negated: bool,
    ) -> SaQuery:
        """Items with auto tags that still need review."""
        subquery = db.session.query(model.ItemTag.item_id).filter(
            model.ItemTag.confirmed == False  # noqa: E712
        )
        expr = model.Item.item_id.in_(subquery)
        if negated:
            expr = ~expr
        return query.filter(expr)

    def inbox_filter(
        self,
        query: SaQuery,
        _criterion: Optional[criteria.BaseCriterion],
        negated: bool,
    ) -> SaQuery:
        expr = model.Item.inbox == True  # noqa: E712
        if negated:
            expr = ~expr
        return query.filter(expr)
