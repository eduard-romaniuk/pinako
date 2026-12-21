import io

import pytest
from PIL import Image

from pinako import db, errors, model
from pinako.func import art_files, files, items, mime
from pinako.tests import art_samples


def _size(data):
    return Image.open(io.BytesIO(data)).size


def test_mime_types_of_art_files():
    assert mime.get_mime_type(art_samples.psd()) == mime.PSD
    assert mime.get_mime_type(art_samples.krita()) == mime.KRITA
    assert mime.get_mime_type(art_samples.openraster()) == mime.OPENRASTER
    assert mime.get_mime_type(art_samples.clip()) == mime.CLIP_STUDIO


def test_psb_and_other_zips_are_not_art_files():
    psb = b"8BPS\x00\x02" + b"\x00" * 100
    assert mime.get_mime_type(psb) == "application/octet-stream"
    other = art_samples.zip_file("application/epub+zip", None)
    assert mime.get_mime_type(other) == "application/octet-stream"
    assert mime.get_mime_type(b"PK\x03\x04 not a zip") == (
        "application/octet-stream"
    )


def test_extensions_of_art_files():
    assert mime.get_extension(mime.PSD) == "psd"
    assert mime.get_extension(mime.KRITA) == "kra"
    assert mime.get_extension(mime.OPENRASTER) == "ora"
    assert mime.get_extension(mime.CLIP_STUDIO) == "clip"
    assert mime.is_art_file(mime.PSD)
    assert not mime.is_art_file("image/png")
    assert mime.is_supported("image/png")
    assert mime.is_supported(mime.CLIP_STUDIO)
    assert not mime.is_supported("application/octet-stream")


def test_psd_with_merged_image():
    flat = art_files.extract_flat_image(
        art_samples.psd(10, 4, color=(10, 20, 30)), mime.PSD
    )
    assert (flat.width, flat.height) == (10, 4)
    image = Image.open(io.BytesIO(flat.preview))
    assert image.size == (10, 4)
    assert image.convert("RGB").getpixel((0, 0)) == (10, 20, 30)


def test_psd_without_merged_image_has_no_preview():
    flat = art_files.extract_flat_image(
        art_samples.psd(10, 4, merged=False), mime.PSD
    )
    assert flat.preview is None
    assert (flat.width, flat.height) == (10, 4)


def test_psd_without_version_info_counts_as_merged():
    flat = art_files.extract_flat_image(
        art_samples.psd(version_info=False), mime.PSD
    )
    assert flat.preview is not None


def test_broken_psd():
    content = art_samples.psd()[:40]
    with pytest.raises(errors.ProcessingError):
        art_files.extract_flat_image(content, mime.PSD)


@pytest.mark.parametrize(
    "content,mime_type",
    [
        (art_samples.krita(art_samples.png(12, 5)), mime.KRITA),
        (art_samples.openraster(art_samples.png(12, 5)), mime.OPENRASTER),
    ],
)
def test_zip_formats_use_the_merged_image(content, mime_type):
    flat = art_files.extract_flat_image(content, mime_type)
    assert (flat.width, flat.height) == (12, 5)
    assert _size(flat.preview) == (12, 5)


def test_krita_without_merged_image():
    content = art_samples.krita(with_merged=False)
    with pytest.raises(art_files.NoFlatImageError):
        art_files.extract_flat_image(content, mime.KRITA)


def test_clip_reports_canvas_size_and_keeps_preview_size():
    flat = art_files.extract_flat_image(
        art_samples.clip(canvas=(40, 20)), mime.CLIP_STUDIO
    )
    assert (flat.width, flat.height) == (40, 20)
    assert _size(flat.preview) == (20, 10)


def test_clip_without_preview():
    content = art_samples.clip(with_preview=False)
    with pytest.raises(art_files.NoFlatImageError):
        art_files.extract_flat_image(content, mime.CLIP_STUDIO)


def test_clip_without_database():
    with pytest.raises(art_files.NoFlatImageError):
        art_files.extract_flat_image(
            b"CSFCHUNK" + b"\x00" * 16, mime.CLIP_STUDIO
        )


# items -------------------------------------------------------------------


@pytest.fixture
def art_config(tmpdir, config_injector):
    config_injector(
        {
            "data_dir": str(tmpdir.mkdir("data")),
            "thumbnails": {"item_size": 20, "item_large_size": 40},
            "secret": "test",
            "allow_broken_uploads": False,
        }
    )


