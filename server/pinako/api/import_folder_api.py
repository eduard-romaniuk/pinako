from datetime import timedelta
from typing import Dict

from pinako import rest
from pinako.api.autotag_api import WORKER_TIMEOUT
from pinako.func import auth, autotag, import_folder, util


@rest.routes.get("/import-folder/?")
def get_import_folder(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """What the worker last saw in the import folder, plus job counts."""
    auth.verify_privilege(ctx.user, "jobs:list")
    now = util.utcnow()
    cfg = import_folder.get_config()
    worker = autotag.get_state("worker")
    state = autotag.get_state(import_folder.STATE_KEY)
    value = state.value if state else {}
    user = import_folder.get_import_user(cfg)
    return {
        "workerOnline": bool(
            worker and worker.update_time > now - WORKER_TIMEOUT
        ),
        # what the worker reported on its last look at the folder
        "enabled": bool(value.get("enabled", cfg["enabled"])),
        "path": value.get("path") or str(cfg["path"]),
        "error": value.get("error"),
        "lastScan": value.get("lastScan"),
        "settling": value.get("settling") or [],
        "settlingCount": value.get("settlingCount")
        or len(value.get("settling") or []),
        "counts": import_folder.get_counts(now - timedelta(days=1)),
        "settings": {
            "failedDir": str(cfg["failed_dir"]),
            "pollSeconds": cfg["poll_seconds"],
            "settleSeconds": cfg["settle_seconds"],
            "user": user.name if user else None,
            # the chosen user is gone or can't upload: the first admin adds
            "userFallback": bool(cfg.get("user"))
            and (
                user is None or user.name.lower() != str(cfg["user"]).lower()
            ),
            "similar": cfg["similar"],
            "autotag": bool(cfg["autotag"]),
            "saucenao": bool(cfg["saucenao"]) and autotag.saucenao_enabled(),
        },
    }


@rest.routes.post("/import-folder/scan/?")
def scan_import_folder(
    ctx: rest.Context, _params: Dict[str, str] = {}
) -> rest.Response:
    """Ask the worker to look at the folder now."""
    auth.verify_privilege(ctx.user, "jobs:manage")
    import_folder.request_scan()
    ctx.session.commit()
    return {}
