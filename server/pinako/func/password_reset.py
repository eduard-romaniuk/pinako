"""Forgot password: a signed link by email, then the person picks a new
password.

The token needs no table: `<name>.<expiry>.<signature>`, the signature an
HMAC of the name, the expiry, the password salt and the email with the
server secret. A new password (new salt) or a changed email voids every
open link, so each works once.
"""

import hashlib
import hmac
import logging
import time
from datetime import timedelta
from typing import Optional

from pinako import config, db, errors, model
from pinako.func import mailer, user_tokens, users, util, versions

logger = logging.getLogger(__name__)

MAIL_EVERY = timedelta(minutes=1)
MAIL_SUBJECT = "Reset your {name} password"
MAIL_BODY = (
    "Someone asked to reset the password of {user} on {name}.\n"
    "\n"
    "Set a new password here:\n"
    "{url}\n"
    "\n"
    "The link works once, until {expiry} UTC.\n"
    "\n"
    "If you didn't ask for this, ignore this email."
)


class MailOffError(errors.ValidationError):
    pass


class MailFailedError(errors.ThirdPartyError):
    pass


class InvalidResetTokenError(errors.ValidationError):
    pass


def can_send_mails() -> bool:
    """Reset links need a mail server and the site's own address: the link
    is never built from what a request claims the address is."""
    return bool(
        (config.config.get("smtp") or {}).get("host")
        and config.config.get("domain")
    )


def expiry_seconds() -> int:
    return int(config.config.get("password_reset_expiry") or 3600)


def _signature(user: model.User, expiry: int) -> str:
    message = "\n".join(
        [user.name, str(expiry), user.password_salt or "", user.email or ""]
    )
    return hmac.new(
        config.config["secret"].encode("utf8"),
        message.encode("utf8"),
        hashlib.sha256,
    ).hexdigest()[:40]


def make_token(user: model.User, now: Optional[float] = None) -> str:
    expiry = int(now if now is not None else time.time()) + expiry_seconds()
    return "%s.%d.%s" % (user.name, expiry, _signature(user, expiry))


def check_token(token: str, now: Optional[float] = None) -> model.User:
    """The account a link is for; expired, used or broken links fail."""
    expired = InvalidResetTokenError("This link has expired.")
    try:
        name, expiry_text, signature = token.rsplit(".", 2)
        expiry = int(expiry_text)
    except (AttributeError, ValueError) as ex:
        raise expired from ex
    if expiry < (now if now is not None else time.time()):
        raise expired
    user = users.try_get_user_by_name(name)
    if not user or not hmac.compare_digest(
        signature, _signature(user, expiry)
    ):
        raise expired
    return user


def _base_url() -> str:
    return config.config["domain"].rstrip("/")


def request_reset(name_or_email: str) -> None:
    """Mail a link when the account exists, has an email and wasn't mailed
    in the last minute. Says nothing either way, so the page doesn't show
    which accounts exist."""
    if not can_send_mails():
        raise MailOffError(
            "This library can't send emails, so passwords are reset by an "
            "administrator."
        )
    user = users.try_get_user_by_name_or_email((name_or_email or "").strip())
    if not user or not user.email:
        return
    now = util.utcnow()
    if user.last_reset_mail_time and user.last_reset_mail_time > (
        now - MAIL_EVERY
    ):
        return
    token = make_token(user)
    expiry = now + timedelta(seconds=expiry_seconds())
    name = config.config["name"]
    try:
        mailer.send_mail(
            config.config["smtp"]["from"],
            user.email,
            MAIL_SUBJECT.format(name=name),
            MAIL_BODY.format(
                user=user.name,
                name=name,
                url="%s/reset-password/%s" % (_base_url(), token),
                expiry=expiry.strftime("%Y-%m-%d %H:%M"),
            ),
        )
    except Exception as ex:  # noqa: BLE001
        logger.exception("Can't send the password reset email")
        raise MailFailedError(
            "The email couldn't be sent. Try again later or ask your "
            "administrator."
        ) from ex
    user.last_reset_mail_time = now


def finish_reset(token: str, password: str) -> model.User:
    """Set the password the person typed and end all their sign-ins."""
    user = check_token(token)
    users.update_user_password(user, password)
    versions.bump_version(user)
    db.session.flush()
    user_tokens.delete_other_tokens(user)
    return user
