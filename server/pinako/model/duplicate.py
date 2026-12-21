import sqlalchemy as sa

from pinako.model.base import Base


class ItemDuplicateDismissal(Base):
    """A lookalike pair someone marked as "not duplicates".

    The duplicate finder skips it on later scans. The lower item ID is
    always stored first, so each pair has one row.
    """

    __tablename__ = "item_duplicate_dismissal"

    item1_id = sa.Column(
        "item1_id",
        sa.Integer,
        sa.ForeignKey("item.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
        index=True,
    )
    item2_id = sa.Column(
        "item2_id",
        sa.Integer,
        sa.ForeignKey("item.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
        index=True,
    )

    def __init__(self, item1_id: int, item2_id: int) -> None:
        self.item1_id, self.item2_id = sorted((item1_id, item2_id))
