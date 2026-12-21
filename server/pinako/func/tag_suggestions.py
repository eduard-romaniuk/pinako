"""Fuzzy tag lookup for find boxes and autocomplete.

Tag names and aliases are matched against the typed text in tiers, best
first: exact, prefix, start of a word, anywhere, letters in order, and a
typo match by trigram similarity (pg_trgm). A tag takes the tier of its best
matching name; inside a tier, tags with more items come first.
"""

from typing import List, Optional, Tuple

import sqlalchemy as sa

from pinako import db, model
from pinako.func import tags

MAX_TEXT_LENGTH = 100
TYPO_SIMILARITY = 0.3
TYPO_WORD_SIMILARITY = 0.5
WORD_SEPARATORS = ("_", "-", " ", "(")

TIER_EXACT = 1
TIER_PREFIX = 2
TIER_WORD_START = 3
TIER_SUBSTRING = 4
TIER_IN_ORDER = 5
TIER_TYPO = 6


def _escape_like(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def normalize(text: str, literal: bool = False) -> Tuple[Optional[str], str]:
    """Return (type from an "artist:" style prefix, lower-cased text).

    With `literal`, a prefix is part of the text.
    """
    tag_type, rest = (
        (None, text) if literal else tags.split_type_prefix(text.strip())
    )
    rest = rest.strip()[:MAX_TEXT_LENGTH].lower()
    # Tag names use underscores where people type spaces.
    return tag_type, "_".join(rest.split())


def _tier_expression(text: str, name: sa.sql.ColumnElement) -> Tuple:
    esc = _escape_like(text)
    word_start = sa.or_(
        *[
            name.like("%" + _escape_like(sep) + esc + "%", escape="\\")
            for sep in WORD_SEPARATORS
        ]
    )
    whens = [
        (name == text, TIER_EXACT),
        (name.like(esc + "%", escape="\\"), TIER_PREFIX),
        (word_start, TIER_WORD_START),
        (name.like("%" + esc + "%", escape="\\"), TIER_SUBSTRING),
    ]
    similarity = sa.sql.literal(0.0)
    if len(text) >= 2:
        in_order = "%" + "%".join(_escape_like(c) for c in text) + "%"
        whens.append((name.like(in_order, escape="\\"), TIER_IN_ORDER))
    if len(text) >= 3:
        similarity = sa.func.greatest(
            sa.func.similarity(name, text),
            sa.func.word_similarity(text, name),
        )
        whens.append(
            (
                sa.or_(
                    sa.func.similarity(name, text) >= TYPO_SIMILARITY,
                    sa.func.word_similarity(text, name)
                    >= TYPO_WORD_SIMILARITY,
                ),
                TIER_TYPO,
            )
        )
    return sa.case(*whens, else_=None), similarity


def suggest(
    text: str,
    tag_type: Optional[str],
    offset: int,
    limit: int,
    literal: bool = False,
) -> Tuple[int, List[Tuple[model.Tag, str]]]:
    """Return (total, [(tag, name or alias that matched)]) in ranked order."""
    prefix_type, needle = normalize(text, literal)
    tag_type = tag_type or prefix_type
    if not needle:
        return 0, []

    name = sa.func.lower(model.TagName.name)
    tier, similarity = _tier_expression(needle, name)
    per_name = (
        sa.select(
            model.TagName.tag_id.label("tag_id"),
            model.TagName.name.label("name"),
            tier.label("tier"),
            similarity.label("sim"),
            sa.func.row_number()
            .over(
                partition_by=model.TagName.tag_id,
                order_by=(tier, similarity.desc(), model.TagName.order),
            )
            .label("rank"),
        )
        .where(tier.isnot(None))
        .subquery()
    )
    best = sa.select(per_name).where(per_name.c.rank == 1).subquery()

    query = db.session.query(model.Tag, best.c.name).join(
        best, best.c.tag_id == model.Tag.tag_id
    )
    if tag_type:
        query = query.filter(model.Tag.type == tag_type)

    total = query.count()
    rows = (
        query.order_by(
            best.c.tier,
            sa.case((best.c.tier == TIER_TYPO, best.c.sim), else_=0).desc(),
            model.Tag.item_count.desc(),
            sa.func.lower(best.c.name),
        )
        .offset(offset)
        .limit(limit)
        .all()
    )
    return total, [(tag, matched) for tag, matched in rows]
