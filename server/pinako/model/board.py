import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from pinako.model.base import Base


class BoardItem(Base):
    """An item that appears on a board (kept in step with the board's doc)."""

    __tablename__ = "board_item"

    board_id = sa.Column(
        "board_id",
        sa.Integer,
        sa.ForeignKey("board.id", ondelete="CASCADE"),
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


class BoardFolder(Base):
    """A board filed into a (regular) folder. A board can be in many."""

    __tablename__ = "board_folder"

    board_id = sa.Column(
        "board_id",
        sa.Integer,
        sa.ForeignKey("board.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
        index=True,
    )
    folder_id = sa.Column(
        "folder_id",
        sa.Integer,
        sa.ForeignKey("folder.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
        index=True,
    )
    added_time = sa.Column("added_time", sa.DateTime, nullable=False)

    folder = sa.orm.relationship("Folder")


class Board(Base):
    """A free-form canvas of references.

    The canvas itself (elements, background, snapping) lives in doc, as the
    client draws it; the server checks its shape but otherwise stores it.
    """

    __tablename__ = "board"

    board_id = sa.Column("id", sa.Integer, primary_key=True)
    version = sa.Column("version", sa.Integer, default=1, nullable=False)
    name = sa.Column("name", sa.Unicode(128), nullable=False)
    doc = sa.Column("doc", JSONB, nullable=False)
    element_count = sa.Column(
        "element_count", sa.Integer, nullable=False, default=0
    )
    item_count = sa.Column("item_count", sa.Integer, nullable=False, default=0)
    has_preview = sa.Column(
        "has_preview", sa.Boolean, nullable=False, default=False
    )
    creation_time = sa.Column("creation_time", sa.DateTime, nullable=False)
    last_edit_time = sa.Column("last_edit_time", sa.DateTime, nullable=False)

    board_items = sa.orm.relationship(
        "BoardItem",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    board_folders = sa.orm.relationship(
        "BoardFolder",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="BoardFolder.added_time",
        lazy="selectin",
    )

    __mapper_args__ = {
        "version_id_col": version,
        "version_id_generator": False,
    }
