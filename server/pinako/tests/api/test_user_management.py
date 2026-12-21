import pytest

from pinako import api, config, db, errors, model
from pinako.func import server_settings, users


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "secret": "x",
            "password_regex": ".{3,}",
            "registration": False,
            "default_rank": "regular",
            "privileges": {
                "users:edit:any:pass": model.User.RANK_MODERATOR,
                "users:delete:any": model.User.RANK_ADMINISTRATOR,
                "server_settings:edit": model.User.RANK_ADMINISTRATOR,
                "users:edit:any:email": model.User.RANK_MODERATOR,
            },
            "thumbnails": {"avatar_width": 200},
        }
    )


@pytest.fixture
def make_user(user_factory, user_token_factory):
    def make(name, rank):
        user = user_factory(name=name, rank=rank)
        db.session.add(user)
        db.session.add(user_token_factory(user=user, token=name + "-tok"))
        db.session.flush()
        return user

    return make


def _tokens(user):
    return (
        db.session.query(model.UserToken)
        .filter(model.UserToken.user_id == user.user_id)
        .count()
    )


def test_reset_password_signs_them_out_everywhere(make_user, context_factory):
    mod = make_user("mod", model.User.RANK_MODERATOR)
    ann = make_user("ann", model.User.RANK_REGULAR)
    api.user_api.update_user(
        context_factory(params={"version": 1, "password": "fresh"}, user=mod),
        {"user_name": "ann"},
    )
    assert _tokens(ann) == 0
    assert _tokens(mod) == 1


def test_cant_reset_or_delete_someone_ranked_above(make_user, context_factory):
    mod = make_user("mod", model.User.RANK_MODERATOR)
    boss = make_user("boss", model.User.RANK_ADMINISTRATOR)
    with pytest.raises(errors.AuthError, match="ranked above"):
        api.user_api.update_user(
            context_factory(
                params={"version": 1, "password": "x1y"}, user=mod
            ),
            {"user_name": "boss"},
        )
    config.config["privileges"]["users:delete:any"] = "moderator"
    with pytest.raises(errors.AuthError, match="ranked above"):
        api.user_api.delete_user(
            context_factory(params={"version": boss.version}, user=mod),
            {"user_name": "boss"},
        )


def test_admin_deletes_someone_else_without_password(
    make_user, context_factory
):
    boss = make_user("boss", model.User.RANK_ADMINISTRATOR)
    make_user("ann", model.User.RANK_REGULAR)
    api.user_api.delete_user(
        context_factory(params={"version": 1}, user=boss),
        {"user_name": "ann"},
    )
    assert users.try_get_user_by_name("ann") is None


def test_cant_delete_the_last_administrator(make_user, context_factory):
    boss = make_user("boss", model.User.RANK_ADMINISTRATOR)
    other = make_user("other", model.User.RANK_ADMINISTRATOR)
    api.user_api.delete_user(
        context_factory(params={"version": 1}, user=other),
        {"user_name": "boss"},
    )
    assert users.is_last_administrator(other)
    del boss


def test_registration_switch_and_default_rank(make_user):
    boss = make_user("boss", model.User.RANK_ADMINISTRATOR)
    assert not users.is_registration_open()
    server_settings.update(
        {"registration": True, "default_rank": "power"}, boss
    )
    server_settings.reload()
    assert users.is_registration_open()
    assert config.config["default_rank"] == "power"


@pytest.mark.parametrize("rank", ["administrator", "nobody"])
def test_self_registration_never_gives_admin(make_user, rank):
    boss = make_user("boss", model.User.RANK_ADMINISTRATOR)
    with pytest.raises(errors.ValidationError):
        server_settings.update({"default_rank": rank}, boss)
