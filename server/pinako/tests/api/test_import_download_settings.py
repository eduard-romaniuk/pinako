from datetime import datetime, timedelta

import pytest

from pinako import api, config, db, errors, model
from pinako.func import import_folder, items, server_settings


@pytest.fixture(autouse=True)
def inject_config(config_injector, tmpdir):
    config_injector(
        {
            "secret": "x",
            "data_dir": str(tmpdir),
            "delete_source_files": False,
            "trash_days": 30,
            "webhooks": [],
            "import_folder": {"enabled": True, "path": "/import", "user": ""},
            "gallery_dl": {"auto_update": "weekly", "skip_tags": ["tagme"]},
            "downloads": {"name_format": "{artist}_{character}_{id}"},
            "privileges": {
                "server_settings:edit": model.User.RANK_ADMINISTRATOR,
                "uploads:create": model.User.RANK_REGULAR,
            },
        }
    )


@pytest.fixture
def admin(user_factory):
    user = user_factory(name="boss", rank=model.User.RANK_ADMINISTRATOR)
    db.session.add(user)
    db.session.flush()
    return user


def _save(admin, **values):
    server_settings.update(values, admin)
    server_settings.reload()


def test_nested_keys_keep_their_neighbours(admin):
    _save(admin, **{"import_folder.enabled": False})
    assert config.config["import_folder"] == {
        "enabled": False,
        "path": "/import",
        "user": "",
    }
    assert import_folder.get_config()["enabled"] is False


def test_skip_tags_are_cleaned_and_replace_the_list(admin):
    _save(admin, **{"gallery_dl.skip_tags": [" Bad ID ", "bad_id", "x*"]})
    assert config.config["gallery_dl"]["skip_tags"] == ["bad_id", "x*"]


@pytest.mark.parametrize(
    "fmt,message",
    [
        ("{artist}/{title}", "{title} isn't a known part. / can't be"),
        ("{artist", "Braces"),
        ("{id:>5}", "{id} isn't a known part"),
    ],
)
def test_name_format_is_checked(admin, fmt, message):
    with pytest.raises(errors.ValidationError, match=message.split(".")[0]):
        _save(admin, **{"downloads.name_format": fmt})


def test_name_format_preview(admin, item_factory, context_factory):
    item = item_factory()
    db.session.add(item)
    db.session.flush()
    result = api.server_settings_api.preview_download_name(
        context_factory(params={"format": "img_{id}"}, user=admin)
    )
    assert result["results"] == [
        {"id": item.item_id, "name": "img_%d.dat" % item.item_id}
    ]


@pytest.mark.parametrize("value", [0, 366, 2.5, "7"])
def test_trash_days_range(admin, value):
    with pytest.raises(errors.ValidationError):
        _save(admin, trash_days=value)


def test_shorter_trash_period_counts_and_purges(
    admin, item_factory, context_factory
):
    old = item_factory()
    new = item_factory()
    old.trashed_time = datetime.utcnow() - timedelta(days=10)
    new.trashed_time = datetime.utcnow() - timedelta(days=1)
    db.session.add_all([old, new])
    db.session.flush()
    result = api.server_settings_api.preview_trash_days(
        context_factory(params={"days": "7"}, user=admin)
    )
    assert result == {"count": 1}
    _save(admin, trash_days=7)
    assert items.get_trash_days() == 7
    assert items.purge_trash() == 1


def test_import_user_must_exist(admin, user_factory):
    with pytest.raises(errors.ValidationError, match="no user named"):
        _save(admin, **{"import_folder.user": "ghost"})
    _save(admin, **{"import_folder.user": "BOSS"})
    assert config.config["import_folder"]["user"] == "boss"


def test_import_user_who_cant_upload_falls_back(admin, user_factory):
    guest = user_factory(name="guest", rank=model.User.RANK_RESTRICTED)
    db.session.add(guest)
    db.session.flush()
    _save(admin, **{"import_folder.user": "guest"})
    assert import_folder.get_import_user(import_folder.get_config()) == admin
