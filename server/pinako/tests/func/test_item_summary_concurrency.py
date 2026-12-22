import threading

import pytest
import sqlalchemy as sa
import sqlalchemy.orm

from pinako import db, model
from pinako.func import item_summary, versions


@pytest.fixture(autouse=True)
def session(query_logger, postgresql_db, _pg_engine):
    """Real commits, and a session of its own for each thread."""
    old_db_session = db.session
    postgresql_db.create_table(*model.Base.metadata.sorted_tables)
    db.session = sa.orm.scoped_session(
        sa.orm.sessionmaker(_pg_engine, autoflush=False)
    )
    try:
        yield db.session
    finally:
        db.session.remove()
        db.session = old_db_session
        postgresql_db.reset_db()


def _edit(add):
    changed, _ = item_summary.edit_tags([1], add, [], None)
    for item in changed:
        versions.bump_version(item)
    db.session.flush()


def test_overlapping_edits_wait_for_each_other(
    config_injector, item_factory, tag_factory
):
    config_injector({"downloads": {"max_zip_items": 5000}})
    db.session.add_all(
        [
            item_factory(id=1),
            tag_factory(names=["fern"]),
            tag_factory(names=["frieren"]),
        ]
    )
    db.session.commit()

    failures = []

    def second_edit():
        try:
            _edit(["frieren"])
            db.session.commit()
        except Exception as ex:
            failures.append(ex)
        finally:
            db.session.remove()

    _edit(["fern"])
    thread = threading.Thread(target=second_edit)
    thread.start()
    # long enough for it to reach the item the first edit still holds
    thread.join(0.5)
    assert thread.is_alive()
    db.session.commit()
    thread.join(10)

    assert not failures
    db.session.expire_all()
    item = db.session.query(model.Item).one()
    assert sorted(tag.first_name for tag in item.tags) == ["fern", "frieren"]