@pytest.mark.parametrize(
    "content,mime_type,extension",
    [
        (art_samples.psd(16, 12), mime.PSD, "psd"),
        (art_samples.krita(art_samples.png(16, 12)), mime.KRITA, "kra"),
        (
            art_samples.openraster(art_samples.png(16, 12)),
            mime.OPENRASTER,
            "ora",
        ),
        (art_samples.clip(canvas=(32, 24)), mime.CLIP_STUDIO, "clip"),
    ],
)
def test_creating_an_item_from_an_art_file(
    art_config, item_factory, content, mime_type, extension
):
    item = item_factory(id=1)
    db.session.add(item)
    db.session.flush()
    items.update_item_content(item, content)
    db.session.flush()

    assert item.mime_type == mime_type
    assert item.type == model.Item.TYPE_IMAGE
    assert item.has_preview
    assert item.file_size == len(content)
    assert files.get(items.get_item_content_path(item)) == content
    assert items.get_item_content_path(item).endswith("." + extension)
    preview = files.get(items.get_item_preview_path(item))
    assert Image.open(io.BytesIO(preview)).format == "PNG"
    assert items.get_item_image_content(item) == preview
    assert db.session.query(model.ItemSignature).count() == 1
    assert db.session.query(model.ItemColor).count() >= 1
    thumbnail = Image.open(
        io.BytesIO(files.get(items.get_item_thumbnail_path(item)))
    )
    assert min(thumbnail.size) <= 20
    assert items.get_item_preview_url(item).startswith(
        "data/previews/1_"
    )
    assert items.get_item_preview_url(item) != (
        items.get_item_content_url(item)
    )


def test_a_clip_item_keeps_the_canvas_size(art_config, item_factory):
    item = item_factory(id=1)
    db.session.add(item)
    db.session.flush()
    items.update_item_content(item, art_samples.clip(canvas=(32, 24)))
    assert (item.canvas_width, item.canvas_height) == (32, 24)


def test_a_psd_without_merged_image_is_kept_without_preview(
    art_config, item_factory
):
    item = item_factory(id=1)
    db.session.add(item)
    db.session.flush()
    content = art_samples.psd(16, 12, merged=False)
    items.update_item_content(item, content)
    db.session.flush()

    assert not item.has_preview
    assert (item.canvas_width, item.canvas_height) == (16, 12)
    assert files.get(items.get_item_content_path(item)) == content
    assert not files.has(items.get_item_preview_path(item))
    assert not files.has(items.get_item_thumbnail_path(item))
    assert items.get_item_image_content(item) is None
    assert items.get_item_preview_url(item) is None
    assert db.session.query(model.ItemSignature).count() == 0
    assert db.session.query(model.ItemColor).count() == 0


def test_replacing_content_switches_between_image_and_art_file(
    art_config, item_factory, read_asset
):
    item = item_factory(id=1)
    db.session.add(item)
    db.session.flush()
    items.update_item_content(item, art_samples.psd(16, 12))
    db.session.flush()
    assert files.has(items.get_item_preview_path(item))

    items.update_item_content(item, read_asset("png.png"))
    db.session.flush()
    assert files.has(items.get_item_content_path(item))
    assert not files.has(items.get_item_preview_path(item))
    assert item.has_preview
    assert items.get_item_preview_url(item) == (
        items.get_item_content_url(item)
    )

    items.update_item_content(item, art_samples.psd(16, 12, merged=False))
    db.session.flush()
    assert not item.has_preview
    assert not files.has(items.get_item_thumbnail_path(item))


def test_a_custom_thumbnail_works_without_preview(
    art_config, item_factory, user_factory, read_asset
):
    item = item_factory(id=1)
    db.session.add(item)
    db.session.flush()
    items.update_item_content(item, art_samples.psd(merged=False))
    items.update_item_thumbnail(item, read_asset("png.png"))
    db.session.flush()
    assert files.has(items.get_item_thumbnail_path(item))
    serialized = items.serialize_item(
        item, user_factory(), ["thumbnailUrl", "previewUrl"]
    )
    assert serialized["thumbnailUrl"]
    assert serialized["previewUrl"] is None


def test_serializing_an_item_without_preview(
    art_config, item_factory, user_factory
):
    item = item_factory(id=1)
    db.session.add(item)
    db.session.flush()
    items.update_item_content(item, art_samples.psd(merged=False))
    db.session.flush()
    serialized = items.serialize_item(
        item,
        user_factory(),
        ["thumbnailUrl", "largeThumbnailUrl", "previewUrl", "contentUrl"],
    )
    assert serialized["thumbnailUrl"] is None
    assert serialized["largeThumbnailUrl"] is None
    assert serialized["previewUrl"] is None
    assert serialized["contentUrl"].endswith(".psd")


def test_a_broken_art_file_is_refused(art_config, item_factory):
    item = item_factory(id=1)
    db.session.add(item)
    db.session.flush()
    with pytest.raises(items.InvalidItemContentError):
        items.update_item_content(item, art_samples.krita(with_merged=False))


def test_searching_by_an_art_file_uses_its_flat_image(
    art_config, item_factory
):
    content = art_samples.psd(16, 12)
    item = item_factory(id=1)
    db.session.add(item)
    db.session.flush()
    items.update_item_content(item, content)
    db.session.flush()
    assert items.search_by_image_exact(content).item_id == item.item_id
    assert items._flat_image_of(content)[:4] == b"\x89PNG"
    with pytest.raises(errors.ProcessingError):
        items._flat_image_of(art_samples.psd(merged=False))
