from datetime import datetime

import pytest

from pinako import db, model


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {"secret": "secret", "data_dir": "", "delete_source_files": False}
    )


def test_saving_item(item_factory, user_factory, tag_factory):
    user = user_factory()
    tag1 = tag_factory()
    tag2 = tag_factory()
    item = model.Item()
    item.type = "type"
    item.checksum = "deadbeef"
    item.creation_time = datetime(1997, 1, 1)
    item.last_edit_time = datetime(1998, 1, 1)
    item.mime_type = "application/whatever"
    db.session.add_all([user, tag1, tag2, item])

    item.user = user
    item.tags.append(tag1)
    item.tags.append(tag2)
    db.session.commit()

    db.session.refresh(item)
    assert not db.session.dirty
    assert item.user.user_id is not None
    assert item.type == "type"
    assert item.checksum == "deadbeef"
    assert item.creation_time == datetime(1997, 1, 1)
    assert item.last_edit_time == datetime(1998, 1, 1)


def test_cascade_deletions(item_factory, user_factory, tag_factory):
    user = user_factory()
    tag1 = tag_factory()
    tag2 = tag_factory()
    item = item_factory()
    db.session.add_all([user, tag1, tag2, item])
    db.session.flush()

    note = model.ItemNote()
    note.item = item
    note.polygon = ""
    note.text = ""
    signature = model.ItemSignature()
    signature.item = item
    signature.signature = b"testvalue"
    signature.words = list(range(50))
    db.session.add_all([note, signature])
    db.session.flush()

    item.user = user
    item.tags.append(tag1)
    item.tags.append(tag2)
    item.notes.append(note)
    db.session.commit()

    assert not db.session.dirty
    assert item.user is not None and item.user.user_id is not None
    assert db.session.query(model.User).count() == 1
    assert db.session.query(model.Tag).count() == 2
    assert db.session.query(model.Item).count() == 1
    assert db.session.query(model.ItemTag).count() == 2
    assert db.session.query(model.ItemNote).count() == 1
    assert db.session.query(model.ItemSignature).count() == 1

    db.session.delete(item)
    db.session.commit()

    assert not db.session.dirty
    assert db.session.query(model.User).count() == 1
    assert db.session.query(model.Tag).count() == 2
    assert db.session.query(model.Item).count() == 0
    assert db.session.query(model.ItemTag).count() == 0
    assert db.session.query(model.ItemNote).count() == 0
    assert db.session.query(model.ItemSignature).count() == 0


def test_tracking_tag_count(item_factory, tag_factory):
    item = item_factory()
    tag1 = tag_factory()
    tag2 = tag_factory()
    db.session.add_all([tag1, tag2, item])
    db.session.flush()
    item.tags.append(tag1)
    item.tags.append(tag2)
    db.session.commit()
    assert len(item.tags) == 2
    assert item.tag_count == 2
    db.session.delete(tag1)
    db.session.commit()
    db.session.refresh(item)
    assert len(item.tags) == 1
    assert item.tag_count == 1
    db.session.delete(tag2)
    db.session.commit()
    db.session.refresh(item)
    assert len(item.tags) == 0
    assert item.tag_count == 0


def test_colors_and_jobs_go_with_the_item(item_factory, user_factory):
    user = user_factory()
    item = item_factory()
    db.session.add_all([user, item])
    db.session.flush()
    for rank, hex_color in enumerate(["#ff0000", "#00ff00"]):
        color = model.ItemColor()
        color.item = item
        color.rank = rank
        color.color = hex_color
        color.lab_l, color.lab_a, color.lab_b = 50.0, 10.0, -10.0
        color.ratio = 0.5
        db.session.add(color)
    job = model.Job()
    job.kind = model.Job.KIND_AUTOTAG
    job.item = item
    job.user = user
    job.payload = {"saucenao": False}
    job.creation_time = datetime(1997, 1, 1)
    db.session.add(job)
    db.session.commit()

    assert [c.color for c in item.colors] == ["#ff0000", "#00ff00"]
    assert job.status == model.Job.STATUS_QUEUED
    assert job.attempts == 0
    assert db.session.query(model.Job).one().payload == {"saucenao": False}

    db.session.delete(item)
    db.session.commit()
    assert db.session.query(model.ItemColor).count() == 0
    assert db.session.query(model.Job).count() == 0
