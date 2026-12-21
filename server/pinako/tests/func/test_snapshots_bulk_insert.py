from unittest.mock import patch

import pytest
import sqlalchemy as sa
import sqlalchemy.orm as sa_orm

from pinako import db, model
from pinako.func import snapshots


@pytest.fixture(autouse=True)
def session(query_logger, _pg_engine):
    """
    Commits db session and forces autoflush to False.
    Needed to reproduce batched Snapshot inserts as seen in production.
    """
    session = sa_orm.Session(bind=_pg_engine, autoflush=False)
    db.session = session
    model.Base.metadata.create_all(_pg_engine, checkfirst=True)
    try:
        yield session
    finally:
        session.close()
        with _pg_engine.connect() as conn:
            conn.execute(sa.text("DROP SCHEMA public CASCADE"))
            conn.execute(sa.text("CREATE SCHEMA public"))
            conn.commit()


def test_create_batches_item_and_new_tag_snapshots(
    item_factory, tag_factory, user_factory
):
    """
    tests a mix of both an int resource_name (item)
    and a str resource_name (tag) in a batched INSERT
    """
    item = item_factory(id=1)
    tag = tag_factory(names=["dummy-tag"])
    user = user_factory()
    db.session.add_all([item, tag, user])
    db.session.flush()

    with patch("pinako.func.snapshots.get_item_snapshot"), patch(
        "pinako.func.snapshots.get_tag_snapshot"
    ), patch("pinako.func.snapshots._item_to_webhooks"):
        snapshots.get_item_snapshot.return_value = "mocked-item"
        snapshots.get_tag_snapshot.return_value = "mocked-tag"
        snapshots.create(item, user)
        snapshots.create(tag, user)

    db.session.commit()

    results = db.session.query(model.Snapshot).all()
    assert len(results) == 2
    by_type = {result.resource_type: result for result in results}
    assert by_type["item"].resource_name == str(item.item_id)
    assert by_type["item"].resource_pkey == item.item_id
    assert by_type["tag"].resource_name == tag.first_name
    assert by_type["tag"].resource_pkey == tag.tag_id
