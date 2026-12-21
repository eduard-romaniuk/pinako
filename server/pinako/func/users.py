import re
from typing import Any, Callable, Dict, List, Optional, Union

import sqlalchemy as sa

from pinako import config, db, errors, model, rest
from pinako.func import auth, files, images, serialization, util


class UserNotFoundError(errors.NotFoundError):
    pass


class UserAlreadyExistsError(errors.ValidationError):
    pass


class InvalidUserNameError(errors.ValidationError):
    pass


class InvalidEmailError(errors.ValidationError):
    pass


class InvalidPasswordError(errors.ValidationError):
    pass


class InvalidRankError(errors.ValidationError):
    pass


class InvalidAvatarError(errors.ValidationError):
    pass


def get_avatar_path(user_name: str) -> str:
    return "avatars/" + user_name.lower() + ".png"


def get_avatar_url(user: model.User) -> str:
    assert user
    if user.avatar_style == user.AVATAR_GRAVATAR:
        if not user.email and not user.name:
            return ""
        return "https://gravatar.com/avatar/%s?d=retro&s=%d" % (
            util.get_md5((user.email or user.name).lower()),
            config.config["thumbnails"]["avatar_width"],
        )
    if not user.name:
        return ""
    return files.get_url(get_avatar_path(user.name))


def get_email(
    user: model.User, auth_user: model.User, force_show_email: bool
) -> Union[bool, str]:
    assert user
    assert auth_user
    if (
        not force_show_email
        and auth_user.user_id != user.user_id
        and not auth.has_privilege(auth_user, "users:edit:any:email")
    ):
        return False
    return user.email


class UserSerializer(serialization.BaseSerializer):
    def __init__(
        self,
        user: model.User,
        auth_user: model.User,
        force_show_email: bool = False,
    ) -> None:
        self.user = user
        self.auth_user = auth_user
        self.force_show_email = force_show_email

    def _serializers(self) -> Dict[str, Callable[[], Any]]:
        return {
            "name": self.serialize_name,
            "creationTime": self.serialize_creation_time,
            "lastLoginTime": self.serialize_last_login_time,
            "version": self.serialize_version,
            "rank": self.serialize_rank,
            "avatarStyle": self.serialize_avatar_style,
            "avatarUrl": self.serialize_avatar_url,
            "uploadedItemCount": self.serialize_uploaded_item_count,
            "email": self.serialize_email,
        }

    def serialize_name(self) -> Any:
        return self.user.name

    def serialize_creation_time(self) -> Any:
        return self.user.creation_time

    def serialize_last_login_time(self) -> Any:
        return self.user.last_login_time

    def serialize_version(self) -> Any:
        return self.user.version

    def serialize_rank(self) -> Any:
        return self.user.rank

    def serialize_avatar_style(self) -> Any:
        return self.user.avatar_style

    def serialize_avatar_url(self) -> Any:
        return get_avatar_url(self.user)

    def serialize_uploaded_item_count(self) -> Any:
        return self.user.item_count

    def serialize_email(self) -> Any:
        return get_email(self.user, self.auth_user, self.force_show_email)


def serialize_user(
    user: Optional[model.User],
    auth_user: model.User,
    options: List[str] = [],
    force_show_email: bool = False,
) -> Optional[rest.Response]:
    if not user:
        return None
    return UserSerializer(user, auth_user, force_show_email).serialize(options)


def serialize_micro_user(
    user: Optional[model.User], auth_user: model.User
) -> Optional[rest.Response]:
    return serialize_user(
        user, auth_user=auth_user, options=["name", "avatarUrl"]
    )


def get_user_count() -> int:
    return db.session.query(model.User).count()


def is_registration_open() -> bool:
    """The first account can always be made; it becomes the administrator."""
    return get_user_count() == 0 or bool(config.config.get("registration"))


def try_get_user_by_name(name: str) -> Optional[model.User]:
    return (
        db.session.query(model.User)
        .filter(sa.func.lower(model.User.name) == sa.func.lower(name))
        .one_or_none()
    )


def get_user_by_name(name: str) -> model.User:
    user = try_get_user_by_name(name)
    if not user:
        raise UserNotFoundError("User %r not found." % name)
    return user


def try_get_user_by_name_or_email(name_or_email: str) -> Optional[model.User]:
    return (
        db.session.query(model.User)
        .filter(
            (sa.func.lower(model.User.name) == sa.func.lower(name_or_email))
            | (sa.func.lower(model.User.email) == sa.func.lower(name_or_email))
        )
        .one_or_none()
    )


def get_user_by_name_or_email(name_or_email: str) -> model.User:
    user = try_get_user_by_name_or_email(name_or_email)
    if not user:
        raise UserNotFoundError("User %r not found." % name_or_email)
    return user


def create_user(name: str, password: str, email: str) -> model.User:
    user = model.User()
    update_user_name(user, name)
    update_user_password(user, password)
    update_user_email(user, email)
    if get_user_count() > 0:
        user.rank = util.flip(auth.RANK_MAP)[config.config["default_rank"]]
    else:
        user.rank = model.User.RANK_ADMINISTRATOR
    user.creation_time = util.utcnow()
    user.avatar_style = model.User.AVATAR_GRAVATAR
    return user


