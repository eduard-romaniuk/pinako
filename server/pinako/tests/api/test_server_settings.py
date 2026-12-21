from datetime import datetime

import pytest

from pinako import api, config, db, errors, model
from pinako.func import server_settings


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "name": "Pinako",
            "contact_email": None,
            "allow_broken_uploads": False,
            "webhooks": ["https://file.example/hook"],
            "privileges": {
                "server_settings:edit": model.User.RANK_ADMINISTRATOR
            },
        }
    )


def _admin(user_factory):
    user = user_factory(rank=model.User.RANK_ADMINISTRATOR)
    db.session.add(user)
    db.session.flush()
    return user


def test_get_returns_config_values_when_nothing_changed(
    user_factory, context_factory
):
    result = api.server_settings_api.get_server_settings(
        context_factory(user=_admin(user_factory))
    )
    name = result["settings"]["name"]
    assert name["value"] == "Pinako"
    assert name["configValue"] == "Pinako"
    assert name["changed"] is False
    assert name["updatedBy"] is None


def test_app_value_wins_over_config_file(user_factory, context_factory):
    admin = _admin(user_factory)
    result = api.server_settings_api.update_server_settings(
        context_factory(
            params={"name": "  My library ", "webhooks": []}, user=admin
        )
    )
    assert config.config["name"] == "My library"
    assert config.config["webhooks"] == []
    assert config.file_config["name"] == "Pinako"
    name = result["settings"]["name"]
    assert name["value"] == "My library"
    assert name["configValue"] == "Pinako"
    assert name["changed"] is True
    assert name["updatedBy"] == admin.name
    assert name["updateTime"] is not None


def test_null_resets_to_config_file(user_factory, context_factory):
    admin = _admin(user_factory)
    server_settings.update({"name": "Other"}, admin)
    server_settings.reload()
    assert config.config["name"] == "Other"
    result = api.server_settings_api.update_server_settings(
        context_factory(params={"name": None}, user=admin)
    )
    assert config.config["name"] == "Pinako"
    assert result["settings"]["name"]["changed"] is False
    assert db.session.query(model.ServerSetting).count() == 0


def test_validation_saves_nothing(user_factory, context_factory):
    admin = _admin(user_factory)
    with pytest.raises(errors.InvalidParameterError) as ex:
        api.server_settings_api.update_server_settings(
            context_factory(
                params={"name": "Fine", "contact_email": "eduard@"},
                user=admin,
            )
        )
    assert ex.value.extra_fields == {"key": "contact_email"}
    assert "full email" in str(ex.value)
    assert db.session.query(model.ServerSetting).count() == 0


@pytest.mark.parametrize(
    "params",
    [
        {"secret": "x"},
        {"privileges": {}},
        {"webhooks": ["ftp://x"]},
        {"webhooks": "https://x"},
        {"allow_broken_uploads": "yes"},
        {"name": ""},
    ],
)
def test_refuses_bad_and_config_only_keys(
    user_factory, context_factory, params
):
    with pytest.raises(errors.InvalidParameterError):
        api.server_settings_api.update_server_settings(
            context_factory(params=params, user=_admin(user_factory))
        )


def test_needs_privilege(user_factory, context_factory):
    user = user_factory(rank=model.User.RANK_MODERATOR)
    with pytest.raises(errors.AuthError):
        api.server_settings_api.get_server_settings(context_factory(user=user))
    with pytest.raises(errors.AuthError):
        api.server_settings_api.update_server_settings(
            context_factory(params={"name": "x"}, user=user)
        )


def test_secrets_are_never_returned(user_factory, monkeypatch):
    monkeypatch.setitem(
        server_settings._registry,
        "test.key",
        server_settings.Setting(
            "test.key", server_settings.secret_text, secret=True
        ),
    )
    server_settings.update({"test.key": "hunter2"}, _admin(user_factory))
    server_settings.reload()
    assert config.config["test"]["key"] == "hunter2"
    out = server_settings.serialize_all()["test.key"]
    assert out["value"] == {"set": True}
    assert out["configValue"] == {"set": False}
    assert "hunter2" not in repr(out)


def test_sync_reloads_after_another_process_wrote(user_factory):
    server_settings.reload()
    # another process writes and bumps the version
    db.session.add(_row("name", "From worker"))
    server_settings._bump_version()
    db.session.flush()
    assert config.config["name"] == "Pinako"
    server_settings.sync()
    assert config.config["name"] == "From worker"


def _row(key, value):
    return model.ServerSetting(
        key=key, value=value, update_time=datetime(2026, 1, 1)
    )


def test_reset_one_or_all(user_factory):
    admin = _admin(user_factory)
    server_settings.update({"name": "A", "contact_email": "a@b.cd"}, admin)
    assert server_settings.reset("name") == 1
    server_settings.reload()
    assert config.config["name"] == "Pinako"
    assert config.config["contact_email"] == "a@b.cd"
    assert server_settings.reset() == 1
    server_settings.reload()
    assert config.config["contact_email"] is None


def test_overlay_replaces_whole_value_at_nested_key():
    config.file_config = {"a": {"b": {"x": 1, "y": 2}, "c": 3}}
    config.apply_overlay({"a.b": {"x": 5}})
    assert config.config == {"a": {"b": {"x": 5}, "c": 3}}
    assert config.file_config == {"a": {"b": {"x": 1, "y": 2}, "c": 3}}
