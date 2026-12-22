from typing import Any, Dict

from pinako import config, rest
from pinako.func import (
    autotag,
    items,
    maintenance,
    password_reset,
    updates,
    users,
    util,
)


def _get_public_config() -> Dict[str, Any]:
    return {
        "name": config.config["name"],
        "userNameRegex": config.config["user_name_regex"],
        "passwordRegex": config.config["password_regex"],
        "contactEmail": config.config["contact_email"],
        "canSendMails": password_reset.can_send_mails(),
        "passwordResetExpiry": password_reset.expiry_seconds(),
    }


@rest.routes.get("/info/?")
@rest.public
def get_info(ctx: rest.Context, _params: Dict[str, str] = {}) -> rest.Response:
    if not ctx.signed_in:
        # only what the sign-in page needs
        return {
            "registrationOpen": users.is_registration_open(),
            "firstAccount": users.get_user_count() == 0,
            "config": _get_public_config(),
        }
    return {
        # null for a development build
        "version": updates.get_version(),
        "itemCount": items.get_item_count(),
        # counted by the worker (see the Maintenance section)
        "diskUsage": maintenance.get_stored_total(),
        "serverTime": util.utcnow(),
        "config": {
            **_get_public_config(),
            "tagNameRegex": config.config["tag_name_regex"],
            "tagCategoryNameRegex": config.config["tag_category_name_regex"],
            "defaultUserRank": config.config["default_rank"],
            "trashDays": items.get_trash_days(),
            "thumbnailSize": int(config.config["thumbnails"]["item_size"]),
            "saucenaoEnabled": autotag.saucenao_enabled(),
            "privileges": util.snake_case_to_lower_camel_case_keys(
                config.config["privileges"]
            ),
        },
    }
