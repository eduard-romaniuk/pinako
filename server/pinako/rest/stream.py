import urllib.parse
from typing import Iterable, List, Tuple, TypeVar

T = TypeVar("T")


def any_accept(handler: T) -> T:
    """Let a route answer requests that don't ask for JSON (e.g. a link)."""
    setattr(handler, "accept_any", True)
    return handler


class StreamResponse:
    """A non-JSON response, sent as a file download in chunks."""

    def __init__(
        self,
        body: Iterable[bytes],
        content_type: str,
        file_name: str,
    ) -> None:
        self.body = body
        self.content_type = content_type
        self.file_name = file_name

    def headers(self) -> List[Tuple[str, str]]:
        ascii_name = (
            self.file_name.encode("ascii", "replace")
            .decode("ascii")
            .replace("?", "_")
            .replace('"', "_")
            .replace("\\", "_")
        )
        quoted = urllib.parse.quote(self.file_name, safe="")
        return [
            ("content-type", self.content_type),
            (
                "content-disposition",
                "attachment; filename=\"%s\"; filename*=UTF-8''%s"
                % (ascii_name, quoted),
            ),
            ("cache-control", "no-store"),
            # nginx: send chunks as they come instead of buffering the zip
            ("x-accel-buffering", "no"),
        ]
