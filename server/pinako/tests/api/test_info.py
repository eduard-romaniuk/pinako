from datetime import datetime

from pinako import api, db, model
from pinako.func import autotag


def test_info_api(
    tmpdir,
    config_injector,
    context_factory,
    item_factory,
    user_factory,
    fake_datetime,
    monkeypatch,
):
    monkeypatch.setenv("APP_VERSION", "1.2.0")
    directory = tmpdir.mkdir("data")
    auth_user = user_factory(rank=model.User.RANK_REGULAR)
    config_injector(
        {
            "name": "test installation",
            "domain": "http://example.com",
            "contact_email": "test@example.com",
            "data_dir": str(directory),
            "user_name_regex": "1",
            "password_regex": "2",
            "tag_name_regex": "3",
            "tag_category_name_regex": "4",
            "default_rank": "5",
            "privileges": {
                "test_key1": "test_value1",
                "test_key2": "test_value2",
            },
            "smtp": {
                "host": "example.com",
            },
            "thumbnails": {"item_size": 600},
        }
    )
    db.session.add_all([item_factory(), item_factory()])
    db.session.flush()

    expected_config_key = {
        "name": "test installation",
        "contactEmail": "test@example.com",
        "userNameRegex": "1",
        "passwordRegex": "2",
        "tagNameRegex": "3",
        "tagCategoryNameRegex": "4",
        "defaultUserRank": "5",
        "privileges": {
            "testKey1": "test_value1",
            "testKey2": "test_value2",
        },
        "canSendMails": True,
        "passwordResetExpiry": 3600,
        "trashDays": 30,
        "thumbnailSize": 600,
        "saucenaoEnabled": False,
    }

    with fake_datetime("2016-01-01 13:00"):
        assert api.info_api.get_info(context_factory(user=auth_user)) == {
            "version": "1.2.0",
            "itemCount": 2,
            "diskUsage": None,  # not counted yet
            "serverTime": datetime(2016, 1, 1, 13, 0),
            "config": expected_config_key,
        }
    # the worker's count
    autotag.set_state("disk_usage", {"total": 6})
    with fake_datetime("2016-01-03 13:01"):
        assert api.info_api.get_info(context_factory(user=auth_user)) == {
            "version": "1.2.0",
            "itemCount": 2,
            "diskUsage": 6,
            "serverTime": datetime(2016, 1, 3, 13, 1),
            "config": expected_config_key,
        }


def test_info_signed_out(config_injector, context_factory, user_factory):
    config = {
        "name": "test installation",
        "contact_email": "test@example.com",
        "user_name_regex": "1",
        "password_regex": "2",
        "privileges": {"items:list": "regular"},
        "smtp": {"host": ""},
        "registration": False,
    }
    config_injector(config)
    expected = {
        "registrationOpen": True,
        "firstAccount": True,
        "config": {
            "name": "test installation",
            "contactEmail": "test@example.com",
            "userNameRegex": "1",
            "passwordRegex": "2",
            "canSendMails": False,
            "passwordResetExpiry": 3600,
        },
    }
    assert api.info_api.get_info(context_factory()) == expected

    db.session.add(user_factory())
    db.session.flush()
    expected.update(registrationOpen=False, firstAccount=False)
    assert api.info_api.get_info(context_factory()) == expected

    config_injector({**config, "registration": True})
    expected.update(registrationOpen=True)
    assert api.info_api.get_info(context_factory()) == expected
