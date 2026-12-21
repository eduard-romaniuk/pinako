import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from pinako.model.base import Base


class PracticePlan(Base):
    """A saved drawing practice plan: named steps of poses and breaks.

    Plans belong to one user and only that user sees them.
    """

    __tablename__ = "practice_plan"

    plan_id = sa.Column("id", sa.Integer, primary_key=True)
    user_id = sa.Column(
        "user_id",
        sa.Integer,
        sa.ForeignKey("user.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    version = sa.Column("version", sa.Integer, default=1, nullable=False)
    name = sa.Column("name", sa.Unicode(128), nullable=False)
    steps = sa.Column("steps", JSONB, nullable=False)
    creation_time = sa.Column("creation_time", sa.DateTime, nullable=False)
    last_edit_time = sa.Column("last_edit_time", sa.DateTime, nullable=False)

    __mapper_args__ = {
        "version_id_col": version,
        "version_id_generator": False,
    }


class PracticeSession(Base):
    """A drawing practice session that was finished or stopped.

    Only sessions with at least one drawn pose are saved. A session belongs to
    one user and only that user sees it. `day` is the calendar day it started
    on in the saving browser's local time (`utc_offset` minutes east of UTC),
    which is the day the history heatmap and streaks count it on.
    """

    __tablename__ = "practice_session"

    session_id = sa.Column("id", sa.Integer, primary_key=True)
    user_id = sa.Column(
        "user_id",
        sa.Integer,
        sa.ForeignKey("user.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    started_at = sa.Column("started_at", sa.DateTime, nullable=False)
    utc_offset = sa.Column("utc_offset", sa.Integer, nullable=False)
    day = sa.Column("day", sa.Date, nullable=False)
    type = sa.Column("type", sa.Unicode(32), nullable=False)
    title = sa.Column("title", sa.Unicode(128), nullable=False)
    settings = sa.Column("settings", JSONB, nullable=False)
    drawn_seconds = sa.Column("drawn_seconds", sa.Integer, nullable=False)
    pose_count = sa.Column("pose_count", sa.Integer, nullable=False)
    # times the image was peeked at while drawing from memory
    peeks = sa.Column("peeks", sa.Integer, nullable=False, default=0)

    poses = sa.orm.relationship(
        "PracticePose",
        order_by="PracticePose.position",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
    drawings = sa.orm.relationship(
        "PracticeDrawing",
        order_by="PracticeDrawing.position, PracticeDrawing.drawing_id",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    __table_args__ = (
        sa.Index("ix_practice_session_user_id_day", "user_id", "day"),
    )


class PracticePose(Base):
    """A pose drawn in a session. The item is kept as null when it is deleted
    later, so the pose still counts in the history."""

    __tablename__ = "practice_pose"

    session_id = sa.Column(
        "session_id",
        sa.Integer,
        sa.ForeignKey("practice_session.id", ondelete="CASCADE"),
        primary_key=True,
        nullable=False,
    )
    position = sa.Column("position", sa.Integer, primary_key=True)
    item_id = sa.Column(
        "item_id",
        sa.Integer,
        sa.ForeignKey("item.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    seconds = sa.Column("seconds", sa.Integer, nullable=False)
    flipped = sa.Column("flipped", sa.Boolean, nullable=False, default=False)

    item = sa.orm.relationship("Item", lazy="joined")


class PracticeDrawing(Base):
    """A photo of what the user drew in a session: for one pose, or a whole
    sketchbook page when `position` is null.

    The files are named with `token`, which changes when the picture does.
    """

    __tablename__ = "practice_drawing"

    drawing_id = sa.Column("id", sa.Integer, primary_key=True)
    session_id = sa.Column(
        "session_id",
        sa.Integer,
        sa.ForeignKey("practice_session.id", ondelete="CASCADE"),
        nullable=False,
    )
    position = sa.Column("position", sa.Integer, nullable=True)
    token = sa.Column("token", sa.Unicode(32), nullable=False)
    width = sa.Column("width", sa.Integer, nullable=False)
    height = sa.Column("height", sa.Integer, nullable=False)
    creation_time = sa.Column("creation_time", sa.DateTime, nullable=False)

    __table_args__ = (sa.UniqueConstraint("session_id", "position"),)
