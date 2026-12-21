import pytest

from pinako import api, db, errors, model
from pinako.func import auth


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "secret": "x",
            "password_regex": ".{3,}",
            "user_name_regex": "^[a-zA-Z0-9_-]{1,32}$",
            "data_dir": "/tmp",
            "privileges": {
                "users:edit:self:pass": model.User.RANK_REGULAR,
                "users:edit:any:pass": model.User.RANK_MODERATOR,
                "users:edit:self:email": model.User.RANK_REGULAR,
                "users:edit:self:name": model.User.RANK_REGULAR,
                "users:edit:any:rank": model.User.RANK_MODERATOR,
                "users:edit:self:rank": model.User.RANK_MODERATOR,
                "users:delete:self": model.User.RANK_REGULAR,
                "users:delete:any": model.User.RANK_ADMINISTRATOR,
                "users:list": model.User.RANK_REGULAR,
                "users:edit:any:email": model.User.RANK_MODERATOR,
            },
            "thumbnails": {"avatar_width": 200},
        }
    )


@pytest.fixture
def make_user(user_factory):
    def make(name, rank=model.User.RANK_REGULAR, password="pass"):
        password_hash = auth.get_password_hash("salt", password)
        user = user_factory(
            name=name,
            rank=rank,
            password_salt="salt",
            password_hash=password_hash,
        )
        db.session.add(user)
        db.session.flush()
        return user

    return make


def _update(context_factory, user, target, **params):
    return api.user_api.update_user(
        context_factory(
            params={"version": target.version, **params}, user=user
        ),
        {"user_name": target.name},
    )


def test_own_password_needs_the_current_one(make_user, context_factory):
    ann = make_user("ann")
    with pytest.raises(errors.ValidationError, match="current password"):
        _update(context_factory, ann, ann, password="newpass")
    with pytest.raises(errors.ValidationError, match="current password"):
        _update(
            context_factory, ann, ann, password="newpass", currentPassword="no"
        )
    _update(
        context_factory, ann, ann, password="newpass", currentPassword="pass"
    )
    assert auth.is_valid_password(ann, "newpass")


def test_admin_changing_someone_else_needs_no_current_password(
    make_user, context_factory
):
    admin = make_user("admin", rank=model.User.RANK_ADMINISTRATOR)
    bob = make_user("bob")
    _update(context_factory, admin, bob, password="other")
    assert auth.is_valid_password(bob, "other")


def test_changing_own_email_needs_the_current_password(
    make_user, context_factory
):
    ann = make_user("ann")
    ann.email = "a@b.cd"
    with pytest.raises(errors.ValidationError):
        _update(context_factory, ann, ann, email="new@b.cd")
    _update(
        context_factory, ann, ann, email="new@b.cd", currentPassword="pass"
    )
    assert ann.email == "new@b.cd"
    # the same address again needs nothing
    _update(context_factory, ann, ann, email="new@b.cd")


def test_rename_needs_no_password(make_user, context_factory):
    ann = make_user("ann")
    _update(context_factory, ann, ann, name="Ann2")
    assert ann.name == "Ann2"


def test_delete_self_needs_password(make_user, context_factory):
    make_user("admin", rank=model.User.RANK_ADMINISTRATOR)
    ann = make_user("ann")
    with pytest.raises(errors.ValidationError, match="password is wrong"):
        api.user_api.delete_user(
            context_factory(params={"version": 1, "password": "x"}, user=ann),
            {"user_name": "ann"},
        )
    api.user_api.delete_user(
        context_factory(params={"version": 1, "password": "pass"}, user=ann),
        {"user_name": "ann"},
    )
    assert db.session.query(model.User).count() == 1


def test_the_only_administrator_cant_be_deleted_or_demoted(
    make_user, context_factory
):
    admin = make_user("admin", rank=model.User.RANK_ADMINISTRATOR)
    with pytest.raises(errors.ValidationError, match="only administrator"):
        api.user_api.delete_user(
            context_factory(
                params={"version": 1, "password": "pass"}, user=admin
            ),
            {"user_name": "admin"},
        )
    with pytest.raises(errors.ValidationError, match="only administrator"):
        _update(context_factory, admin, admin, rank="moderator")
    other = make_user("other", rank=model.User.RANK_ADMINISTRATOR)
    _update(context_factory, other, admin, rank="moderator")
    assert admin.rank == "moderator"


def test_rank_filter(make_user, context_factory):
    make_user("admin", rank=model.User.RANK_ADMINISTRATOR)
    ann = make_user("ann")
    result = api.user_api.get_users(
        context_factory(
            params={"query": "rank:administrator", "limit": 1}, user=ann
        )
    )
    assert result["total"] == 1
    assert result["results"][0]["name"] == "admin"
