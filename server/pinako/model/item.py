from typing import Optional

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from pinako.model.base import Base
from pinako.func.sites import site_of, url_key
from pinako.model.folder import FolderItem


class ItemNote(Base):
    __tablename__ = "item_note"

    item_note_id = sa.Column("id", sa.Integer, primary_key=True)
    item_id = sa.Column(
        "item_id",
        sa.Integer,
        sa.ForeignKey("item.id"),
        nullable=False,
        index=True,
    )
    polygon = sa.Column("polygon", sa.PickleType, nullable=False)
    text = sa.Column("text", sa.UnicodeText, nullable=False)

    item = sa.orm.relationship("Item", back_populates="notes")


class ItemSource(Base):
    """Where an item came from: a link, or plain text such as a book."""

    __tablename__ = "item_source"

    item_source_id = sa.Column("id", sa.Integer, primary_key=True)
    item_id = sa.Column(
        "item_id",
        sa.Integer,
        sa.ForeignKey("item.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    # the order they were added in
    position = sa.Column("position", sa.Integer, nullable=False)
    text = sa.Column("text", sa.Unicode(2048), nullable=False)
    # the site it comes from, worked out from the text when the row is added
    site = sa.Column(
        "site",
        sa.Unicode(255),
        nullable=False,
        index=True,
        default=lambda ctx: site_of(ctx.get_current_parameters()["text"]),
    )
    # the address in a comparable form (sites.url_key), to find items saved
    # from a page; empty for text that isn't a link
    match_key = sa.Column(
        "match_key",
        sa.Unicode(2048),
        nullable=True,
        default=lambda ctx: url_key(ctx.get_current_parameters()["text"]),
    )

    item = sa.orm.relationship("Item", back_populates="sources")

    __table_args__ = (
        sa.Index(
            "ix_item_source_match_key", "match_key", postgresql_using="hash"
        ),
    )


class ItemTag(Base):
    """A tag on an item, with where it came from.

    Tags added by hand are "manual" and confirmed. The auto-tagger adds
    low-confidence tags as unconfirmed, for review.
    """

    __tablename__ = "item_tag"

    SOURCE_MANUAL = "manual"
    SOURCE_TAGGER = "tagger"  # WD tagger
    SOURCE_SAUCENAO = "saucenao"
    SOURCE_GALLERY_DL = "gallery-dl"
    SOURCES = (
        SOURCE_MANUAL,
        SOURCE_TAGGER,
        SOURCE_SAUCENAO,
        SOURCE_GALLERY_DL,
    )

    item_id = sa.Column(
        "item_id",
        sa.Integer,
        sa.ForeignKey("item.id"),
        primary_key=True,
        nullable=False,
        index=True,
    )
    tag_id = sa.Column(
        "tag_id",
        sa.Integer,
        sa.ForeignKey("tag.id"),
        primary_key=True,
        nullable=False,
        index=True,
    )
    # server defaults: rows created through Item.tags only set the ids
    source = sa.Column(
        "source",
        sa.Unicode(16),
        nullable=False,
        default=SOURCE_MANUAL,
        server_default=SOURCE_MANUAL,
    )
    confirmed = sa.Column(
        "confirmed",
        sa.Boolean,
        nullable=False,
        default=True,
        server_default=sa.true(),
    )
    # the auto-tagger's or SauceNAO's confidence, 0 to 1; NULL for manual
    confidence = sa.Column("confidence", sa.Float, nullable=True)

    def __init__(self, item_id: int, tag_id: int) -> None:
        self.item_id = item_id
        self.tag_id = tag_id


class ItemSignature(Base):
    __tablename__ = "item_signature"

    item_id = sa.Column(
        "item_id",
        sa.Integer,
        sa.ForeignKey("item.id"),
        primary_key=True,
        nullable=False,
        index=True,
    )
    signature = sa.Column("signature", sa.LargeBinary, nullable=False)
    words = sa.Column(
        "words",
        postgresql.ARRAY(sa.Integer, dimensions=1),
        nullable=False,
        index=True,
    )

    item = sa.orm.relationship("Item", back_populates="signature")


class Item(Base):
    __tablename__ = "item"

    TYPE_IMAGE = "image"
    TYPE_ANIMATION = "animation"

    # basic meta
    item_id = sa.Column("id", sa.Integer, primary_key=True)
    user_id = sa.Column(
        "user_id",
        sa.Integer,
        sa.ForeignKey("user.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    version = sa.Column("version", sa.Integer, default=1, nullable=False)
    creation_time = sa.Column("creation_time", sa.DateTime, nullable=False)
    last_edit_time = sa.Column("last_edit_time", sa.DateTime)
    # the item's name, e.g. its original file name without the extension
    name = sa.Column("name", sa.Unicode(255), nullable=True)
    # free-text notes about the piece; plain text with line breaks
    description = sa.Column("description", sa.UnicodeText, default=None)
    # new items land in the Inbox until they're filed into a folder
    inbox = sa.Column("inbox", sa.Boolean, nullable=False, default=False)
    # set while the item is in the Trash; purged after a grace period
    trashed_time = sa.Column(
        "trashed_time", sa.DateTime, nullable=True, index=True
    )

    # content description
    type = sa.Column("type", sa.Unicode(32), nullable=False)
    checksum = sa.Column("checksum", sa.Unicode(64), nullable=False)
    checksum_md5 = sa.Column("checksum_md5", sa.Unicode(32))
    file_size = sa.Column("file_size", sa.BigInteger)
    canvas_width = sa.Column("image_width", sa.Integer)
    canvas_height = sa.Column("image_height", sa.Integer)
    mime_type = sa.Column("mime-type", sa.Unicode(32), nullable=False)
    # false for a drawing program file with no flattened image inside
    has_preview = sa.Column(
        "has_preview",
        sa.Boolean,
        nullable=False,
        default=True,
        server_default=sa.true(),
    )
    # the square part of the thumbnail that grid tiles show:
    # {"x", "y", "size"}, see func.items.update_item_thumbnail_crop
    thumbnail_crop = sa.Column("thumbnail_crop", sa.JSON, nullable=True)
    # bumped when the custom thumbnail changes, so thumbnail URLs change
    thumbnail_version = sa.Column(
        "thumbnail_version", sa.Integer, nullable=False, default=0
    )

    # foreign tables
    user = sa.orm.relationship("User")
    tags = sa.orm.relationship("Tag", backref="items", secondary="item_tag")
    signature = sa.orm.relationship(
        "ItemSignature",
        uselist=False,
        cascade="all, delete, delete-orphan",
        lazy="joined",
        back_populates="item",
    )
    # in the order they were saved, which the client numbers them by
    notes = sa.orm.relationship(
        "ItemNote",
        cascade="all, delete-orphan",
        lazy="joined",
        order_by="ItemNote.item_note_id",
        back_populates="item",
    )
    sources = sa.orm.relationship(
        "ItemSource",
        back_populates="item",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ItemSource.position",
    )
    folder_items = sa.orm.relationship(
        "FolderItem",
        back_populates="item",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    colors = sa.orm.relationship(
        "ItemColor",
        back_populates="item",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ItemColor.rank",
    )

    # dynamic columns
    tag_count = sa.orm.column_property(
        sa.sql.expression.select(sa.sql.expression.func.count(ItemTag.tag_id))
        .where(ItemTag.item_id == item_id)
        .correlate_except(ItemTag)
        .scalar_subquery()
    )

    canvas_area = sa.orm.column_property(canvas_width * canvas_height)
    canvas_aspect_ratio = sa.orm.column_property(
        sa.sql.expression.func.cast(canvas_width, sa.Float)
        / sa.sql.expression.func.cast(canvas_height, sa.Float)
    )

    note_count = sa.orm.column_property(
        sa.sql.expression.select(
            sa.sql.expression.func.count(ItemNote.item_id)
        )
        .where(ItemNote.item_id == item_id)
        .correlate_except(ItemNote)
        .scalar_subquery()
    )

    source_count = sa.orm.column_property(
        sa.sql.expression.select(
            sa.sql.expression.func.count(ItemSource.item_source_id)
        )
        .where(ItemSource.item_id == item_id)
        .correlate_except(ItemSource)
        .scalar_subquery()
    )

    folder_count = sa.orm.column_property(
        sa.sql.expression.select(
            sa.sql.expression.func.count(FolderItem.folder_id)
        )
        .where(FolderItem.item_id == item_id)
        .correlate_except(FolderItem)
        .scalar_subquery()
    )

    __mapper_args__ = {
        "version_id_col": version,
        "version_id_generator": False,
    }


# defined here because it needs both tables: a folder's item count leaves
# out items in the Trash
from pinako.model.folder import Folder  # noqa: E402

Folder.item_count = sa.orm.column_property(
    sa.sql.expression.select(sa.sql.expression.func.count(FolderItem.item_id))
    .select_from(FolderItem)
    .join(Item, Item.item_id == FolderItem.item_id)
    .where(FolderItem.folder_id == Folder.folder_id)
    .where(Item.trashed_time == None)  # noqa: E711
    .correlate(Folder)
    .scalar_subquery()
)


def folder_tree_cte(
    name: Optional[str] = "folder_tree",
) -> sa.sql.expression.CTE:
    """Every (folder, folder or one of its subfolders) pair, at any depth.

    With no name SQLAlchemy picks a unique one, so one query can use the
    tree more than once.
    """
    # plain tables: aliasing the mapped class here would configure the
    # mappers before every model is imported
    folder = Folder.__table__
    child = folder.alias("child_folder")
    base = sa.sql.expression.select(
        folder.c.id.label("root_id"), folder.c.id.label("folder_id")
    ).cte(name, recursive=True)
    return base.union_all(
        sa.sql.expression.select(base.c.root_id, child.c.id).join(
            child, child.c.parent_id == base.c.folder_id
        )
    )


# the same count over the folder and all its subfolders; an item filed in
# more than one of them counts once
_tree = folder_tree_cte()
Folder.tree_item_count = sa.orm.column_property(
    sa.sql.expression.select(
        sa.sql.expression.func.count(sa.distinct(FolderItem.item_id))
    )
    .select_from(FolderItem)
    .join(_tree, _tree.c.folder_id == FolderItem.folder_id)
    .join(Item, Item.item_id == FolderItem.item_id)
    .where(_tree.c.root_id == Folder.folder_id)
    .where(Item.trashed_time == None)  # noqa: E711
    .correlate(Folder)
    .scalar_subquery()
)
