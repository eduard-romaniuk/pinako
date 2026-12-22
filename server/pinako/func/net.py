import json
import logging
import urllib.error
import urllib.parse
import urllib.request
from threading import Thread
from typing import Any, Dict, List, Optional

from pinako import config, errors

logger = logging.getLogger(__name__)
_dl_chunk_size = 2**15
# seconds a site or a webhook gets to answer, so a silent one can't hold a
# request for good
TIMEOUT = 30


class DownloadError(errors.ProcessingError):
    pass


class DownloadTooLargeError(DownloadError):
    pass


def download(
    url: str,
    referer: Optional[str] = None,
    user_agent: Optional[str] = None,
) -> bytes:
    assert url
    # urllib would also open file: and ftp: addresses
    if urllib.parse.urlsplit(url).scheme.lower() not in ("http", "https"):
        raise DownloadError(
            "Only http and https addresses can be downloaded.",
            extra_fields={"URL": url},
        )
    try:
        request = urllib.request.Request(url)
    except ValueError as ex:
        raise DownloadError(
            "Not a valid URL.", extra_fields={"URL": url}
        ) from ex
    user_agent = user_agent or config.config["user_agent"]
    if user_agent:
        request.add_header("User-Agent", user_agent)
    request.add_header("Referer", referer or url)

    chunks = []  # type: List[bytes]
    length_tally = 0
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as handle:
            while chunk := handle.read(_dl_chunk_size):
                length_tally += len(chunk)
                if length_tally > config.config["max_dl_filesize"]:
                    raise DownloadTooLargeError(
                        "Download target exceeds maximum. (%d)"
                        % (config.config["max_dl_filesize"]),
                        extra_fields={"URL": url},
                    )
                chunks.append(chunk)
    except urllib.error.HTTPError as ex:
        raise DownloadError(
            "Download target returned HTTP %d. (%s)" % (ex.code, ex.reason),
            extra_fields={"URL": url},
        ) from ex
    except (urllib.error.URLError, OSError, ValueError) as ex:
        reason = getattr(ex, "reason", None) or ex
        raise DownloadError(
            "Could not download the URL. (%s)" % reason,
            extra_fields={"URL": url},
        ) from ex

    return b"".join(chunks)


def item_to_webhooks(payload: Dict[str, Any]) -> List[Thread]:
    threads = [
        Thread(target=_item_to_webhook, args=(webhook, payload), daemon=False)
        for webhook in (config.config["webhooks"] or [])
    ]
    for thread in threads:
        thread.start()
    return threads


def _item_to_webhook(webhook: str, payload: Dict[str, Any]) -> int:
    req = urllib.request.Request(webhook)
    req.data = json.dumps(
        payload,
        default=lambda x: x.isoformat("T") + "Z",
    ).encode("utf-8")
    req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
            if not 200 <= res.status <= 299:
                logger.warning(
                    f"Webhook {webhook} returned {res.status} {res.reason}"
                )
            return res.status
    except (urllib.error.URLError, OSError, ValueError) as ex:
        logger.warning(f"Unable to call webhook {webhook}: {ex}")
        return 400
