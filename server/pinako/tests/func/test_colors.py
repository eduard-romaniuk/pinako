from io import BytesIO

import pytest
from PIL import Image

from pinako import db, model
from pinako.func import colors


def _png(regions, size=(200, 100)):
    """An image made of vertical stripes: [(width, rgb), ...]."""
    img = Image.new("RGB", size)
    x = 0
    for width, rgb in regions:
        img.paste(rgb, (x, 0, x + width, size[1]))
        x += width
    out = BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


def _close(hex_a, hex_b, tol=6):
    a = colors.hex_to_lab(hex_a)
    b = colors.hex_to_lab(hex_b)
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5 <= tol


def test_hex_to_lab():
    assert colors.hex_to_lab("#ffffff") == pytest.approx((100, 0, 0), abs=0.1)
    assert colors.hex_to_lab("#000000") == pytest.approx((0, 0, 0), abs=0.1)
    lightness, a, b = colors.hex_to_lab("#ff0000")
    assert lightness == pytest.approx(53.24, abs=0.1)
    assert a == pytest.approx(80.09, abs=0.1)
    assert b == pytest.approx(67.20, abs=0.1)


def test_extract_orders_by_share():
    content = _png([(140, (200, 30, 30)), (60, (20, 60, 200))])
    result = colors.extract(content)
    assert len(result) == 2
    assert _close(result[0][0], "#c81e1e")
    assert _close(result[1][0], "#143cc8")
    assert result[0][2] == pytest.approx(0.7, abs=0.03)
    assert result[1][2] == pytest.approx(0.3, abs=0.03)


def test_extract_merges_near_identical_shades():
    content = _png([(100, (200, 30, 30)), (100, (204, 32, 30))])
    result = colors.extract(content)
    assert len(result) == 1
    assert result[0][2] == pytest.approx(1.0)


def test_extract_caps_the_palette():
    stripes = [
        (10, (i * 12 % 256, (i * 47) % 256, (i * 91) % 256)) for i in range(20)
    ]
    result = colors.extract(_png(stripes))
    assert 5 <= len(result) <= colors.MAX_COLORS


def test_extract_ignores_transparent_pixels():
    img = Image.new("RGBA", (100, 100), (0, 0, 0, 0))
    img.paste((10, 200, 10, 255), (0, 0, 30, 100))
    out = BytesIO()
    img.save(out, format="PNG")
    result = colors.extract(out.getvalue())
    assert len(result) == 1
    assert _close(result[0][0], "#0ac80a")


def test_extract_from_real_assets(read_asset):
    for name in (
        "png.png",
        "jpeg.jpg",
        "gif-animated.gif",
        "webp.webp",
        "heif.heif",
        "avif.avif",
    ):
        result = colors.extract(read_asset(name))
        assert result
        assert sum(r[2] for r in result) == pytest.approx(1.0, abs=0.2)


@pytest.mark.parametrize(
    "value,expected_hex,expected_tol",
    [
        ("3b6fe0", "#3b6fe0", colors.DEFAULT_TOLERANCE),
        ("#3B6FE0", "#3b6fe0", colors.DEFAULT_TOLERANCE),
        ("abc", "#aabbcc", colors.DEFAULT_TOLERANCE),
        ("red", colors.NAMED_COLORS["red"], colors.DEFAULT_TOLERANCE),
        ("3b6fe0~35", "#3b6fe0", 35),
        ("blue~7.5", colors.NAMED_COLORS["blue"], 7.5),
    ],
)
def test_parse_search_value(value, expected_hex, expected_tol):
    lab, tol = colors.parse_search_value(value)
    assert lab == pytest.approx(colors.hex_to_lab(expected_hex))
    assert tol == expected_tol


def test_update_item_colors_replaces_rows(item_factory):
    item = item_factory()
    db.session.add(item)
    colors.update_item_colors(
        item, _png([(100, (200, 30, 30)), (100, (20, 60, 200))])
    )
    db.session.flush()
    assert len(item.colors) == 2
    colors.update_item_colors(item, _png([(200, (250, 250, 250))]))
    db.session.flush()
    db.session.expire_all()
    rows = db.session.query(model.ItemColor).all()
    assert len(rows) == 1
    assert rows[0].rank == 0
    assert _close(rows[0].color, "#fafafa")
    assert colors.serialize_colors(item) == [
        {"color": rows[0].color, "ratio": 1.0, "primary": False}
    ]


def test_update_primary_colors(item_factory):
    item = item_factory()
    db.session.add(item)
    colors.update_item_colors(
        item, _png([(100, (200, 30, 30)), (100, (20, 60, 200))])
    )
    db.session.flush()
    red = [c.color for c in item.colors if _close(c.color, "#c81e1e")][0]
    colors.update_primary_colors(item, [red.upper()])
    assert [c.primary for c in item.colors if c.color == red] == [True]
    assert sum(c.primary for c in item.colors) == 1
    colors.update_primary_colors(item, [])
    assert not any(c.primary for c in item.colors)


def test_update_primary_colors_rejects_unknown_colours(item_factory):
    item = item_factory()
    db.session.add(item)
    colors.update_item_colors(item, _png([(200, (200, 30, 30))]))
    db.session.flush()
    with pytest.raises(colors.InvalidPrimaryColorsError):
        colors.update_primary_colors(item, ["#00ff00"])
    with pytest.raises(colors.InvalidPrimaryColorsError):
        colors.update_primary_colors(item, "#c81e1e")


def test_primary_colour_carries_over_to_the_closest_new_colour(item_factory):
    item = item_factory()
    db.session.add(item)
    colors.update_item_colors(
        item, _png([(100, (200, 30, 30)), (100, (20, 60, 200))])
    )
    db.session.flush()
    for c in item.colors:
        c.primary = _close(c.color, "#c81e1e")
    colors.update_item_colors(
        item, _png([(100, (205, 35, 35)), (100, (20, 200, 60))])
    )
    db.session.flush()
    primary = [c.color for c in item.colors if c.primary]
    assert len(primary) == 1 and _close(primary[0], "#cd2323")


def test_primary_colour_is_dropped_when_nothing_is_close(item_factory):
    item = item_factory()
    db.session.add(item)
    colors.update_item_colors(item, _png([(200, (200, 30, 30))]))
    db.session.flush()
    item.colors[0].primary = True
    colors.update_item_colors(item, _png([(200, (20, 200, 60))]))
    db.session.flush()
    assert not any(c.primary for c in item.colors)
