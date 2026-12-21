import copy
import logging
import os
from typing import Any, Dict

import yaml

from pinako import errors

logger = logging.getLogger(__name__)


def _merge(left: Dict, right: Dict) -> Dict:
    for key in right:
        if key in left:
            if isinstance(left[key], dict) and isinstance(right[key], dict):
                _merge(left[key], right[key])
            elif left[key] != right[key]:
                left[key] = right[key]
        else:
            left[key] = right[key]
    return left


def _container_config() -> Dict:
    if "TEST_ENVIRONMENT" not in os.environ:
        for key in ["POSTGRES_USER", "POSTGRES_PASSWORD", "POSTGRES_HOST"]:
            if key not in os.environ:
                raise errors.ConfigError(
                    f'Environment variable "{key}" not set'
                )
    return {
        "debug": True,
        "show_sql": int(os.getenv("LOG_SQL", 0)),
        "data_dir": "/data/",
        "database": "postgresql://%(user)s:%(pass)s@%(host)s:%(port)d/%(db)s"
        % {
            "user": os.getenv("POSTGRES_USER"),
            "pass": os.getenv("POSTGRES_PASSWORD"),
            "host": os.getenv("POSTGRES_HOST"),
            "port": int(os.getenv("POSTGRES_PORT", 5432)),
            "db": os.getenv("POSTGRES_DB", os.getenv("POSTGRES_USER")),
        },
    }


def _file_config(filename: str) -> Dict:
    with open(filename) as handle:
        return yaml.load(handle.read(), Loader=yaml.SafeLoader) or {}


def _running_inside_container() -> bool:
    env = os.environ.keys()
    return (
        os.path.exists("/.dockerenv")
        or "KUBERNETES_SERVICE_HOST" in env
        or "container" in env  # set by lxc/podman
    )


def _read_config() -> Dict:
    ret = _file_config("config.yaml.dist")
    if os.path.isfile("config.yaml"):
        ret = _merge(ret, _file_config("config.yaml"))
    elif os.path.isdir("config.yaml"):
        logger.warning(
            "'config.yaml' should be a file, not a directory, skipping"
        )
    if _running_inside_container():
        ret = _merge(ret, _container_config())
    return ret


# The config files (config.yaml.dist + config.yaml + container values).
file_config = _read_config()
# What the app uses: the files plus the values admins changed in Settings
# (see func/server_settings.py), which win key by key.
config = copy.deepcopy(file_config)


def get_path(source: Dict, key: str) -> Any:
    """Value at a dotted key path, e.g. "autotag.thresholds", or None."""
    node = source  # type: Any
    for part in key.split("."):
        if not isinstance(node, dict) or part not in node:
            return None
        node = node[part]
    return node


def apply_overlay(values: Dict[str, Any]) -> None:
    """Rebuild `config` as the file config with these key paths replaced.

    An app value replaces the whole value at its key, with no deep merge.
    """
    global config
    merged = copy.deepcopy(file_config)
    for key, value in values.items():
        node = merged
        parts = key.split(".")
        for part in parts[:-1]:
            if not isinstance(node.get(part), dict):
                node[part] = {}
            node = node[part]
        node[parts[-1]] = copy.deepcopy(value)
    config = merged


# what config.yaml.dist ships; passwords and reset links are keyed with it
DEFAULT_SECRET = "change"


def verify_secret() -> None:
    """Refuse to run with the secret everyone can read in the repository."""
    if "TEST_ENVIRONMENT" in os.environ:
        return
    if not config["secret"] or config["secret"] == DEFAULT_SECRET:
        raise errors.ConfigError(
            "Set 'secret' in config.yaml to a long random string before "
            "the first start (see doc/INSTALL.md); it is still the default."
        )
