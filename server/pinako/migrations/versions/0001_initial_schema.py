"""
Initial schema

Creates the whole schema of Pinako 1.0 on an empty database. Later schema
changes stack on top as 0002, 0003 and so on.

Revision ID: 0001
Created at: 2026-12-21
"""

import sqlalchemy as sa
from alembic import op

from sqlalchemy.dialects import postgresql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    # typo-tolerant search of tags, folders and item text
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.execute("CREATE EXTENSION IF NOT EXISTS fuzzystrmatch")

    op.create_table(
        "board",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("name", sa.Unicode(length=128), nullable=False),
        sa.Column(
            "doc", postgresql.JSONB(astext_type=sa.Text()), nullable=False
        ),
        sa.Column("element_count", sa.Integer(), nullable=False),
        sa.Column("item_count", sa.Integer(), nullable=False),
        sa.Column(
            "has_preview",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.Column("creation_time", sa.DateTime(), nullable=False),
        sa.Column("last_edit_time", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "tag_category",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("name", sa.Unicode(length=32), nullable=False),
        sa.Column("color", sa.Unicode(length=32), nullable=False),
        sa.Column("default", sa.Boolean(), nullable=False),
        sa.Column("order", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_table(
        "user",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("creation_time", sa.DateTime(), nullable=False),
        sa.Column("last_login_time", sa.DateTime(), nullable=True),
        sa.Column("last_reset_mail_time", sa.DateTime(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("name", sa.Unicode(length=50), nullable=False),
        sa.Column("password_hash", sa.Unicode(length=128), nullable=False),
        sa.Column("password_salt", sa.Unicode(length=32), nullable=True),
        sa.Column("email", sa.Unicode(length=64), nullable=True),
        sa.Column("rank", sa.Unicode(length=32), nullable=False),
        sa.Column("avatar_style", sa.Unicode(length=32), nullable=False),
        sa.Column(
            "preferences",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name"),
    )
    op.create_table(
        "worker_state",
        sa.Column("key", sa.Unicode(length=32), nullable=False),
        sa.Column("value", sa.JSON(), nullable=False),
        sa.Column("update_time", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("key"),
    )
    op.create_table(
        "item",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("creation_time", sa.DateTime(), nullable=False),
        sa.Column("last_edit_time", sa.DateTime(), nullable=True),
        sa.Column("name", sa.Unicode(length=255), nullable=True),
        sa.Column("description", sa.UnicodeText(), nullable=True),
        sa.Column("inbox", sa.Boolean(), nullable=False),
        sa.Column("trashed_time", sa.DateTime(), nullable=True),
        sa.Column("type", sa.Unicode(length=32), nullable=False),
        sa.Column("checksum", sa.Unicode(length=64), nullable=False),
        sa.Column("checksum_md5", sa.Unicode(length=32), nullable=True),
        sa.Column("file_size", sa.BigInteger(), nullable=True),
        sa.Column("image_width", sa.Integer(), nullable=True),
        sa.Column("image_height", sa.Integer(), nullable=True),
        sa.Column("mime-type", sa.Unicode(length=32), nullable=False),
        sa.Column(
            "has_preview",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column("thumbnail_crop", sa.JSON(), nullable=True),
        sa.Column(
            "thumbnail_version",
            sa.Integer(),
            server_default="0",
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["user.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_item_trashed_time"), "item", ["trashed_time"], unique=False
    )
    op.create_index(op.f("ix_item_user_id"), "item", ["user_id"], unique=False)
    op.create_table(
        "practice_plan",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("name", sa.Unicode(length=128), nullable=False),
        sa.Column(
            "steps", postgresql.JSONB(astext_type=sa.Text()), nullable=False
        ),
        sa.Column("creation_time", sa.DateTime(), nullable=False),
        sa.Column("last_edit_time", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_practice_plan_user_id"),
        "practice_plan",
        ["user_id"],
        unique=False,
    )
    op.create_table(
        "practice_session",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("started_at", sa.DateTime(), nullable=False),
        sa.Column("utc_offset", sa.Integer(), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("type", sa.Unicode(length=32), nullable=False),
        sa.Column("title", sa.Unicode(length=128), nullable=False),
        sa.Column(
            "settings", postgresql.JSONB(astext_type=sa.Text()), nullable=False
        ),
        sa.Column("drawn_seconds", sa.Integer(), nullable=False),
        sa.Column("pose_count", sa.Integer(), nullable=False),
        sa.Column("peeks", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_practice_session_user_id"),
        "practice_session",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        "ix_practice_session_user_id_day",
        "practice_session",
        ["user_id", "day"],
        unique=False,
    )
    op.create_table(
        "server_setting",
        sa.Column("key", sa.Unicode(length=128), nullable=False),
        sa.Column(
            "value", postgresql.JSONB(astext_type=sa.Text()), nullable=False
        ),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("update_time", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["user.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("key"),
    )
    op.create_table(
        "snapshot",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("creation_time", sa.DateTime(), nullable=False),
        sa.Column("operation", sa.Unicode(length=16), nullable=False),
        sa.Column("resource_type", sa.Unicode(length=32), nullable=False),
        sa.Column("resource_pkey", sa.Integer(), nullable=False),
        sa.Column("resource_name", sa.Unicode(length=128), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("data", sa.PickleType(), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["user.id"], ondelete="set null"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_snapshot_resource_pkey"),
        "snapshot",
        ["resource_pkey"],
        unique=False,
    )
    op.create_index(
        op.f("ix_snapshot_resource_type"),
        "snapshot",
        ["resource_type"],
        unique=False,
    )
    op.create_table(
        "tag",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("type", sa.Unicode(length=32), nullable=False),
        sa.Column("category_id", sa.Integer(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("creation_time", sa.DateTime(), nullable=False),
        sa.Column("last_edit_time", sa.DateTime(), nullable=True),
        sa.Column("description", sa.UnicodeText(), nullable=True),
        sa.ForeignKeyConstraint(
            ["category_id"],
            ["tag_category.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_tag_category_id"), "tag", ["category_id"], unique=False
    )
    op.create_index(op.f("ix_tag_type"), "tag", ["type"], unique=False)
    op.create_table(
        "user_token",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("token", sa.Unicode(length=36), nullable=False),
        sa.Column("note", sa.Unicode(length=128), nullable=True),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("expiration_time", sa.DateTime(), nullable=True),
        sa.Column("creation_time", sa.DateTime(), nullable=False),
        sa.Column("last_edit_time", sa.DateTime(), nullable=True),
        sa.Column("last_usage_time", sa.DateTime(), nullable=True),
        sa.Column("user_agent", sa.Unicode(length=512), nullable=True),
        sa.Column("last_ip", sa.Unicode(length=45), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["user.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_user_token_user_id"), "user_token", ["user_id"], unique=False
    )
    op.create_table(
        "board_item",
        sa.Column("board_id", sa.Integer(), nullable=False),
        sa.Column("item_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["board_id"], ["board.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["item_id"], ["item.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("board_id", "item_id"),
    )
    op.create_index(
        op.f("ix_board_item_board_id"),
        "board_item",
        ["board_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_board_item_item_id"), "board_item", ["item_id"], unique=False
    )
    op.create_table(
        "folder",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("parent_id", sa.Integer(), nullable=True),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("kind", sa.Unicode(length=16), nullable=False),
        sa.Column("name", sa.Unicode(length=128), nullable=False),
        sa.Column("description", sa.UnicodeText(), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("query", sa.UnicodeText(), nullable=True),
        sa.Column("sort", sa.Unicode(length=64), nullable=True),
        sa.Column("icon", sa.Unicode(length=32), nullable=True),
        sa.Column("color", sa.Unicode(length=7), nullable=True),
        sa.Column("cover_item_id", sa.Integer(), nullable=True),
        sa.Column("creation_time", sa.DateTime(), nullable=False),
        sa.Column("last_edit_time", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(
            ["cover_item_id"], ["item.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["parent_id"], ["folder.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_folder_parent_id"), "folder", ["parent_id"], unique=False
    )
    op.create_table(
        "item_color",
        sa.Column("item_id", sa.Integer(), nullable=False),
        sa.Column("rank", sa.SmallInteger(), nullable=False),
        sa.Column("color", sa.Unicode(length=7), nullable=False),
        sa.Column("lab_l", sa.Float(), nullable=False),
        sa.Column("lab_a", sa.Float(), nullable=False),
        sa.Column("lab_b", sa.Float(), nullable=False),
        sa.Column("ratio", sa.Float(), nullable=False),
        sa.Column(
            "primary",
            sa.Boolean(),
            server_default=sa.text("false"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["item_id"], ["item.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("item_id", "rank"),
    )
    op.create_index(
        op.f("ix_item_color_item_id"), "item_color", ["item_id"], unique=False
    )
    op.create_table(
        "item_duplicate_dismissal",
        sa.Column("item1_id", sa.Integer(), nullable=False),
        sa.Column("item2_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["item1_id"], ["item.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["item2_id"], ["item.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("item1_id", "item2_id"),
    )
    op.create_index(
        op.f("ix_item_duplicate_dismissal_item1_id"),
        "item_duplicate_dismissal",
        ["item1_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_item_duplicate_dismissal_item2_id"),
        "item_duplicate_dismissal",
        ["item2_id"],
        unique=False,
    )
    op.create_table(
        "item_note",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("item_id", sa.Integer(), nullable=False),
        sa.Column("polygon", sa.PickleType(), nullable=False),
        sa.Column("text", sa.UnicodeText(), nullable=False),
        sa.ForeignKeyConstraint(
            ["item_id"],
            ["item.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_item_note_item_id"), "item_note", ["item_id"], unique=False
    )
    op.create_table(
        "item_signature",
        sa.Column("item_id", sa.Integer(), nullable=False),
        sa.Column("signature", sa.LargeBinary(), nullable=False),
        sa.Column(
            "words",
            postgresql.ARRAY(sa.Integer(), dimensions=1),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["item_id"],
            ["item.id"],
        ),
        sa.PrimaryKeyConstraint("item_id"),
    )
    op.create_index(
        op.f("ix_item_signature_item_id"),
        "item_signature",
        ["item_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_item_signature_words"),
        "item_signature",
        ["words"],
        unique=False,
    )
    op.create_table(
        "item_source",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("item_id", sa.Integer(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("text", sa.Unicode(length=2048), nullable=False),
        sa.Column("site", sa.Unicode(length=255), nullable=False),
        sa.Column("match_key", sa.Unicode(length=2048), nullable=True),
        sa.ForeignKeyConstraint(["item_id"], ["item.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_item_source_item_id"),
        "item_source",
        ["item_id"],
        unique=False,
    )
    op.create_index(
        "ix_item_source_match_key",
        "item_source",
        ["match_key"],
        unique=False,
        postgresql_using="hash",
    )
    op.create_index(
        op.f("ix_item_source_site"), "item_source", ["site"], unique=False
    )
    op.create_table(
        "item_tag",
        sa.Column("item_id", sa.Integer(), nullable=False),
        sa.Column("tag_id", sa.Integer(), nullable=False),
        sa.Column(
            "source",
            sa.Unicode(length=16),
            server_default="manual",
            nullable=False,
        ),
        sa.Column(
            "confirmed",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
        sa.Column("confidence", sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(
            ["item_id"],
            ["item.id"],
        ),
        sa.ForeignKeyConstraint(
            ["tag_id"],
            ["tag.id"],
        ),
        sa.PrimaryKeyConstraint("item_id", "tag_id"),
    )
    op.create_index(
        op.f("ix_item_tag_item_id"), "item_tag", ["item_id"], unique=False
    )
    op.create_index(
        op.f("ix_item_tag_tag_id"), "item_tag", ["tag_id"], unique=False
    )
    op.create_table(
        "item_tag_rejection",
        sa.Column("item_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Unicode(length=128), nullable=False),
        sa.ForeignKeyConstraint(["item_id"], ["item.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("item_id", "name"),
    )
    op.create_index(
        op.f("ix_item_tag_rejection_item_id"),
        "item_tag_rejection",
        ["item_id"],
        unique=False,
    )
    op.create_table(
        "job",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.Unicode(length=32), nullable=False),
        sa.Column("status", sa.Unicode(length=16), nullable=False),
        sa.Column("priority", sa.Integer(), nullable=False),
        sa.Column("item_id", sa.Integer(), nullable=True),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("payload", sa.JSON(), nullable=True),
        sa.Column("result", sa.JSON(), nullable=True),
        sa.Column("error", sa.UnicodeText(), nullable=True),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("creation_time", sa.DateTime(), nullable=False),
        sa.Column("run_after", sa.DateTime(), nullable=True),
        sa.Column("start_time", sa.DateTime(), nullable=True),
        sa.Column("finish_time", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["item_id"], ["item.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["user.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_job_item_id"), "job", ["item_id"], unique=False)
    op.create_index(op.f("ix_job_kind"), "job", ["kind"], unique=False)
    op.create_index(
        "ix_job_queue",
        "job",
        ["status", "run_after", "priority"],
        unique=False,
    )
    op.create_table(
        "practice_drawing",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("session_id", sa.Integer(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=True),
        sa.Column("token", sa.Unicode(length=32), nullable=False),
        sa.Column("width", sa.Integer(), nullable=False),
        sa.Column("height", sa.Integer(), nullable=False),
        sa.Column("creation_time", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["session_id"], ["practice_session.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("session_id", "position"),
    )
    op.create_table(
        "practice_pose",
        sa.Column("session_id", sa.Integer(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("item_id", sa.Integer(), nullable=True),
        sa.Column("seconds", sa.Integer(), nullable=False),
        sa.Column("flipped", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(["item_id"], ["item.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(
            ["session_id"], ["practice_session.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("session_id", "position"),
    )
    op.create_index(
        op.f("ix_practice_pose_item_id"),
        "practice_pose",
        ["item_id"],
        unique=False,
    )
    op.create_table(
        "tag_implication",
        sa.Column("parent_id", sa.Integer(), nullable=False),
        sa.Column("child_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["child_id"],
            ["tag.id"],
        ),
        sa.ForeignKeyConstraint(
            ["parent_id"],
            ["tag.id"],
        ),
        sa.PrimaryKeyConstraint("parent_id", "child_id"),
    )
    op.create_index(
        op.f("ix_tag_implication_child_id"),
        "tag_implication",
        ["child_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_tag_implication_parent_id"),
        "tag_implication",
        ["parent_id"],
        unique=False,
    )
    op.create_table(
        "tag_link",
        sa.Column("tag_link_id", sa.Integer(), nullable=False),
        sa.Column("tag_id", sa.Integer(), nullable=False),
        sa.Column("url", sa.Unicode(length=2048), nullable=False),
        sa.Column("ord", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["tag_id"],
            ["tag.id"],
        ),
        sa.PrimaryKeyConstraint("tag_link_id"),
    )
    op.create_index(
        op.f("ix_tag_link_tag_id"), "tag_link", ["tag_id"], unique=False
    )
    op.create_table(
        "tag_name",
        sa.Column("tag_name_id", sa.Integer(), nullable=False),
        sa.Column("tag_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.Unicode(length=128), nullable=False),
        sa.Column("ord", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["tag_id"],
            ["tag.id"],
        ),
        sa.PrimaryKeyConstraint("tag_name_id"),
        sa.UniqueConstraint("name"),
    )
    op.create_index(op.f("ix_tag_name_ord"), "tag_name", ["ord"], unique=False)
    op.create_index(
        op.f("ix_tag_name_tag_id"), "tag_name", ["tag_id"], unique=False
    )
    op.create_table(
        "tag_suggestion",
        sa.Column("parent_id", sa.Integer(), nullable=False),
        sa.Column("child_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["child_id"],
            ["tag.id"],
        ),
        sa.ForeignKeyConstraint(
            ["parent_id"],
            ["tag.id"],
        ),
        sa.PrimaryKeyConstraint("parent_id", "child_id"),
    )
    op.create_index(
        op.f("ix_tag_suggestion_child_id"),
        "tag_suggestion",
        ["child_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_tag_suggestion_parent_id"),
        "tag_suggestion",
        ["parent_id"],
        unique=False,
    )
    op.create_table(
        "board_folder",
        sa.Column("board_id", sa.Integer(), nullable=False),
        sa.Column("folder_id", sa.Integer(), nullable=False),
        sa.Column("added_time", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["board_id"], ["board.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["folder_id"], ["folder.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("board_id", "folder_id"),
    )
    op.create_index(
        op.f("ix_board_folder_board_id"),
        "board_folder",
        ["board_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_board_folder_folder_id"),
        "board_folder",
        ["folder_id"],
        unique=False,
    )
    op.create_table(
        "folder_auto_tag",
        sa.Column("folder_id", sa.Integer(), nullable=False),
        sa.Column("tag_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["folder_id"], ["folder.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["tag_id"], ["tag.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("folder_id", "tag_id"),
    )
    op.create_index(
        op.f("ix_folder_auto_tag_folder_id"),
        "folder_auto_tag",
        ["folder_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_folder_auto_tag_tag_id"),
        "folder_auto_tag",
        ["tag_id"],
        unique=False,
    )
    op.create_table(
        "folder_item",
        sa.Column("folder_id", sa.Integer(), nullable=False),
        sa.Column("item_id", sa.Integer(), nullable=False),
        sa.Column("added_time", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["folder_id"], ["folder.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["item_id"], ["item.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("folder_id", "item_id"),
    )
    op.create_index(
        op.f("ix_folder_item_folder_id"),
        "folder_item",
        ["folder_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_folder_item_item_id"),
        "folder_item",
        ["item_id"],
        unique=False,
    )

    # plain text search of names, descriptions and notes
    op.create_index(
        "ix_item_name_trgm",
        "item",
        ["name"],
        postgresql_using="gin",
        postgresql_ops={"name": "gin_trgm_ops"},
    )
    op.create_index(
        "ix_item_description_trgm",
        "item",
        ["description"],
        postgresql_using="gin",
        postgresql_ops={"description": "gin_trgm_ops"},
    )
    op.create_index(
        "ix_item_note_text_trgm",
        "item_note",
        ["text"],
        postgresql_using="gin",
        postgresql_ops={"text": "gin_trgm_ops"},
    )

    # General tags need a category to start with
    op.bulk_insert(
        sa.table(
            "tag_category",
            sa.column("version", sa.Integer),
            sa.column("name", sa.Unicode),
            sa.column("color", sa.Unicode),
            sa.column("default", sa.Boolean),
            sa.column("order", sa.Integer),
        ),
        [
            {
                "version": 1,
                "name": "default",
                "color": "default",
                "default": True,
                "order": 1,
            }
        ],
    )


def downgrade():
    op.drop_index("ix_item_note_text_trgm", table_name="item_note")
    op.drop_index("ix_item_description_trgm", table_name="item")
    op.drop_index("ix_item_name_trgm", table_name="item")
    op.drop_index(op.f("ix_folder_item_item_id"), table_name="folder_item")
    op.drop_index(op.f("ix_folder_item_folder_id"), table_name="folder_item")
    op.drop_table("folder_item")
    op.drop_index(
        op.f("ix_folder_auto_tag_tag_id"), table_name="folder_auto_tag"
    )
    op.drop_index(
        op.f("ix_folder_auto_tag_folder_id"), table_name="folder_auto_tag"
    )
    op.drop_table("folder_auto_tag")
    op.drop_index(op.f("ix_board_folder_folder_id"), table_name="board_folder")
    op.drop_index(op.f("ix_board_folder_board_id"), table_name="board_folder")
    op.drop_table("board_folder")
    op.drop_index(
        op.f("ix_tag_suggestion_parent_id"), table_name="tag_suggestion"
    )
    op.drop_index(
        op.f("ix_tag_suggestion_child_id"), table_name="tag_suggestion"
    )
    op.drop_table("tag_suggestion")
    op.drop_index(op.f("ix_tag_name_tag_id"), table_name="tag_name")
    op.drop_index(op.f("ix_tag_name_ord"), table_name="tag_name")
    op.drop_table("tag_name")
    op.drop_index(op.f("ix_tag_link_tag_id"), table_name="tag_link")
    op.drop_table("tag_link")
    op.drop_index(
        op.f("ix_tag_implication_parent_id"), table_name="tag_implication"
    )
    op.drop_index(
        op.f("ix_tag_implication_child_id"), table_name="tag_implication"
    )
    op.drop_table("tag_implication")
    op.drop_index(op.f("ix_practice_pose_item_id"), table_name="practice_pose")
    op.drop_table("practice_pose")
    op.drop_table("practice_drawing")
    op.drop_index("ix_job_queue", table_name="job")
    op.drop_index(op.f("ix_job_kind"), table_name="job")
    op.drop_index(op.f("ix_job_item_id"), table_name="job")
    op.drop_table("job")
    op.drop_index(
        op.f("ix_item_tag_rejection_item_id"), table_name="item_tag_rejection"
    )
    op.drop_table("item_tag_rejection")
    op.drop_index(op.f("ix_item_tag_tag_id"), table_name="item_tag")
    op.drop_index(op.f("ix_item_tag_item_id"), table_name="item_tag")
    op.drop_table("item_tag")
    op.drop_index(op.f("ix_item_source_site"), table_name="item_source")
    op.drop_index(
        "ix_item_source_match_key",
        table_name="item_source",
        postgresql_using="hash",
    )
    op.drop_index(op.f("ix_item_source_item_id"), table_name="item_source")
    op.drop_table("item_source")
    op.drop_index(op.f("ix_item_signature_words"), table_name="item_signature")
    op.drop_index(
        op.f("ix_item_signature_item_id"), table_name="item_signature"
    )
    op.drop_table("item_signature")
    op.drop_index(op.f("ix_item_note_item_id"), table_name="item_note")
    op.drop_table("item_note")
    op.drop_index(
        op.f("ix_item_duplicate_dismissal_item2_id"),
        table_name="item_duplicate_dismissal",
    )
    op.drop_index(
        op.f("ix_item_duplicate_dismissal_item1_id"),
        table_name="item_duplicate_dismissal",
    )
    op.drop_table("item_duplicate_dismissal")
    op.drop_index(op.f("ix_item_color_item_id"), table_name="item_color")
    op.drop_table("item_color")
    op.drop_index(op.f("ix_folder_parent_id"), table_name="folder")
    op.drop_table("folder")
    op.drop_index(op.f("ix_board_item_item_id"), table_name="board_item")
    op.drop_index(op.f("ix_board_item_board_id"), table_name="board_item")
    op.drop_table("board_item")
    op.drop_index(op.f("ix_user_token_user_id"), table_name="user_token")
    op.drop_table("user_token")
    op.drop_index(op.f("ix_tag_type"), table_name="tag")
    op.drop_index(op.f("ix_tag_category_id"), table_name="tag")
    op.drop_table("tag")
    op.drop_index(op.f("ix_snapshot_resource_type"), table_name="snapshot")
    op.drop_index(op.f("ix_snapshot_resource_pkey"), table_name="snapshot")
    op.drop_table("snapshot")
    op.drop_table("server_setting")
    op.drop_index(
        "ix_practice_session_user_id_day", table_name="practice_session"
    )
    op.drop_index(
        op.f("ix_practice_session_user_id"), table_name="practice_session"
    )
    op.drop_table("practice_session")
    op.drop_index(op.f("ix_practice_plan_user_id"), table_name="practice_plan")
    op.drop_table("practice_plan")
    op.drop_index(op.f("ix_item_user_id"), table_name="item")
    op.drop_index(op.f("ix_item_trashed_time"), table_name="item")
    op.drop_table("item")
    op.drop_table("worker_state")
    op.drop_table("user")
    op.drop_table("tag_category")
    op.drop_table("board")
    op.execute("DROP EXTENSION IF EXISTS fuzzystrmatch")
    op.execute("DROP EXTENSION IF EXISTS pg_trgm")
