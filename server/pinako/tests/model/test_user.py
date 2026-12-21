from datetime import datetime

from pinako import db, model


def test_saving_user():
    user = model.User()
    user.name = "name"
    user.password_salt = "salt"
    user.password_hash = "hash"
    user.email = "email"
    user.rank = "rank"
    user.creation_time = datetime(1997, 1, 1)
    user.avatar_style = model.User.AVATAR_GRAVATAR
    db.session.add(user)
    db.session.flush()
    db.session.refresh(user)
    assert not db.session.dirty
    assert user.name == "name"
    assert user.password_salt == "salt"
    assert user.password_hash == "hash"
    assert user.email == "email"
    assert user.rank == "rank"
    assert user.creation_time == datetime(1997, 1, 1)
    assert user.avatar_style == model.User.AVATAR_GRAVATAR


def test_upload_count(user_factory, item_factory):
    user = user_factory()
    db.session.add(user)
    db.session.flush()
    assert user.item_count == 0
    item1 = item_factory()
    item1.user = user
    item2 = item_factory()
    db.session.add_all([item1, item2])
    db.session.flush()
    db.session.refresh(user)
    assert user.item_count == 1


def test_cascade_deletions(item_factory, user_factory):
    user = user_factory()

    item = item_factory()
    item.user = user

    snapshot = model.Snapshot()
    snapshot.user = user
    snapshot.creation_time = datetime(1997, 1, 1)
    snapshot.resource_type = "-"
    snapshot.resource_pkey = 1
    snapshot.resource_name = "-"
    snapshot.operation = "-"

    db.session.add_all([user, item, snapshot])
    db.session.commit()

    assert not db.session.dirty
    assert item.user is not None and item.user.user_id is not None
    assert db.session.query(model.User).count() == 1
    assert db.session.query(model.Item).count() == 1
    assert db.session.query(model.Snapshot).count() == 1

    db.session.delete(user)
    db.session.commit()

    assert not db.session.dirty
    assert db.session.query(model.User).count() == 0
    assert db.session.query(model.Item).count() == 1
    assert db.session.query(model.Item)[0].user is None
    assert db.session.query(model.Snapshot).count() == 1
    assert db.session.query(model.Snapshot)[0].user is None
