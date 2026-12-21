"""HTTP helpers for the worker."""

import socket
import time
import urllib.error
import urllib.request
from typing import Any

# Docker's resolver can fail the first lookup after a quiet spell, so a
# failed name lookup is tried again a few times before it counts as an error
DNS_RETRY_DELAYS = (1, 3, 5)


def _is_dns_error(ex: Exception) -> bool:
    if isinstance(ex, socket.gaierror):
        return True
    return isinstance(ex, urllib.error.URLError) and isinstance(
        ex.reason, socket.gaierror
    )


def urlopen(request: urllib.request.Request, timeout: float = 60) -> Any:
    for delay in DNS_RETRY_DELAYS + (None,):
        try:
            return urllib.request.urlopen(request, timeout=timeout)
        except (urllib.error.URLError, OSError) as ex:
            if delay is None or not _is_dns_error(ex):
                raise
            time.sleep(delay)
