import pytest

from pinako import api, db, errors, model, rest
from pinako.func import downloads


@pytest.fixture(autouse=True)
def inject_config(tmpdir, config_injector):
    config_injector(
        {
            "data_dir": str(tmpdir),
            "secret": "test",
            "privileges": {
                "items:list": model.User.RANK_REGULAR,
                "items:view": model.User.RANK_REGULAR,
            },
        }
    )


def test_export_by_ids(user_factory, item_factory, context_factory):
    db.session.add_all([item_factory(id=1), item_factory(id=2)])
    db.session.flush()
    result = api.download_api.create_zip_export(
        context_factory(
            params={"items": [2, 1, 2], "name": "Pick"},
            user=user_factory(rank=model.User.RANK_REGULAR),
        )
    )
    assert result["count"] == 2
    assert result["name"] == "Pick.zip"
    name, entries = downloads.get_export_entries(result["token"])
    assert [entry[1] for entry in entries] == ["pinako_2.dat", "pinako_1.dat"]


def test_export_by_query(user_factory, item_factory, context_factory):
    db.session.add_all([item_factory(id=1), item_factory(id=2)])
    db.session.flush()
    result = api.download_api.create_zip_export(
        context_factory(
            params={"query": "id:2"},
            user=user_factory(rank=model.User.RANK_REGULAR),
        )
    )
    assert result["count"] == 1
    assert result["name"] == "pinako.zip"


def test_export_over_limit(
    config_injector, user_factory, item_factory, context_factory
):
    db.session.add_all([item_factory(id=1), item_factory(id=2)])
    db.session.flush()
    config_injector(
        {
            "downloads": {"max_zip_items": 1},
            "privileges": {
                "items:list": model.User.RANK_REGULAR,
                "items:view": model.User.RANK_REGULAR,
            },
        }
    )
    with pytest.raises(downloads.ZipExportError):
        api.download_api.create_zip_export(
            context_factory(
                params={"query": ""},
                user=user_factory(rank=model.User.RANK_REGULAR),
            )
        )


def test_export_without_privileges(user_factory, context_factory):
    with pytest.raises(errors.AuthError):
        api.download_api.create_zip_export(
            context_factory(
                params={"items": [1]},
                user=user_factory(rank=model.User.RANK_RESTRICTED),
            )
        )


def test_download(user_factory, item_factory, context_factory):
    db.session.add(item_factory(id=1))
    db.session.flush()
    token = api.download_api.create_zip_export(
        context_factory(
            params={"items": [1], "name": "Café"},
            user=user_factory(rank=model.User.RANK_REGULAR),
        )
    )["token"]
    response = api.download_api.get_zip_export(
        context_factory(), {"token": token}
    )
    assert isinstance(response, rest.StreamResponse)
    headers = dict(response.headers())
    assert headers["content-type"] == "application/zip"
    assert headers["content-disposition"] == (
        "attachment; filename=\"Caf_.zip\"; filename*=UTF-8''Caf%C3%A9.zip"
    )
    # the item's file is missing on disk: an empty but valid zip
    assert b"".join(response.body).startswith(b"PK\x05\x06")
    assert getattr(api.download_api.get_zip_export, "accept_any") is True