def update_user_name(user: model.User, name: str) -> None:
    assert user
    if not name:
        raise InvalidUserNameError("Name cannot be empty.")
    if util.value_exceeds_column_size(name, model.User.name):
        raise InvalidUserNameError("User name is too long.")
    name = name.strip()
    name_regex = config.config["user_name_regex"]
    if not re.fullmatch(name_regex, name):
        raise InvalidUserNameError(
            "User name %r must satisfy regex %r." % (name, name_regex)
        )
    other_user = try_get_user_by_name(name)
    if other_user and other_user.user_id != user.user_id:
        raise UserAlreadyExistsError("User %r already exists." % name)
    if user.name and files.has(get_avatar_path(user.name)):
        files.move(get_avatar_path(user.name), get_avatar_path(name))
    user.name = name


def update_user_password(user: model.User, password: str) -> None:
    assert user
    if not password:
        raise InvalidPasswordError("Password cannot be empty.")
    password_regex = config.config["password_regex"]
    if not re.fullmatch(password_regex, password):
        raise InvalidPasswordError(
            "Password must satisfy regex %r." % password_regex
        )
    user.password_salt = auth.create_salt()
    user.password_hash = auth.get_password_hash(user.password_salt, password)


def update_user_email(user: model.User, email: str) -> None:
    assert user
    email = email.strip()
    if util.value_exceeds_column_size(email, model.User.email):
        raise InvalidEmailError("Email is too long.")
    if not util.is_valid_email(email):
        raise InvalidEmailError("E-mail is invalid.")
    user.email = email or None


def is_last_administrator(user: model.User) -> bool:
    """The only administrator, whom the library can't lose."""
    if user.rank != model.User.RANK_ADMINISTRATOR:
        return False
    others = db.session.query(model.User).filter(
        model.User.rank == model.User.RANK_ADMINISTRATOR
    )
    if user.user_id is not None:
        others = others.filter(model.User.user_id != user.user_id)
    return others.count() == 0


def verify_not_last_administrator(user: model.User, own: bool) -> None:
    if is_last_administrator(user):
        raise errors.ValidationError(
            "You are the only administrator. Make someone else an "
            "administrator first."
            if own
            else "%s is the only administrator. Make someone else an "
            "administrator first." % user.name
        )


def verify_rank_not_above(user: model.User, auth_user: model.User) -> None:
    """Nobody manages someone ranked above them."""
    all_ranks = list(auth.RANK_MAP.values())
    if user.rank in all_ranks and auth_user.rank in all_ranks:
        if all_ranks.index(user.rank) > all_ranks.index(auth_user.rank):
            raise errors.AuthError(
                "%s is ranked above you, so you can't change that." % user.name
            )


def verify_password(user: model.User, password: Optional[str]) -> None:
    """For changes that need the person to prove it's them."""
    if not password or not auth.is_valid_password(user, password):
        raise errors.ValidationError("Your current password is wrong.")


def update_user_rank(
    user: model.User, rank: str, auth_user: model.User
) -> None:
    assert user
    if not rank:
        raise InvalidRankError("Rank cannot be empty.")
    rank = util.flip(auth.RANK_MAP).get(rank.strip(), None)
    all_ranks = list(auth.RANK_MAP.values())
    if not rank:
        raise InvalidRankError("Rank can be either of %r." % all_ranks)
    if rank == model.User.RANK_NOBODY:
        raise InvalidRankError("Rank %r cannot be used." % auth.RANK_MAP[rank])
    if all_ranks.index(auth_user.rank) < all_ranks.index(rank):
        raise errors.AuthError("Trying to set higher rank than your own.")
    if rank != user.rank:
        verify_not_last_administrator(
            user, own=auth_user.user_id == user.user_id
        )
    user.rank = rank


def update_user_avatar(
    user: model.User, avatar_style: str, avatar_content: Optional[bytes] = None
) -> None:
    assert user
    if avatar_style == "gravatar":
        user.avatar_style = user.AVATAR_GRAVATAR
    elif avatar_style == "manual":
        user.avatar_style = user.AVATAR_MANUAL
        avatar_path = "avatars/" + user.name.lower() + ".png"
        if not avatar_content:
            if files.has(avatar_path):
                return
            raise InvalidAvatarError("Avatar content missing.")
        image = images.Image(avatar_content)
        image.resize_fill(
            int(config.config["thumbnails"]["avatar_width"]),
            int(config.config["thumbnails"]["avatar_height"]),
        )
        files.save(avatar_path, image.to_png())
    else:
        raise InvalidAvatarError(
            "Avatar style %r is invalid. Valid avatar styles: %r."
            % (avatar_style, ["gravatar", "manual"])
        )


def bump_user_login_time(user: model.User) -> None:
    assert user
    user.last_login_time = util.utcnow()
