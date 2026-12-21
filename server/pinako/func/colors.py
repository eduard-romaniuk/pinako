"""Dominant colours of item images, and "similar colour" search.

Colours are extracted on upload (and when content is replaced) and stored
in item_color, with CIELAB coordinates so a search can match colours that
look alike within a tolerance (CIE76 delta E: ~2 is barely visible, ~10 is
clearly different but related, 25+ is a different colour).
"""

import logging
import re
from io import BytesIO
from typing import List, Tuple

import numpy as np
from PIL import Image as PILImage

from pinako import db, errors, model
from pinako.func import images  # noqa: F401 (registers HEIF/AVIF)

logger = logging.getLogger(__name__)

MAX_COLORS = 8
# palette entries closer than this (delta E) are merged into one colour
MERGE_DISTANCE = 12.0
# colours covering less of the image than this are dropped...
MIN_RATIO = 0.02
# ...but up to this many are kept when they cover at least MIN_RATIO_FILL
MIN_COLORS = 5
MIN_RATIO_FILL = 0.01
SAMPLE_SIZE = 96

DEFAULT_TOLERANCE = 20.0
MAX_TOLERANCE = 100.0
# a colour must cover at least this share of an image to match a search
MATCH_MIN_RATIO = 0.03

# Plain names for `color:red` and the like. Picked to sit near the middle
# of what people call that colour.
NAMED_COLORS = {
    "red": "#d32f2f",
    "orange": "#f57c00",
    "yellow": "#fbc02d",
    "green": "#388e3c",
    "teal": "#00897b",
    "cyan": "#00acc1",
    "blue": "#1e64c8",
    "purple": "#7b1fa2",
    "pink": "#ec6fa6",
    "brown": "#795548",
    "beige": "#e3cfa8",
    "black": "#111111",
    "gray": "#808080",
    "grey": "#808080",
    "white": "#f5f5f5",
}

Lab = Tuple[float, float, float]


class InvalidPrimaryColorsError(errors.ValidationError):
    pass


def _srgb_to_lab(rgb: np.ndarray) -> np.ndarray:
    """Convert an (N, 3) array of 0-255 sRGB values to CIELAB (D65)."""
    c = rgb.astype(np.float64) / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array(
        [
            [0.4124564, 0.3575761, 0.1804375],
            [0.2126729, 0.7151522, 0.0721750],
            [0.0193339, 0.1191920, 0.9503041],
        ]
    )
    xyz = c @ m.T
    xyz /= np.array([0.95047, 1.0, 1.08883])
    f = np.where(
        xyz > (6 / 29) ** 3, np.cbrt(xyz), xyz / (3 * (6 / 29) ** 2) + 4 / 29
    )
    lab = np.empty_like(f)
    lab[:, 0] = 116 * f[:, 1] - 16
    lab[:, 1] = 500 * (f[:, 0] - f[:, 1])
    lab[:, 2] = 200 * (f[:, 1] - f[:, 2])
    return lab


def hex_to_lab(color: str) -> Lab:
    rgb = np.array([[int(color[i : i + 2], 16) for i in (1, 3, 5)]])
    lab = _srgb_to_lab(rgb)[0]
    return (float(lab[0]), float(lab[1]), float(lab[2]))


def _to_hex(rgb: np.ndarray) -> str:
    r, g, b = (int(round(float(v))) for v in rgb)
    return "#%02x%02x%02x" % (r, g, b)


def _load_pixels(content: bytes) -> np.ndarray:
    """Opaque pixels of a small copy of the image, as an (N, 3) array."""
    try:
        img = PILImage.open(BytesIO(content))
        img.seek(0)
        img.draft("RGB", (SAMPLE_SIZE * 2, SAMPLE_SIZE * 2))
        img = img.convert("RGBA")
        # nearest neighbour: sample real pixels instead of blending edges
        img.thumbnail((SAMPLE_SIZE, SAMPLE_SIZE), PILImage.NEAREST)
    except Exception as ex:
        raise errors.ProcessingError("Unable to read image colours.") from ex
    data = np.asarray(img, dtype=np.uint8).reshape(-1, 4)
    opaque = data[data[:, 3] >= 128, :3]
    # a fully transparent image still has some colour to show
    return opaque if len(opaque) else data[:, :3]


def extract(content: bytes) -> List[Tuple[str, Lab, float]]:
    """The image's dominant colours, most dominant first.

    Returns (hex, lab, ratio) tuples; ratios add up to about 1.
    """
    pixels = _load_pixels(content)
    total = len(pixels)
    if not total:
        return []
    # median cut to 16 colours, refined with a couple of k-means passes
    strip = PILImage.fromarray(pixels.reshape(1, -1, 3), "RGB")
    quant = strip.quantize(
        colors=16, method=PILImage.Quantize.MEDIANCUT, kmeans=2
    )
    palette = np.array(quant.getpalette()[: 16 * 3]).reshape(-1, 3)
    counts = np.bincount(np.asarray(quant).ravel(), minlength=len(palette))
    used = [i for i in range(len(palette)) if counts[i]]
    rgbs = palette[used].astype(np.float64)
    weights = counts[used].astype(np.float64)
    labs = _srgb_to_lab(rgbs)

    # merge near-identical entries, biggest first, weighted by pixel count
    order = np.argsort(-weights)
    clusters = []  # type: List[List[np.ndarray]]
    for i in order:
        for cluster in clusters:
            if np.linalg.norm(cluster[1] - labs[i]) < MERGE_DISTANCE:
                w = cluster[2] + weights[i]
                cluster[0] = (
                    cluster[0] * cluster[2] + rgbs[i] * weights[i]
                ) / w
                cluster[1] = (
                    cluster[1] * cluster[2] + labs[i] * weights[i]
                ) / w
                cluster[2] = w
                break
        else:
            clusters.append([rgbs[i], labs[i], weights[i]])
    clusters.sort(key=lambda c: -c[2])

    result = []
    for rank, (rgb, _lab, weight) in enumerate(clusters[:MAX_COLORS]):
        ratio = float(weight) / total
        if ratio < (MIN_RATIO_FILL if rank < MIN_COLORS else MIN_RATIO):
            break
        color = _to_hex(rgb)
        result.append((color, hex_to_lab(color), ratio))
    return result


