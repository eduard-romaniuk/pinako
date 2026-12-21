import sqlalchemy as sa

from pinako.model.base import Base


class FolderItem(Base):
    """An item filed into a folder."""

    __tablename__ = "folder_item"

    folder_id = sa.Column(
        "folder_id",
        sa.Integer,
        sa.ForeignKey("folder.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
        index=True,
    )
    item_id = sa.Column(
        "item_id",
        sa.Integer,
        sa.ForeignKey("item.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
        index=True,
    )
    added_time = sa.Column("added_time", sa.DateTime, nullable=False)

    folder = sa.orm.relationship("Folder", back_populates="folder_items")
    item = sa.orm.relationship("Item", back_populates="folder_items")


class FolderAutoTag(Base):
    """A tag that items filed into the folder (or its subfolders) get."""

    __tablename__ = "folder_auto_tag"

    folder_id = sa.Column(
        "folder_id",
        sa.Integer,
        sa.ForeignKey("folder.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
        index=True,
    )
    tag_id = sa.Column(
        "tag_id",
        sa.Integer,
        sa.ForeignKey("tag.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
        index=True,
    )


class Folder(Base):
    """A folder of items, or a smart folder (a saved search).

    Folders nest through parent_id. An item can be in many folders.
    """

    __tablename__ = "folder"

    KIND_FOLDER = "folder"
    KIND_SMART = "smart"
    KINDS = (KIND_FOLDER, KIND_SMART)

    folder_id = sa.Column("id", sa.Integer, primary_key=True)
    parent_id = sa.Column(
        "parent_id",
        sa.Integer,
        sa.ForeignKey("folder.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    version = sa.Column("version", sa.Integer, default=1, nullable=False)
    kind = sa.Column(
        "kind", sa.Unicode(16), nullable=False, default=KIND_FOLDER
    )
    name = sa.Column("name", sa.Unicode(128), nullable=False)
    description = sa.Column("description", sa.UnicodeText, default=None)
    # position among its siblings in the folder tree
    position = sa.Column("position", sa.Integer, nullable=False, default=0)
    # search query of a smart folder
    query = sa.Column("query", sa.UnicodeText, default=None)
    # default sort token for the folder's items, e.g. "file-size" or "date,asc"
    sort = sa.Column("sort", sa.Unicode(64), default=None)
    # look in the folder tree: an icon name such as "star" and a "#rrggbb"
    # colour; null means the default
    icon = sa.Column("icon", sa.Unicode(32), default=None)
    color = sa.Column("color", sa.Unicode(7), default=None)
    cover_item_id = sa.Column(
        "cover_item_id",
        sa.Integer,
        sa.ForeignKey("item.id", ondelete="SET NULL"),
        nullable=True,
    )
    creation_time = sa.Column("creation_time", sa.DateTime, nullable=False)
    last_edit_time = sa.Column("last_edit_time", sa.DateTime)

    parent = sa.orm.relationship(
        "Folder", remote_side=[folder_id], back_populates="children"
    )
    children = sa.orm.relationship(
        "Folder",
        back_populates="parent",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="Folder.position",
    )
    folder_items = sa.orm.relationship(
        "FolderItem",
        back_populates="folder",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="FolderItem.added_time",
    )
    cover_item = sa.orm.relationship("Item", foreign_keys=[cover_item_id])
    auto_tags = sa.orm.relationship(
        "Tag",
        secondary="folder_auto_tag",
        passive_deletes=True,
        lazy="selectin",
    )

    # item_count is defined in model/item.py (it needs the item table)

    __mapper_args__ = {
        "version_id_col": version,
        "version_id_generator": False,
    }
