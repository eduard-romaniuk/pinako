import secrets
import uuid
from collections import OrderedDict
from typing import Optional

from nacl import pwhash
from nacl.exceptions import InvalidkeyError

from pinako import config, errors, model
from pinako.func import util

RANK_MAP = OrderedDict(
    [
        (model.User.RANK_STATS, "stats"),
        (model.User.RANK_RESTRICTED, "restricted"),
        (model.User.RANK_REGULAR, "regular"),
        (model.User.RANK_POWER, "power"),
        (model.User.RANK_MODERATOR, "moderator"),
        (model.User.RANK_ADMINISTRATOR, "administrator"),
        (model.User.RANK_NOBODY, "nobody"),
    ]
)


def get_password_hash(salt: str, password: str) -> str:
    """The argon2id hash of a password, keyed with the server's secret."""
    return pwhash.argon2id.str(
        (config.config["secret"] + salt + password).encode("utf8")
    ).decode("utf8")


def create_salt() -> str:
    return secrets.token_hex(16)


def is_valid_password(user: model.User, password: str) -> bool:
    assert user
    try:
        return pwhash.verify(
            user.password_hash.encode("utf8"),
            (config.config["secret"] + user.password_salt + password).encode(
                "utf8"
            ),
        )
    except (InvalidkeyError, ValueError):
        return False


def is_valid_token(user_token: Optional[model.UserToken]) -> bool:
    """
    Token must be enabled and if it has an expiration, it must be
    greater than now.
    """
    if user_token is None:
        return False
    if not user_token.enabled:
        return False
    if (
        user_token.expiration_time is not None
        and user_token.expiration_time < util.utcnow()
    ):
        return False
    return True


def has_privilege(user: model.User, privilege_name: str) -> bool:
    assert user
    all_ranks = list(RANK_MAP.keys())
    assert privilege_name in config.config["privileges"]
    assert user.rank in all_ranks
    minimal_rank = util.flip(RANK_MAP)[
        config.config["privileges"][privilege_name]
    ]
    good_ranks = all_ranks[all_ranks.index(minimal_rank) :]
    return user.rank in good_ranks


def verify_privilege(user: model.User, privilege_name: str) -> None:
    assert user
    if not has_privilege(user, privilege_name):
        raise errors.AuthError("Insufficient privileges to do this.")


def generate_authorization_token() -> str:
    return uuid.uuid4().__str__()
