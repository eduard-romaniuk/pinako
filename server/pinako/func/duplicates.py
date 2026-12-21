"""Duplicate finder: lookalike pairs across the whole library.

Uses the similar-image signatures the upload check already stores. Each
signature has MAX_WORDS short "words"; like the upload check, only items
that share a word at the same position are compared, and the normalized
signature distance decides. Trashed items and pairs marked "not
duplicates" are left out.
"""

from collections import Counter, defaultdict
from typing import Dict, Iterable, List, Optional, Set, Tuple

import numpy as np
import sqlalchemy as sa

from pinako import db, errors, model
from pinako.func import cache, image_hash

# Distance cutoffs for the match levels; "loose" is the upload check's.
LEVELS: Dict[str, float] = {
    "strict": 0.15,
    "normal": 0.3,
    "loose": image_hash.DISTANCE_CUTOFF,
}
DEFAULT_LEVEL = "normal"

# Pairs must share at least this many words. Real copies (resized,
# re-saved, lightly edited, cropped by a few percent) share 8 or more of
# the 63; random pairs mostly share one or two.
MIN_SHARED = 3

# A word shared by more items than this says little (flat colour, plain
# backgrounds); skipping it keeps the scan from comparing every pair.
MAX_BUCKET = 200

Pair = Tuple[float, int, int]


class InvalidDuplicateLevelError(errors.ValidationError):
    pass


def get_cutoff(level: Optional[str]) -> float:
    level = level or DEFAULT_LEVEL
    if level not in LEVELS:
        raise InvalidDuplicateLevelError(
            "Match level must be one of: %s." % ", ".join(LEVELS)
        )
    return LEVELS[level]


def _unpack_all(packed: List[bytes]) -> np.ndarray:
    """Vectorized image_hash.unpack_signature for many signatures."""
    width = image_hash.SIG_CHUNK_WIDTH
    base = image_hash.SIG_BASE
    chunks = np.frombuffer(
        b"".join(packed), dtype=f"uint{image_hash.SIG_CHUNK_BITS}"
    ).reshape(len(packed), -1)
    powers = base ** np.arange(width - 1, -1, -1, dtype=np.uint64)
    digits = (chunks[:, :, None].astype(np.uint64) // powers) % base
    return (
        digits.reshape(len(packed), -1).astype(np.int16)
        - image_hash.N_LEVELS
    )


def _candidates(words: List[List[int]]) -> List[Tuple[int, int]]:
    buckets: Dict[Tuple[int, int], List[int]] = defaultdict(list)
    for index, item_words in enumerate(words):
        for position, word in enumerate(item_words):
            buckets[(position, word)].append(index)
    shared: Counter = Counter()
    for members in buckets.values():
        if len(members) < 2 or len(members) > MAX_BUCKET:
            continue
        for i, a in enumerate(members):
            for b in members[i + 1 :]:
                shared[(a, b)] += 1
    return [pair for pair, count in shared.items() if count >= MIN_SHARED]


def _distances(
    sigs: np.ndarray, left: np.ndarray, right: np.ndarray
) -> np.ndarray:
    """image_hash.normalized_distance, for many pairs at once."""
    sigs = sigs.astype(np.float32)
    norms = np.linalg.norm(sigs, axis=1)
    result = np.empty(len(left))
    step = 20000
    for start in range(0, len(left), step):
        a = left[start : start + step]
        b = right[start : start + step]
        top = np.linalg.norm(sigs[a] - sigs[b], axis=1)
        bottom = norms[a] + norms[b]
        with np.errstate(divide="ignore", invalid="ignore"):
            dist = top / bottom
        dist[np.isnan(dist)] = 1.0
        result[start : start + step] = dist
    return result


def _excluded_pairs() -> Set[Tuple[int, int]]:
    excluded: Set[Tuple[int, int]] = set()
    for a, b in db.session.query(
        model.ItemDuplicateDismissal.item1_id,
        model.ItemDuplicateDismissal.item2_id,
    ):
        excluded.add((a, b))
    return excluded


def find_pairs(cutoff: float, rescan: bool = False) -> List[Pair]:
    """All lookalike pairs closer than cutoff, closest first.

    Each pair is (distance, lower item ID, higher item ID). The result is
    cached until the next write request (or rescan=True), so paging
    through it doesn't scan again.
    """
    key = ("duplicates", cutoff)
    if not rescan and cache.has(key):
        return cache.get(key)
    found = _scan(cutoff)
    cache.put(key, found)
    return found


def _scan(cutoff: float) -> List[Pair]:
    rows = (
        db.session.query(
            model.ItemSignature.item_id,
            model.ItemSignature.signature,
            model.ItemSignature.words,
        )
        .join(model.Item, model.Item.item_id == model.ItemSignature.item_id)
        .filter(model.Item.trashed_time == None)  # noqa: E711
        .order_by(model.ItemSignature.item_id)
        .all()
    )
    if len(rows) < 2:
        return []
    ids = [row[0] for row in rows]
    candidates = _candidates([row[2] for row in rows])
    if not candidates:
        return []
    sigs = _unpack_all([row[1] for row in rows])
    pair_array = np.array(candidates, dtype=np.int64)
    dist = _distances(sigs, pair_array[:, 0], pair_array[:, 1])
    excluded = _excluded_pairs()
    found: List[Pair] = []
    for (a, b), d in zip(pair_array.tolist(), dist.tolist()):
        if d >= cutoff:
            continue
        # ids are sorted, so ids[a] < ids[b]
        if (ids[a], ids[b]) in excluded:
            continue
        found.append((d, ids[a], ids[b]))
    found.sort()
    return found


def dismiss(item1_id: int, item2_id: int) -> None:
    if item1_id == item2_id:
        raise errors.ValidationError("An item can't be its own duplicate.")
    a, b = sorted((item1_id, item2_id))
    exists = (
        db.session.query(model.ItemDuplicateDismissal)
        .filter(model.ItemDuplicateDismissal.item1_id == a)
        .filter(model.ItemDuplicateDismissal.item2_id == b)
        .one_or_none()
    )
    if not exists:
        db.session.add(model.ItemDuplicateDismissal(a, b))


def count_dismissed() -> int:
    return db.session.query(model.ItemDuplicateDismissal).count()


def clear_dismissed() -> int:
    return db.session.execute(
        sa.delete(model.ItemDuplicateDismissal)
    ).rowcount


def unique_item_ids(pairs: Iterable[Pair]) -> List[int]:
    seen: Dict[int, None] = {}
    for _dist, a, b in pairs:
        seen[a] = None
        seen[b] = None
    return list(seen)
