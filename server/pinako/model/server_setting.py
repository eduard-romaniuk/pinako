import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from pinako.model.base import Base


class ServerSetting(Base):
    """A server setting an admin changed in Settings.

    It wins over the config file's value at the same key path (e.g.
    "autotag.thresholds"). Removing the row brings the file's value back.
    """

    __tablename__ = "server_setting"

    key = sa.Column("key", sa.Unicode(128), primary_key=True)
    value = sa.Column("value", JSONB, nullable=False)
    user_id = sa.Column(
        "user_id",
        sa.Integer,
        sa.ForeignKey("user.id", ondelete="SET NULL"),
        nullable=True,
    )
    update_time = sa.Column("update_time", sa.DateTime, nullable=False)

    user = sa.orm.relationship("User")
