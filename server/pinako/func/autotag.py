"""Turning tagger and SauceNAO output into tags on an item.

The worker (pinako.worker) produces suggestions; apply_suggestions()
filters them through the config (thresholds, allow/block lists, aliases),
skips tags someone rejected on this item, and
adds the rest as confirmed or unconfirmed tags, with the tags they imply.
"""

import json
import os
from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Dict, List, Optional, Set, Tuple

from pinako import config, db, model
from pinako.func import (
    items,
    jobs,
    snapshots,
    tag_categories,
    tags,
    util,
    versions,
)

CATEGORY_MAP_PATH = os.path.join(
    os.path.dirname(__file__), "..", "data", "tag_categories.json"
)
# colours for categories the auto-tagger creates
CATEGORY_COLORS = [
    "#e58ab0",
    "#7fb2ff",
    "#6fcf97",
    "#f2c94c",
    "#bb86fc",
    "#56ccf2",
    "#f2994a",
    "#9aa0a6",
]


@dataclass
class Suggestion:
    name: str
    type: str  # one of model.Tag.TYPES
    confidence: float  # 0 to 1


def _autotag_config() -> Dict[str, Any]:
    return config.config.get("autotag") or {}


def saucenao_config() -> Dict[str, Any]:
    return config.config.get("saucenao") or {}


def saucenao_enabled() -> bool:
    cfg = saucenao_config()
    return bool(cfg.get("enabled") and cfg.get("api_key"))


def normalize_name(name: str) -> str:
    return name.strip().lower().replace(" ", "_")


@lru_cache(maxsize=1)
def _builtin_map_data() -> Dict[str, Any]:
    try:
        with open(CATEGORY_MAP_PATH, encoding="utf-8") as handle:
            return json.load(handle)
    except FileNotFoundError:
        return {}


@lru_cache(maxsize=1)
def _builtin_category_map() -> Dict[str, str]:
    return {
        normalize_name(k): v
        for k, v in _builtin_map_data().get("tags", {}).items()
    }


def _builtin_category_order() -> List[str]:
    return [c.lower() for c in _builtin_map_data().get("categories", [])]


def get_category_for(name: str) -> Optional[str]:
    """The General category for a new auto tag (from the built-in Danbooru
    map), or None for the default. A tag's category is changed on the Tags
    page."""
    return _builtin_category_map().get(name)


def _thresholds(
    tag_type: str, category: Optional[str], source: str
) -> Tuple[float, float]:
    """(min, confirm) for a suggestion."""
    if source == model.ItemTag.SOURCE_SAUCENAO:
        cfg = saucenao_config()
        return (
            float(cfg.get("min_similarity", 80)) / 100,
            float(cfg.get("confirm_similarity", 90)) / 100,
        )
    cfg = _autotag_config()
    by_type = cfg.get("thresholds") or {}
    key = "character" if tag_type == model.Tag.TYPE_CHARACTER else "general"
    found = by_type.get(key) or {}
    if category:
        cats = {
            k.lower(): v
            for k, v in (cfg.get("category_thresholds") or {}).items()
        }
        found = {**found, **(cats.get(category.lower()) or {})}
    default_min = 0.75 if key == "character" else 0.35
    default_confirm = 0.9 if key == "character" else 0.6
    return (
        float(found.get("min", default_min)),
        float(found.get("confirm", default_confirm)),
    )


def _listed(values: List[str], name: str, category: Optional[str]) -> bool:
    lowered = {str(v).lower() for v in values or []}
    return name in lowered or (
        category is not None and category.lower() in lowered
    )


def get_rejections(item: model.Item) -> Set[str]:
    return {
        row[0]
        for row in db.session.query(model.ItemTagRejection.name)
        .filter(model.ItemTagRejection.item_id == item.item_id)
        .all()
    }


def _get_or_create_category(name: str) -> model.TagCategory:
    category = tag_categories.try_get_category_by_name(name)
    if category:
        return category
    existing = tag_categories.get_all_categories()
    color = CATEGORY_COLORS[len(existing) % len(CATEGORY_COLORS)]
    # after your own categories, in the map's order (Hair, Face, ...)
    builtin = _builtin_category_order()
    rank = (
        builtin.index(name.lower())
        if name.lower() in builtin
        else len(builtin)
    )
    order = 100 + rank
    category = tag_categories.create_category(name, color, order)
    db.session.add(category)
    db.session.flush()
    return category


def _create_tag(name: str, tag_type: str) -> model.Tag:
    tag = tags.create_tag(
        names=[name],
        category_name=None,
        suggestions=[],
        implications=[],
        tag_type=tag_type,
    )
    if tag_type == model.Tag.TYPE_GENERAL:
        category_name = get_category_for(name)
        if category_name:
            tag.category = _get_or_create_category(category_name)
    db.session.add(tag)
    db.session.flush()
    return tag


