import sqlalchemy as sa

from pinako.model.base import Base
from pinako.model.item import ItemTag


class _TagRelation:
    """Two tags, one pointing at the other."""

    parent_id = sa.Column(
        "parent_id",
        sa.Integer,
        sa.ForeignKey("tag.id"),
        nullable=False,
        primary_key=True,
        index=True,
    )
    child_id = sa.Column(
        "child_id",
        sa.Integer,
        sa.ForeignKey("tag.id"),
        nullable=False,
        primary_key=True,
        index=True,
    )

    def __init__(self, parent_id: int, child_id: int) -> None:
        self.parent_id = parent_id
        self.child_id = child_id


class TagSuggestion(_TagRelation, Base):
    __tablename__ = "tag_suggestion"


class TagImplication(_TagRelation, Base):
    __tablename__ = "tag_implication"


class TagName(Base):
    __tablename__ = "tag_name"

    tag_name_id = sa.Column("tag_name_id", sa.Integer, primary_key=True)
    tag_id = sa.Column(
        "tag_id",
        sa.Integer,
        sa.ForeignKey("tag.id"),
        nullable=False,
        index=True,
    )
    name = sa.Column("name", sa.Unicode(128), nullable=False, unique=True)
    order = sa.Column("ord", sa.Integer, nullable=False, index=True)

    def __init__(self, name: str, order: int) -> None:
        self.name = name
        self.order = order


class TagLink(Base):
    """An external link of a tag, e.g. an artist's Pixiv or X profile."""

    __tablename__ = "tag_link"

    tag_link_id = sa.Column("tag_link_id", sa.Integer, primary_key=True)
    tag_id = sa.Column(
        "tag_id",
        sa.Integer,
        sa.ForeignKey("tag.id"),
        nullable=False,
        index=True,
    )
    url = sa.Column("url", sa.Unicode(2048), nullable=False)
    order = sa.Column("ord", sa.Integer, nullable=False)

    def __init__(self, url: str, order: int) -> None:
        self.url = url
        self.order = order


class Tag(Base):
    __tablename__ = "tag"

    TYPE_ARTIST = "artist"
    TYPE_SERIES = "series"
    TYPE_CHARACTER = "character"
    TYPE_GENERAL = "general"
    TYPE_META = "meta"
    # display order on the item page
    TYPES = (
        TYPE_ARTIST,
        TYPE_SERIES,
        TYPE_CHARACTER,
        TYPE_GENERAL,
        TYPE_META,
    )

    tag_id = sa.Column("id", sa.Integer, primary_key=True)
    type = sa.Column(
        "type",
        sa.Unicode(32),
        nullable=False,
        default=TYPE_GENERAL,
        index=True,
    )
    # custom categories only apply to general tags; NULL for other types
    category_id = sa.Column(
        "category_id",
        sa.Integer,
        sa.ForeignKey("tag_category.id"),
        nullable=True,
        index=True,
    )
    version = sa.Column("version", sa.Integer, default=1, nullable=False)
    creation_time = sa.Column("creation_time", sa.DateTime, nullable=False)
    last_edit_time = sa.Column("last_edit_time", sa.DateTime)
    description = sa.Column("description", sa.UnicodeText, default=None)

    category = sa.orm.relationship("TagCategory", lazy="joined")
    names = sa.orm.relationship(
        "TagName",
        cascade="all,delete-orphan",
        lazy="joined",
        order_by="TagName.order",
    )
    links = sa.orm.relationship(
        "TagLink",
        cascade="all,delete-orphan",
        lazy="selectin",
        order_by="TagLink.order",
    )
    suggestions = sa.orm.relationship(
        "Tag",
        secondary="tag_suggestion",
        primaryjoin=tag_id == TagSuggestion.parent_id,
        secondaryjoin=tag_id == TagSuggestion.child_id,
        lazy="joined",
    )
    implications = sa.orm.relationship(
        "Tag",
        secondary="tag_implication",
        primaryjoin=tag_id == TagImplication.parent_id,
        secondaryjoin=tag_id == TagImplication.child_id,
        lazy="joined",
    )

    item_count = sa.orm.column_property(
        sa.sql.expression.select(sa.sql.expression.func.count(ItemTag.item_id))
        .where(ItemTag.tag_id == tag_id)
        .correlate_except(ItemTag)
        .scalar_subquery()
    )

    first_name = sa.orm.column_property(
        (
            sa.sql.expression.select(TagName.name)
            .where(TagName.tag_id == tag_id)
            .order_by(TagName.order)
            .limit(1)
            .scalar_subquery()
        ),
        deferred=True,
    )

    suggestion_count = sa.orm.column_property(
        (
            sa.sql.expression.select(
                sa.sql.expression.func.count(TagSuggestion.child_id)
            )
            .where(TagSuggestion.parent_id == tag_id)
            .scalar_subquery()
        ),
        deferred=True,
    )

    implication_count = sa.orm.column_property(
        (
            sa.sql.expression.select(
                sa.sql.expression.func.count(TagImplication.child_id)
            )
            .where(TagImplication.parent_id == tag_id)
            .scalar_subquery()
        ),
        deferred=True,
    )

    __mapper_args__ = {
        "version_id_col": version,
        "version_id_generator": False,
    }
