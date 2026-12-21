import sqlalchemy as sa

from pinako.model.base import Base


class Job(Base):
    """A unit of background work, handled by the worker (Phase 4).

    Jobs live in the database so uploads stay fast and nothing is lost on
    restart. run_after defers a job, e.g. until a rate limit resets.
    """

    __tablename__ = "job"
    __table_args__ = (
        sa.Index("ix_job_queue", "status", "run_after", "priority"),
    )

    KIND_AUTOTAG = "autotag"  # WD tagger
    KIND_SAUCENAO = "saucenao"  # source/artist lookup
    KIND_COLORS = "colors"  # dominant colour extraction
    KIND_IMPORT = "import"  # watched-folder or gallery-dl import
    KIND_THUMBNAIL = "thumbnail"  # rebuild an item's thumbnail
    KIND_DISK_USAGE = "disk_usage"  # count the data folder by area
    KIND_BACKUP = "backup"  # automatic or manual backup

    STATUS_QUEUED = "queued"
    STATUS_RUNNING = "running"
    STATUS_DONE = "done"
    STATUS_FAILED = "failed"
    STATUS_CANCELLED = "cancelled"

    job_id = sa.Column("id", sa.Integer, primary_key=True)
    kind = sa.Column("kind", sa.Unicode(32), nullable=False, index=True)
    status = sa.Column(
        "status", sa.Unicode(16), nullable=False, default=STATUS_QUEUED
    )
    # higher runs first
    priority = sa.Column("priority", sa.Integer, nullable=False, default=0)
    item_id = sa.Column(
        "item_id",
        sa.Integer,
        sa.ForeignKey("item.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    user_id = sa.Column(
        "user_id",
        sa.Integer,
        sa.ForeignKey("user.id", ondelete="SET NULL"),
        nullable=True,
    )
    payload = sa.Column("payload", sa.JSON, nullable=True)
    result = sa.Column("result", sa.JSON, nullable=True)
    error = sa.Column("error", sa.UnicodeText, nullable=True)
    attempts = sa.Column("attempts", sa.Integer, nullable=False, default=0)
    creation_time = sa.Column("creation_time", sa.DateTime, nullable=False)
    run_after = sa.Column("run_after", sa.DateTime, nullable=True)
    start_time = sa.Column("start_time", sa.DateTime, nullable=True)
    finish_time = sa.Column("finish_time", sa.DateTime, nullable=True)

    item = sa.orm.relationship("Item")
    user = sa.orm.relationship("User")
