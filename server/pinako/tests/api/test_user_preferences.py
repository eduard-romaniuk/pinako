import pytest

from pinako import api, db, errors, model
from pinako.func import user_preferences


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "privileges": {
                "users:edit:self:preferences": model.User.RANK_REGULAR
            },
            "thumbnails": {"avatar_width": 200},
        }
    )


def _user(user_factory, rank=model.User.RANK_REGULAR):
    user = user_factory(rank=rank)
    db.session.add(user)
    db.session.flush()
    return user


def test_starts_empty(user_factory, context_factory):
    user = _user(user_factory)
    assert (
        api.user_preferences_api.get_user_preferences(
            context_factory(user=user)
        )
        == {}
    )


def test_patch_merges_and_null_removes(user_factory, context_factory):
    user = _user(user_factory)
    api.user_preferences_api.update_user_preferences(
        context_factory(
            params={"pref.layout": "grid", "theme": "light"}, user=user
        )
    )
    result = api.user_preferences_api.update_user_preferences(
        context_factory(
            params={"pref.layout": None, "pref.listColumns": ["name"]},
            user=user,
        )
    )
    assert result == {"theme": "light", "pref.listColumns": ["name"]}
    db.session.expire_all()
    assert db.session.get(model.User, user.user_id).preferences == result


def test_each_user_has_their_own(user_factory, context_factory):
    ann = _user(user_factory)
    bob = _user(user_factory)
    api.user_preferences_api.update_user_preferences(
        context_factory(params={"theme": "light"}, user=ann)
    )
    assert (
        api.user_preferences_api.get_user_preferences(
            context_factory(user=bob)
        )
        == {}
    )


def test_preferences_are_not_in_the_user_resource(
    user_factory, context_factory
):
    user = _user(user_factory)
    user_preferences.update_preferences(user, {"theme": "light"})
    from pinako.func import users

    assert "preferences" not in users.serialize_user(user, user)


@pytest.mark.parametrize(
    "params",
    [
        {"x" * 101: 1},
        {"k%d" % i: i for i in range(201)},
        {"big": "x" * (65 * 1024)},
    ],
)
def test_limits(user_factory, context_factory, params):
    with pytest.raises(errors.InvalidParameterError):
        api.user_preferences_api.update_user_preferences(
            context_factory(params=params, user=_user(user_factory))
        )


def test_needs_privilege(user_factory, context_factory):
    user = _user(user_factory, rank=model.User.RANK_RESTRICTED)
    with pytest.raises(errors.AuthError):
        api.user_preferences_api.get_user_preferences(
            context_factory(user=user)
        )
    with pytest.raises(errors.AuthError):
        api.user_preferences_api.update_user_preferences(
            context_factory(params={"theme": "dark"}, user=user)
        )