def update_item_colors(item: model.Item, content: bytes) -> None:
    """Replace an item's stored colours with those of `content`."""
    try:
        extracted = extract(content)
    except errors.ProcessingError:
        logger.warning("Could not extract colours of item %r", item.item_id)
        extracted = []
    # update rows in place: swapping in new objects with the same
    # (item_id, rank) key would insert before the old rows are deleted
    existing = list(item.colors)
    # primary colours carry over to the closest new colour, if close enough
    primary_labs = [(c.lab_l, c.lab_a, c.lab_b) for c in existing if c.primary]
    kept = []
    for rank, (color, lab, ratio) in enumerate(extracted):
        row = existing[rank] if rank < len(existing) else model.ItemColor()
        row.rank = rank
        row.color = color
        row.lab_l, row.lab_a, row.lab_b = lab
        row.ratio = ratio
        row.primary = False
        kept.append(row)
    for old in primary_labs:
        best = None
        for row in kept:
            distance = (
                sum(
                    (a - b) ** 2
                    for a, b in zip(old, (row.lab_l, row.lab_a, row.lab_b))
                )
                ** 0.5
            )
            if distance < MERGE_DISTANCE and (
                best is None or distance < best[0]
            ):
                best = (distance, row)
        if best:
            best[1].primary = True
    item.colors = kept


def serialize_colors(item: model.Item) -> List[dict]:
    return [
        {
            "color": c.color,
            "ratio": round(c.ratio, 4),
            "primary": bool(c.primary),
        }
        for c in item.colors
    ]


def update_primary_colors(item: model.Item, primary: List[str]) -> None:
    """Mark exactly the given hex colours of the item as primary."""
    if not isinstance(primary, list) or not all(
        isinstance(c, str) for c in primary
    ):
        raise InvalidPrimaryColorsError(
            "Primary colours must be a list of hex colours."
        )
    wanted = {c.lower() for c in primary}
    have = {c.color.lower() for c in item.colors}
    unknown = wanted - have
    if unknown:
        raise InvalidPrimaryColorsError(
            "Not colours of this item: %s." % ", ".join(sorted(unknown))
        )
    for row in item.colors:
        row.primary = row.color.lower() in wanted


def update_all_item_colors(only_missing: bool = True) -> Tuple[int, int]:
    """Backfill colours. Returns (done, failed)."""
    from pinako.func import items

    query = db.session.query(model.Item.item_id).order_by(model.Item.item_id)
    if only_missing:
        query = query.filter(~model.Item.colors.any())
    ids = [row[0] for row in query.all()]
    done = failed = 0
    for i, item_id in enumerate(ids, 1):
        item = db.session.get(model.Item, item_id)
        try:
            content = items.get_item_image_content(item)
            if not content:
                continue
            update_item_colors(item, content)
            db.session.commit()
            done += 1
            logger.info("Colours of item %d (%d of %d)", item_id, i, len(ids))
        except Exception as ex:  # noqa: BLE001
            db.session.rollback()
            failed += 1
            logger.warning("Colours of item %d failed: %s", item_id, ex)
    return done, failed


_COLOR_RE = re.compile(r"^#?([0-9a-f]{6}|[0-9a-f]{3})$")


def parse_search_value(value: str) -> Tuple[Lab, float]:
    """Parse `3b6fe0`, `#3b6fe0`, `red` or any of them with `~tolerance`."""
    value = value.strip().lower().replace("\\", "")
    tolerance = DEFAULT_TOLERANCE
    if "~" in value:
        value, _, tol = value.partition("~")
        try:
            tolerance = float(tol)
        except ValueError as ex:
            raise errors.SearchError(
                "Invalid colour tolerance: %r." % tol
            ) from ex
        if not 0 < tolerance <= MAX_TOLERANCE:
            raise errors.SearchError(
                "Colour tolerance must be between 1 and %d." % MAX_TOLERANCE
            )
    hex_value = NAMED_COLORS.get(value)  # type: Optional[str]
    if hex_value is None:
        match = _COLOR_RE.match(value)
        if not match:
            raise errors.SearchError(
                "Invalid colour: %r. Use a hex code such as 3b6fe0 or a "
                "name such as red." % value
            )
        digits = match.group(1)
        if len(digits) == 3:
            digits = "".join(ch * 2 for ch in digits)
        hex_value = "#" + digits
    return hex_to_lab(hex_value), tolerance
