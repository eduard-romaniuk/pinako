import json
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest.mock import patch

import pytest

from pinako.func import net
from pinako.func.util import get_sha1

PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\rIDATx\x9cc\xf8\x0f"
    b"\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82"
)
HTML = b"<html><body>Not an image</body></html>"


class _Handler(BaseHTTPRequestHandler):
    """A tiny web server standing in for the internet."""

    received = []  # type: list

    def log_message(self, *_args):
        pass

    def _send(self, status, body, content_type):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/image.png":
            self._send(200, PNG, "image/png")
        elif self.path == "/page.html":
            self._send(200, HTML, "text/html")
        elif self.path == "/large.bin":
            self._send(200, b"x" * 2_000_000, "application/octet-stream")
        elif self.path == "/headers":
            body = json.dumps(dict(self.headers)).encode("utf-8")
            self._send(200, body, "application/json")
        else:
            self._send(404, b"not found", "text/plain")

    def do_POST(self):
        length = int(self.headers.get("Content-Length", 0))
        payload = json.loads(self.rfile.read(length))
        _Handler.received.append(
            (self.path, self.headers.get("Content-Type"), payload)
        )
        if self.path == "/hook":
            self._send(200, b"{}", "application/json")
        else:
            self._send(500, b"error", "text/plain")


@pytest.fixture(scope="module")
def server():
    httpd = HTTPServer(("127.0.0.1", 0), _Handler)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    yield "http://127.0.0.1:%d" % httpd.server_address[1]
    httpd.shutdown()


@pytest.fixture(autouse=True)
def inject_config(tmpdir, config_injector, monkeypatch):
    # talk to the local server directly, even behind a proxy
    monkeypatch.setenv("no_proxy", "127.0.0.1")
    monkeypatch.setenv("NO_PROXY", "127.0.0.1")
    _Handler.received.clear()
    config_injector(
        {
            "user_agent": None,
            "max_dl_filesize": 1.0e6,
            "data_dir": str(tmpdir.mkdir("data")),
        }
    )


def test_content_download(server):
    content = net.download(server + "/image.png")
    assert get_sha1(content) == get_sha1(PNG)


def test_download_returns_pages_as_is(server):
    # net.download doesn't judge content; the item upload rejects non-images
    assert net.download(server + "/page.html") == HTML


def test_too_large_download(server):
    with pytest.raises(net.DownloadTooLargeError):
        net.download(server + "/large.bin")


def test_missing_download(server):
    with pytest.raises(net.DownloadError):
        net.download(server + "/missing.png")


@pytest.mark.parametrize(
    "url", ["http://127.0.0.1:9/image.png", "not a url", "ftp://127.0.0.1:9/x"]
)
def test_unreachable_download(url):
    with pytest.raises(net.DownloadError):
        net.download(url)


@pytest.mark.parametrize(
    "url", ["file:///etc/hostname", "ftp://127.0.0.1/x", "data:,x", "/etc"]
)
def test_only_web_addresses_are_downloaded(url):
    with patch("urllib.request.urlopen") as urlopen:
        with pytest.raises(net.DownloadError):
            net.download(url)
    assert not urlopen.called


def test_download_has_a_timeout():
    with patch(
        "urllib.request.urlopen", side_effect=TimeoutError()
    ) as urlopen:
        with pytest.raises(net.DownloadError):
            net.download("http://example.com/a.png")
    assert urlopen.call_args.kwargs["timeout"] == net.TIMEOUT


def test_download_sends_user_agent_and_referer(server, config_injector):
    config_injector({"user_agent": "pinako-test", "max_dl_filesize": 1.0e6})
    url = server + "/headers"
    headers = json.loads(net.download(url))
    assert headers["User-Agent"] == "pinako-test"
    assert headers["Referer"] == url
    headers = json.loads(
        net.download(url, referer="https://a.test/", user_agent="browser")
    )
    assert headers["User-Agent"] == "browser"
    assert headers["Referer"] == "https://a.test/"


def test_no_webhooks(config_injector):
    config_injector({"webhooks": []})
    res = net.item_to_webhooks(None)
    assert len(res) == 0


@pytest.mark.parametrize("path,status_code", [("/hook", 200), ("/fail", 400)])
def test_single_webhook(server, path, status_code):
    ret = net._item_to_webhook(server + path, {"test_arg": "test_value"})
    assert ret == status_code
    assert _Handler.received == [
        (path, "application/json", {"test_arg": "test_value"})
    ]


def test_multiple_webhooks(server, config_injector):
    config_injector({"webhooks": [server + "/hook", server + "/fail"]})
    threads = net.item_to_webhooks({"test_arg": "test_value"})
    assert len(threads) == 2
    for thread in threads:
        thread.join(timeout=5)
    assert sorted(path for path, _, _ in _Handler.received) == [
        "/fail",
        "/hook",
    ]


def test_malformed_webhooks(config_injector):
    with pytest.raises(ValueError):
        net._item_to_webhook("malformed_url", {"test_arg": "test_value"})
