import sqlalchemy as sa

from pinako.model.base import Base


class ItemColor(Base):
    """One of the dominant colours of an item's image.

    Filled by colour extraction (Phase 4). Colours are stored as hex for
    display and as CIELAB for "similar colour" searches with a tolerance.
    """

    __tablename__ = "item_color"

    item_id = sa.Column(
        "item_id",
        sa.Integer,
        sa.ForeignKey("item.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
        index=True,
    )
    # 0 is the most dominant colour
    rank = sa.Column("rank", sa.SmallInteger, primary_key=True, nullable=False)
    color = sa.Column("color", sa.Unicode(7), nullable=False)  # "#rrggbb"
    lab_l = sa.Column("lab_l", sa.Float, nullable=False)
    lab_a = sa.Column("lab_a", sa.Float, nullable=False)
    lab_b = sa.Column("lab_b", sa.Float, nullable=False)
    # share of the image covered by this colour, 0 to 1
    ratio = sa.Column("ratio", sa.Float, nullable=False)

    # marked by a user as a main colour of the item: matches colour search
    # whatever share of the image it covers
    primary = sa.Column(
        "primary",
        sa.Boolean,
        nullable=False,
        default=False,
        server_default=sa.false(),
    )

    item = sa.orm.relationship("Item", back_populates="colors")
