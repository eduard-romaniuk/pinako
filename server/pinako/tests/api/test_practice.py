import pytest

from pinako import api, db, errors, model
from pinako.func import practice

STEPS = [
    {"type": "poses", "count": 10, "seconds": 30},
    {"type": "break", "seconds": 120},
    {"type": "poses", "count": 2, "seconds": 300},
]


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "secret": "test",
            "privileges": {"practice:use": model.User.RANK_REGULAR},
        }
    )


@pytest.fixture
def make_ctx(context_factory, user_factory):
    users = {}

    def factory(params=None, who="me", rank=model.User.RANK_REGULAR):
        if who not in users:
            user = user_factory(rank=rank)
            db.session.add(user)
            db.session.flush()
            users[who] = user
        return context_factory(params=params or {}, user=users[who])

    return factory


def _create(make_ctx, name="Warm-up", steps=STEPS, who="me"):
    return api.practice_api.create_plan(
        make_ctx({"name": name, "steps": steps}, who=who)
    )


def test_creating_and_listing_plans(make_ctx):
    created = _create(make_ctx)
    assert created["name"] == "Warm-up"
    assert created["steps"] == STEPS
    assert created["version"] == 1
    _create(make_ctx, name="all long")
    listed = api.practice_api.get_plans(make_ctx())["results"]
    assert [p["name"] for p in listed] == ["all long", "Warm-up"]


def test_plans_are_per_user(make_ctx):
    mine = _create(make_ctx)
    _create(make_ctx, name="Theirs", who="other")
    assert [
        p["name"] for p in api.practice_api.get_plans(make_ctx())["results"]
    ] == ["Warm-up"]
    with pytest.raises(practice.PracticePlanNotFoundError):
        api.practice_api.get_plan(
            make_ctx(who="other"), {"plan_id": mine["id"]}
        )
    with pytest.raises(practice.PracticePlanNotFoundError):
        api.practice_api.delete_plan(
            make_ctx({"version": 1}, who="other"), {"plan_id": mine["id"]}
        )
    # the same name is fine for another user
    _create(make_ctx, name="Warm-up", who="other")


def test_updating_a_plan(make_ctx):
    plan = _create(make_ctx)
    result = api.practice_api.update_plan(
        make_ctx({"version": 1, "name": " Long poses ", "steps": STEPS[2:]}),
        {"plan_id": plan["id"]},
    )
    assert result["name"] == "Long poses"
    assert result["steps"] == STEPS[2:]
    assert result["version"] == 2
    with pytest.raises(errors.IntegrityError):
        api.practice_api.update_plan(
            make_ctx({"version": 1, "name": "x"}), {"plan_id": plan["id"]}
        )


def test_deleting_a_plan(make_ctx):
    plan = _create(make_ctx)
    api.practice_api.delete_plan(
        make_ctx({"version": 1}), {"plan_id": plan["id"]}
    )
    assert api.practice_api.get_plans(make_ctx())["results"] == []


def test_names_are_unique_per_user(make_ctx):
    plan = _create(make_ctx)
    with pytest.raises(practice.InvalidPracticePlanNameError):
        _create(make_ctx, name="warm-UP")
    # keeping its own name is fine
    api.practice_api.update_plan(
        make_ctx({"version": 1, "name": "Warm-up"}), {"plan_id": plan["id"]}
    )


@pytest.mark.parametrize("name", ["", "   ", "x" * 129])
def test_bad_names(make_ctx, name):
    with pytest.raises(practice.InvalidPracticePlanNameError):
        _create(make_ctx, name=name)


@pytest.mark.parametrize(
    "steps",
    [
        "nope",
        [],
        [{"type": "break", "seconds": 60}],
        [{"type": "poses", "count": 0, "seconds": 60}],
        [{"type": "poses", "count": 2, "seconds": 0}],
        [{"type": "poses", "count": 2, "seconds": 1.5}],
        [{"type": "poses", "count": True, "seconds": 60}],
        [{"type": "poses", "count": 2}],
        [{"type": "video", "seconds": 60}],
        [{"type": "poses", "count": 1, "seconds": 60}] * 51,
    ],
)
def test_bad_steps(make_ctx, steps):
    with pytest.raises(practice.InvalidPracticePlanStepsError):
        _create(make_ctx, steps=steps)


def test_unknown_step_fields_are_dropped(make_ctx):
    plan = _create(
        make_ctx,
        steps=[{"type": "poses", "count": 1, "seconds": 60, "extra": 1}],
    )
    assert plan["steps"] == [{"type": "poses", "count": 1, "seconds": 60}]


def test_privilege(make_ctx):
    with pytest.raises(errors.AuthError):
        api.practice_api.get_plans(
            make_ctx(who="anon", rank=model.User.RANK_RESTRICTED)
        )


def test_plans_go_with_their_user(make_ctx):
    _create(make_ctx)
    user = make_ctx().user
    db.session.delete(user)
    db.session.flush()
    assert db.session.query(model.PracticePlan).count() == 0
