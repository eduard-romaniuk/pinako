import pytest

from pinako.func import file_uploads, files


@pytest.fixture(autouse=True)
def inject_config(config_injector, tmpdir):
    config_injector({"data_dir": str(tmpdir)})


def test_saved_upload_is_read_by_its_token():
    token = file_uploads.save(b"content")
    assert file_uploads.is_token(token)
    assert file_uploads.get(token) == b"content"


@pytest.mark.parametrize(
    "token", ["../items/1_abc", "a" * 39, "A" * 40, "", None, 5, "g" * 40]
)
def test_other_text_is_no_token(token):
    # a file a made-up token would point at
    files.save("items/1_abc.dat", b"secret")
    assert not file_uploads.is_token(token)
    assert file_uploads.get(token) is None
    assert file_uploads.get_metadata(token) is None
