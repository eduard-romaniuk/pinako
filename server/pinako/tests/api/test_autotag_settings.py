from datetime import datetime
from unittest.mock import patch

import pytest

from pinako import api, config, db, errors, model
from pinako.func import autotag, server_settings
from pinako.worker import saucenao


@pytest.fixture(autouse=True)
def inject_config(config_injector):
    config_injector(
        {
            "tag_name_regex": r"^\S+$",
            "autotag": {
                "thresholds": {
                    "general": {"min": 0.35, "confirm": 0.6},
                    "character": {"min": 0.75, "confirm": 0.9},
                },
                "allow": [],
                "block": [],
                "aliases": {},
            },
            "saucenao": {
                "enabled": False,
                "api_key": "",
                "min_similarity": 80,
                "confirm_similarity": 90,
                "daily_limit": 100,
                "short_limit": 4,
                "short_window": 30,
            },
            "privileges": {
                "server_settings:edit": model.User.RANK_ADMINISTRATOR
            },
        }
    )


@pytest.fixture
def admin(user_factory):
    user = user_factory(rank=model.User.RANK_ADMINISTRATOR)
    db.session.add(user)
    db.session.flush()
    return user


def _save(context_factory, admin, **values):
    return api.server_settings_api.update_server_settings(
        context_factory(params=values, user=admin)
    )


def _refused(context_factory, admin, key, value):
    with pytest.raises(errors.InvalidParameterError) as ex:
        _save(context_factory, admin, **{key: value})
    return ex.value


def test_thresholds_apply_to_the_next_job(context_factory, admin):
    _save(
        context_factory,
        admin,
        **{
            "autotag.thresholds": {
                "general": {"min": 0.5, "confirm": 0.8},
                "character": {"min": 0.7, "confirm": 0.85},
            }
        },
    )
    assert autotag._thresholds(model.Tag.TYPE_GENERAL, None, "tagger") == (
        0.5,
        0.8,
    )


def test_thresholds_checked(context_factory, admin):
    good = {"min": 0.3, "confirm": 0.6}
    for bad in (
        {"general": {"min": 0.7, "confirm": 0.6}, "character": good},
        {"general": {"min": 1.2, "confirm": 1.3}, "character": good},
        {"general": {"min": 0.3}, "character": good},
        {"general": good},
    ):
        _refused(context_factory, admin, "autotag.thresholds", bad)
    error = _refused(
        context_factory,
        admin,
        "autotag.category_thresholds",
        {"Clothing": {"min": 0.6, "confirm": 0.5}},
    )
    assert "Clothing" in str(error)
    _save(
        context_factory,
        admin,
        **{
            "autotag.category_thresholds": {
                "Clothing": {"min": 0.4, "confirm": 0.7}
            }
        },
    )
    assert config.config["autotag"]["category_thresholds"] == {
        "Clothing": {"min": 0.4, "confirm": 0.7}
    }


def test_lists_and_aliases(context_factory, admin):
    _save(
        context_factory,
        admin,
        **{
            "autotag.block": ["simple_background", "Background", "Background"],
            "autotag.aliases": {
                "1girl": "solo_female",
                "From Side": "side_view",
            },
        },
    )
    assert config.config["autotag"]["block"] == [
        "simple_background",
        "Background",
    ]
    assert config.config["autotag"]["aliases"] == {
        "1girl": "solo_female",
        "from_side": "side_view",
    }
    _refused(context_factory, admin, "autotag.aliases", {"a": ""})
    _refused(context_factory, admin, "autotag.allow", "not a list")


def test_similarity_order(context_factory, admin):
    error = _refused(context_factory, admin, "saucenao.min_similarity", 95)
    assert error.extra_fields == {"key": "saucenao.confirm_similarity"}
    # both at once is fine
    _save(
        context_factory,
        admin,
        **{"saucenao.min_similarity": 95, "saucenao.confirm_similarity": 97},
    )
    assert config.config["saucenao"]["min_similarity"] == 95
    _refused(context_factory, admin, "saucenao.daily_limit", 0)
    _refused(context_factory, admin, "saucenao.min_similarity", 120)


def test_new_key_is_tested(context_factory, admin):
    reply = {
        "header": {"status": 0, "long_remaining": 87, "long_limit": 100},
        "results": [],
    }
    with patch.object(saucenao, "search", return_value=reply) as search:
        result = _save(
            context_factory,
            admin,
            **{"saucenao.api_key": "good", "saucenao.enabled": True},
        )
    assert search.call_args[0][0] == {"api_key": "good"}
    assert result["settings"]["saucenao.api_key"]["value"] == {"set": True}
    assert autotag.saucenao_enabled()
    status = api.autotag_api._saucenao_status(datetime.utcnow())
    assert status["keyCheck"]["dailyRemaining"] == 87
    # the test search counts against the quota
    assert status["dailyUsed"] == 13


def test_refused_key_is_not_saved(context_factory, admin):
    with patch.object(
        saucenao,
        "search",
        side_effect=saucenao.LookupError_(
            "SauceNAO refused the API key.", retry=False
        ),
    ):
        error = _refused(context_factory, admin, "saucenao.api_key", "bad")
    assert "refused" in str(error)
    assert config.config["saucenao"]["api_key"] == ""
    with patch.object(
        saucenao,
        "search",
        return_value={"header": {"status": -1, "message": "Invalid key"}},
    ):
        error = _refused(context_factory, admin, "saucenao.api_key", "bad")
    assert "Invalid key" in str(error)


def test_removing_the_key_needs_no_test(context_factory, admin):
    with patch.object(saucenao, "search") as search:
        _save(context_factory, admin, **{"saucenao.api_key": ""})
    assert not search.called


def test_quota_reads_limits_fresh(context_factory, admin):
    quota = saucenao.Quota()
    now = datetime(2026, 1, 1, 12)
    for i in range(2):
        quota.record(now.replace(second=i))
    assert quota.next_allowed(now.replace(second=5)) == (None, "")
    _save(context_factory, admin, **{"saucenao.short_limit": 2})
    until, reason = quota.next_allowed(now.replace(second=5))
    assert reason == "rate limit"


def test_no_category_map_setting():
    assert "autotag.category_map" not in server_settings.get_registry()
