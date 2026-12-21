from datetime import datetime, timedelta

import pytest

from pinako import api, db, errors, model
from pinako.func import autotag, jobs


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "privileges": {
                "items:autotag": model.User.RANK_REGULAR,
                "items:view": model.User.RANK_RESTRICTED,
                "jobs:list": model.User.RANK_REGULAR,
                "jobs:manage": model.User.RANK_POWER,
            },
            "saucenao": {"enabled": True, "api_key": "key"},
            "secret": "test",
        }
    )


@pytest.fixture
def user(user_factory):
    user = user_factory(rank=model.User.RANK_REGULAR)
    db.session.add(user)
    return user


@pytest.fixture
def item(item_factory):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    return item


def test_autotag_one_item(context_factory, user, item):
    result = api.autotag_api.autotag_item(
        context_factory(user=user), {"item_id": item.item_id}
    )
    assert [(j["kind"], j["status"], j["ahead"]) for j in result["jobs"]] == [
        ("autotag", "queued", 0),
        ("saucenao", "queued", 0),
    ]
    result = api.autotag_api.autotag_item(
        context_factory(params={"steps": ["tagger"]}, user=user),
        {"item_id": item.item_id},
    )
    assert len(result["jobs"]) == 2
    status = api.autotag_api.get_item_autotag(
        context_factory(user=user), {"item_id": item.item_id}
    )
    assert status == result


def test_autotag_steps_are_checked(context_factory, user, item):
    with pytest.raises(errors.ValidationError):
        api.autotag_api.autotag_item(
            context_factory(params={"steps": ["nope"]}, user=user),
            {"item_id": item.item_id},
        )


def test_autotag_needs_privilege(context_factory, user_factory, item):
    with pytest.raises(errors.AuthError):
        api.autotag_api.autotag_item(
            context_factory(
                user=user_factory(rank=model.User.RANK_RESTRICTED)
            ),
            {"item_id": item.item_id},
        )


def test_bulk_autotag(context_factory, user, item_factory):
    made = [item_factory() for _ in range(3)]
    db.session.add_all(made)
    db.session.flush()
    result = api.autotag_api.autotag_items(
        context_factory(
            params={
                "ids": [p.item_id for p in made] + [999],
                "steps": ["tagger"],
            },
            user=user,
        )
    )
    assert result == {"items": 3, "jobs": 3}


def test_status(context_factory, user, item, fake_datetime):
    autotag.queue_item(item, user)
    db.session.flush()
    autotag.set_state("worker", {"tagger": {"state": "ready"}})
    now = datetime.utcnow()
    autotag.set_state(
        "saucenao",
        {
            "requests": [
                (now - timedelta(seconds=5)).isoformat(),
                (now - timedelta(hours=3)).isoformat(),
            ]
        },
    )
    db.session.flush()
    result = api.autotag_api.get_autotag_status(context_factory(user=user))
    assert result["worker"]["online"]
    assert result["worker"]["tagger"] == {"state": "ready"}
    assert result["counts"] == {
        "autotag": {"queued": 1},
        "saucenao": {"queued": 1},
    }
    assert result["needsReview"] == 0
    sauce = result["saucenao"]
    assert sauce["enabled"]
    assert sauce["dailyUsed"] == 2
    assert sauce["shortUsed"] == 1
    assert sauce["dailyLimit"] == 100


def test_jobs_list_retry_cancel(context_factory, user, user_factory, item):
    queued = autotag.queue_item(item, user)
    db.session.flush()
    jobs.fail(queued[0], "broken", retry=False)
    db.session.flush()
    result = api.autotag_api.get_jobs(
        context_factory(
            params={"status": "failed", "kind": "autotag,saucenao"}, user=user
        )
    )
    assert result["total"] == 1
    assert result["results"][0]["error"] == "broken"
    assert result["results"][0]["item"]["id"] == item.item_id
    with pytest.raises(errors.AuthError):
        api.autotag_api.retry_job(
            context_factory(user=user), {"job_id": queued[0].job_id}
        )
    power = user_factory(rank=model.User.RANK_POWER)
    retried = api.autotag_api.retry_job(
        context_factory(user=power), {"job_id": queued[0].job_id}
    )
    assert retried["status"] == "queued"
    cancelled = api.autotag_api.cancel_job(
        context_factory(user=power), {"job_id": queued[1].job_id}
    )
    assert cancelled["status"] == "cancelled"
    with pytest.raises(errors.ValidationError):
        api.autotag_api.get_jobs(
            context_factory(
                params={"status": "bogus", "kind": "autotag"}, user=user
            )
        )