def apply_suggestions(
    item: model.Item, suggestions: List[Suggestion], source: str
) -> Dict[str, Any]:
    """Add suggested tags to an item; returns a summary for the job."""
    cfg = _autotag_config()
    aliases = {
        normalize_name(k): normalize_name(v)
        for k, v in (cfg.get("aliases") or {}).items()
        if v
    }
    rejected = get_rejections(item)
    flags = items.get_item_tag_flags(item)
    on_item = {}  # type: Dict[str, model.Tag]
    for tag in item.tags:
        for tag_name in tag.names:
            on_item[tag_name.name.lower()] = tag

    added = []  # type: List[str]
    unconfirmed = []  # type: List[str]
    upgraded = []  # type: List[str]
    new_tags = []  # type: List[model.Tag]
    found = []  # type: List[model.Tag]
    best = {}  # type: Dict[str, Suggestion]
    for suggestion in suggestions:
        raw = normalize_name(suggestion.name)
        if not raw or raw in rejected:
            continue
        name = aliases.get(raw, raw)
        if name in rejected:
            continue
        if name not in best or best[name].confidence < suggestion.confidence:
            best[name] = Suggestion(
                name, suggestion.type, suggestion.confidence
            )

    for name, suggestion in best.items():
        category = (
            get_category_for(name)
            if suggestion.type == model.Tag.TYPE_GENERAL
            else None
        )
        allow = cfg.get("allow") or []
        if allow and not _listed(allow, name, category):
            continue
        if _listed(cfg.get("block") or [], name, category):
            continue
        minimum, confirm = _thresholds(suggestion.type, category, source)
        if suggestion.confidence < minimum:
            continue
        confident = suggestion.confidence >= confirm
        confidence = round(float(suggestion.confidence), 4)

        tag = on_item.get(name)
        if tag is not None:
            found.append(tag)
            _, old_confirmed, _ = flags.get(
                tag.tag_id, (model.ItemTag.SOURCE_MANUAL, True, None)
            )
            if not old_confirmed and confident:
                items.set_item_tag_flags(item, tag, source, True, confidence)
                upgraded.append(name)
            continue

        tag = tags.try_get_tag_by_name(name)
        if tag is None:
            tag = _create_tag(name, suggestion.type)
            new_tags.append(tag)
        if tag in item.tags:
            continue
        item.tags.append(tag)
        db.session.flush()
        items.set_item_tag_flags(item, tag, source, confident, confidence)
        for tag_name in tag.names:
            on_item[tag_name.name.lower()] = tag
        found.append(tag)
        (added if confident else unconfirmed).append(tag.first_name)

    def unwanted(tag: model.Tag) -> bool:
        names = [n.name.lower() for n in tag.names]
        return any(
            name in rejected
            or _listed(cfg.get("block") or [], name, get_category_for(name))
            for name in names
        )

    # The implied tags come along, as sure as the tag that implies them.
    flags = items.get_item_tag_flags(item)
    # confirmed ones first: a tag implied by both kinds ends up confirmed
    for parent in sorted(found, key=lambda t: not flags[t.tag_id][1]):
        _, confident, parent_confidence = flags[parent.tag_id]
        for tag in tags.with_implications([parent], unwanted):
            if tag not in item.tags:
                item.tags.append(tag)
                (added if confident else unconfirmed).append(tag.first_name)
            elif confident and not flags[tag.tag_id][1]:
                upgraded.append(tag.first_name)
            else:
                continue
            items.set_item_tag_flags(
                item, tag, source, confident, parent_confidence
            )
            flags[tag.tag_id] = (source, confident, parent_confidence)

    for tag in new_tags:
        snapshots.create(tag, None)
    return {
        "added": added,
        "unconfirmed": unconfirmed,
        "confirmed": upgraded,
    }


def create_imported_tags(
    tag_types: Dict[str, str], tag_names: List[str]
) -> List[model.Tag]:
    """Create the not yet known tags of an import that the uploader kept,
    with their type (and General category from the map)."""
    kept = {
        normalize_name(tags.split_type_prefix(name)[1]) for name in tag_names
    }
    created = []
    for name, tag_type in tag_types.items():
        if name not in kept or tag_type not in model.Tag.TYPES:
            continue
        if tags.try_get_tag_by_name(name) is None:
            created.append(_create_tag(name, tag_type))
    return created


def mark_imported_tags(item: model.Item, tag_types: Dict[str, str]) -> None:
    """Remember which of a new item's tags came from gallery-dl."""
    for tag in item.tags:
        if any(n.name.lower() in tag_types for n in tag.names):
            items.set_item_tag_flags(
                item, tag, model.ItemTag.SOURCE_GALLERY_DL, True
            )


def touch_item(item: model.Item) -> None:
    """Mark the item edited so open clients reload it."""
    versions.bump_version(item)
    item.last_edit_time = util.utcnow()


def queue_item(
    item: model.Item,
    user: Optional[model.User],
    tagger: bool = True,
    saucenao: bool = True,
) -> List[model.Job]:
    """Queue auto-tagging of an item; SauceNAO only when it's set up."""
    queued = []
    if tagger:
        queued.append(jobs.enqueue(model.Job.KIND_AUTOTAG, item, user))
    if saucenao and saucenao_enabled():
        queued.append(jobs.enqueue(model.Job.KIND_SAUCENAO, item, user))
    return queued


def get_state(key: str) -> Optional[model.WorkerState]:
    return db.session.get(model.WorkerState, key)


def set_state(key: str, value: Dict[str, Any]) -> None:
    state = get_state(key)
    if not state:
        state = model.WorkerState(key)
        db.session.add(state)
    state.value = value
    state.update_time = util.utcnow()
