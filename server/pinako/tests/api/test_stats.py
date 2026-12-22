from datetime import datetime

import pytest

from pinako import api, db, errors, model
from pinako.func import auth, autotag, util


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "secret": "test",
            "thumbnails": {"avatar_width": 300},
            "privileges": {
                "stats:view": "stats",
                "items:view": "restricted",
                "items:list": "restricted",
                "user_tokens:create:self": "restricted",
                "user_tokens:create:any": "administrator",
                "users:edit:any:rank": "moderator",
                "users:edit:any:email": "moderator",
            },
        }
    )
    yield
    util.set_time_zone(None)


@pytest.fixture
def stats_user(user_factory):
    return user_factory(name="homepage", rank=model.User.RANK_STATS)


def test_totals(context_factory, stats_user, item_factory, fake_datetime):
    def add(created, trashed=None):
        item = item_factory(checksum=str(created) + str(trashed))
        item.creation_time = created
        item.trashed_time = trashed
        db.session.add(item)

    add(datetime(2026, 12, 1))
    add(datetime(2026, 12, 15, 23, 30))
    add(datetime(2026, 12, 16, 0, 0))
    add(datetime(2026, 12, 22, 9, 0))
    add(datetime(2026, 12, 21), trashed=datetime(2026, 12, 22))
    db.session.flush()

    with fake_datetime("2026-12-22 10:00"):
        ctx = context_factory(user=stats_user)
        assert api.stats_api.get_stats(ctx) == {
            "items": 4,
            "addedThisWeek": 2,
            "storage": None,  # not counted yet
        }
        # the week starts an hour earlier in Warsaw
        util.set_time_zone("Europe/Warsaw")
        autotag.set_state("disk_usage", {"total": 6})
        assert api.stats_api.get_stats(ctx) == {
            "items": 4,
            "addedThisWeek": 3,
            "storage": 6,
        }


def test_stats_rank_is_the_lowest(stats_user, user_factory):
    assert auth.has_privilege(stats_user, "stats:view")
    assert not auth.has_privilege(stats_user, "items:view")
    assert not auth.has_privilege(stats_user, "items:list")
    restricted = user_factory(rank=model.User.RANK_RESTRICTED)
    assert auth.has_privilege(restricted, "stats:view")
    assert auth.has_privilege(restricted, "items:view")


def test_default_config_gives_the_stats_rank_nothing_else():
    from pinako import config

    privileges = config._file_config("config.yaml.dist")["privileges"]
    assert [k for k, v in privileges.items() if v == "stats"] == ["stats:view"]


def test_stats_account_cannot_open_files(
    context_factory, stats_user, user_factory
):
    with pytest.raises(errors.AuthError):
        api.file_access_api.check_file_access(context_factory(user=stats_user))
    restricted = user_factory(rank=model.User.RANK_RESTRICTED)
    ctx = context_factory(user=restricted)
    assert api.file_access_api.check_file_access(ctx) == {}


def test_stats_account_cannot_sign_in(context_factory, stats_user):
    db.session.add(stats_user)
    db.session.flush()
    with pytest.raises(errors.AuthError, match="only for statistics"):
        api.user_token_api.create_user_token(
            context_factory(user=stats_user), {"user_name": "homepage"}
        )


def test_changing_to_stats_ends_sign_ins(
    context_factory, user_factory, user_token_factory
):
    user = user_factory(name="homepage", rank=model.User.RANK_RESTRICTED)
    admin = user_factory(rank=model.User.RANK_ADMINISTRATOR)
    db.session.add_all([user, admin, user_token_factory(user=user)])
    db.session.flush()
    api.user_api.update_user(
        context_factory(params={"version": 1, "rank": "stats"}, user=admin),
        {"user_name": "homepage"},
    )
    assert user.rank == model.User.RANK_STATS
    assert db.session.query(model.UserToken).count() == 0
