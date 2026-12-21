import pytest

from pinako import config, errors


@pytest.mark.parametrize("secret", ["change", "", None])
def test_default_secret_stops_the_server(config_injector, monkeypatch, secret):
    monkeypatch.delenv("TEST_ENVIRONMENT", raising=False)
    config_injector({"secret": secret})
    with pytest.raises(errors.ConfigError):
        config.verify_secret()


def test_own_secret_starts(config_injector, monkeypatch):
    monkeypatch.delenv("TEST_ENVIRONMENT", raising=False)
    config_injector({"secret": "0f3a9c5e7d"})
    config.verify_secret()
