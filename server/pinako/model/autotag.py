import sqlalchemy as sa

from pinako.model.base import Base


class ItemTagRejection(Base):
    """An auto tag someone removed from an item.

    Running auto-tagging on the item again doesn't add it back. Names are
    stored lower case, as the tagger outputs them (before aliases).
    """

    __tablename__ = "item_tag_rejection"

    item_id = sa.Column(
        "item_id",
        sa.Integer,
        sa.ForeignKey("item.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
        index=True,
    )
    name = sa.Column("name", sa.Unicode(128), primary_key=True, nullable=False)

    def __init__(self, item_id: int, name: str) -> None:
        self.item_id = item_id
        self.name = name


class WorkerState(Base):
    """Small key/value store the worker shares with the API.

    Keys: "worker" (heartbeat and tagger status), "saucenao" (request
    times and the limits SauceNAO last reported), "updates" (the releases
    GitHub last listed).
    """

    __tablename__ = "worker_state"

    key = sa.Column("key", sa.Unicode(32), primary_key=True)
    value = sa.Column("value", sa.JSON, nullable=False)
    update_time = sa.Column("update_time", sa.DateTime, nullable=False)

    def __init__(self, key: str) -> None:
        self.key = key
