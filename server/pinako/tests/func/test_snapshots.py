from datetime import datetime
from unittest.mock import patch

import pytest  # noqa: F401

from pinako import db, model
from pinako.func import snapshots, tags, users


def test_get_tag_category_snapshot(tag_category_factory):
    category = tag_category_factory(name="name", color="color")
    assert snapshots.get_tag_category_snapshot(category) == {
        "name": "name",
        "color": "color",
        "default": False,
    }
    category.default = True
    assert snapshots.get_tag_category_snapshot(category) == {
        "name": "name",
        "color": "color",
        "default": True,
    }


def test_get_tag_snapshot(tag_factory, tag_category_factory):
    category = tag_category_factory(name="dummy")
    tag = tag_factory(names=["main_name", "alias"], category=category)
    assert snapshots.get_tag_snapshot(tag) == {
        "names": ["main_name", "alias"],
        "type": "general",
        "category": "dummy",
        "links": [],
        "suggestions": [],
        "implications": [],
    }
    tag = tag_factory(names=["main_name", "alias"], category=category)
    imp1 = tag_factory(names=["imp1_main_name", "imp1_alias"])
    imp2 = tag_factory(names=["imp2_main_name", "imp2_alias"])
    sug1 = tag_factory(names=["sug1_main_name", "sug1_alias"])
    sug2 = tag_factory(names=["sug2_main_name", "sug2_alias"])
    db.session.add_all([imp1, imp2, sug1, sug2])
    tag.implications = [imp1, imp2]
    tags.update_tag_links(tag, ["https://x.com/a"])
    tag.suggestions = [sug1, sug2]
    db.session.flush()
    assert snapshots.get_tag_snapshot(tag) == {
        "names": ["main_name", "alias"],
        "type": "general",
        "category": "dummy",
        "links": ["https://x.com/a"],
        "implications": ["imp1_main_name", "imp2_main_name"],
        "suggestions": ["sug1_main_name", "sug2_main_name"],
    }


def test_get_item_snapshot(item_factory, user_factory, tag_factory):
    user = user_factory(name="dummy-user")
    tag1 = tag_factory(names=["dummy-tag1"])
    tag2 = tag_factory(names=["dummy-tag2"])
    item = item_factory(id=1)
    db.session.add_all([user, tag1, tag2, item])
    db.session.flush()

    note = model.ItemNote()
    note.item = item
    note.polygon = [(1, 1), (200, 1), (200, 200), (1, 200)]
    note.text = "some text"

    item.user = user
    item.checksum = "deadbeef"
    item.sources = [model.ItemSource(position=0, text="example.com")]
    item.tags.append(tag1)
    item.tags.append(tag2)
    item.notes.append(note)

    assert snapshots.get_item_snapshot(item) == {
        "checksum": "deadbeef",
        "notes": [
            {
                "polygon": [[1, 1], [200, 1], [200, 200], [1, 200]],
                "text": "some text",
            }
        ],
        "sources": ["example.com"],
        "name": None,
        "description": None,
        "folders": [],
        "trashed": False,
        "tags": ["dummy-tag1", "dummy-tag2"],
    }


def test_serialize_snapshot(user_factory):
    auth_user = user_factory()
    snapshot = model.Snapshot()
    snapshot.operation = snapshot.OPERATION_CREATED
    snapshot.resource_type = "type"
    snapshot.resource_name = "id"
    snapshot.user = user_factory(name="issuer")
    snapshot.data = {"complex": list("object")}
    snapshot.creation_time = datetime(1997, 1, 1)
    with patch("pinako.func.users.serialize_micro_user"):
        users.serialize_micro_user.return_value = "mocked"
        assert snapshots.serialize_snapshot(snapshot, auth_user) == {
            "operation": "created",
            "type": "type",
            "id": "id",
            "user": "mocked",
            "data": {"complex": list("object")},
            "time": datetime(1997, 1, 1),
        }


def test_create(tag_factory, user_factory):
    tag = tag_factory(names=["dummy"])
    db.session.add(tag)
    db.session.flush()
    with patch("pinako.func.snapshots.get_tag_snapshot"), patch(
        "pinako.func.snapshots._item_to_webhooks"
    ):
        snapshots.get_tag_snapshot.return_value = "mocked"
        snapshots.create(tag, user_factory())
    db.session.flush()
    results = db.session.query(model.Snapshot).all()
    assert len(results) == 1
    assert results[0].operation == model.Snapshot.OPERATION_CREATED
    assert results[0].data == "mocked"


def test_modify_doesnt_save_empty_diffs(tag_factory, user_factory):
    tag = tag_factory(names=["dummy"])
    user = user_factory()
    db.session.add_all([tag, user])
    db.session.commit()
    snapshots.modify(tag, user)
    db.session.flush()
    assert db.session.query(model.Snapshot).count() == 0


def test_delete(tag_factory, user_factory):
    tag = tag_factory(names=["dummy"])
    db.session.add(tag)
    db.session.flush()
    with patch("pinako.func.snapshots.get_tag_snapshot"), patch(
        "pinako.func.snapshots._item_to_webhooks"
    ):
        snapshots.get_tag_snapshot.return_value = "mocked"
        snapshots.delete(tag, user_factory())
    db.session.flush()
    results = db.session.query(model.Snapshot).all()
    assert len(results) == 1
    assert results[0].operation == model.Snapshot.OPERATION_DELETED
    assert results[0].data == "mocked"


def test_merge(tag_factory, user_factory):
    source_tag = tag_factory(names=["source"])
    target_tag = tag_factory(names=["target"])
    db.session.add_all([source_tag, target_tag])
    db.session.flush()
    with patch("pinako.func.snapshots._item_to_webhooks"):
        snapshots.merge(source_tag, target_tag, user_factory())
        db.session.flush()
        result = db.session.query(model.Snapshot).one()
        assert result.operation == model.Snapshot.OPERATION_MERGED
        assert result.data == ["tag", "target"]
