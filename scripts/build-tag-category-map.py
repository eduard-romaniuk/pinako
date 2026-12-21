"""Build the auto-tagger's tag -> category map from Danbooru's tag groups.

    python scripts/fetch-danbooru-tag-groups.py SRC
    python scripts/build-tag-category-map.py SRC

reads SRC/tag_groups.json and SRC/selected_tags.csv (from the fetch
script) and writes server/pinako/data/tag_categories.json. Only
General tags the WD tagger knows are kept. GROUPS below says which
Danbooru tag groups feed which Pinako category; when a tag is in several,
the first category in GROUPS wins.
"""

import csv
import json
import os
import re
import sys
from datetime import date

GROUPS = [
    ("Hair", ["hair", "hair_color", "hair_styles"]),
    ("Face", ["face_tags", "eyes_tags", "makeup"]),
    (
        "Clothing",
        [
            "attire",
            "accessories",
            "cultural_clothing",
            "eyewear",
            "fashion_style",
            "handwear",
            "headwear",
            "legwear",
            "neck_and_neckwear",
            "sexual_attire",
            "sleeves",
            "covering",
            "list_of_hats",
            "list_of_uniforms",
            "list_of_western_historical_clothing",
            "list_of_armor",
        ],
    ),
    (
        "Adult",
        [
            "sex_acts",
            "sexual_positions",
            "bdsm_and_torture",
            "simulated_sex_acts",
            "sex_objects",
        ],
    ),
    ("Pose", ["posture", "gestures", "list_of_poses"]),
    (
        "Action",
        [
            "verbs_and_gerunds",
            "holding_tags",
            "dances",
            "list_of_game_activities",
        ],
    ),
    (
        "Background",
        ["backgrounds", "locations", "real_world_locations", "water", "fire"],
    ),
    (
        "Creatures",
        [
            "list_of_animals",
            "list_of_real_life_animals",
            "birds",
            "cats",
            "dogs",
            "legendary_creatures",
        ],
    ),
    (
        "Objects",
        [
            "audio_tags",
            "cards",
            "doors_and_gates",
            "technology",
            "food_tags",
            "flowers",
            "board_games",
            "sports",
            "list_of_weapons",
            "list_of_airplanes",
            "list_of_ground_vehicles",
            "list_of_helicopters",
            "list_of_ships",
            "list_of_microphones",
        ],
    ),
    (
        "Body",
        [
            "body_parts",
            "ass",
            "breasts_tags",
            "ears_tags",
            "feet",
            "hands",
            "shoulders",
            "skin_color",
            "wings",
            "pussy",
            "nudity",
        ],
    ),
    (
        "Composition",
        [
            "image_composition",
            "focus_tags",
            "character_count",
            "lighting",
            "colors",
            "censorship",
            "artistic_license",
            "visual_aesthetic",
            "prints",
            "patterns",
            "text",
            "symbols",
        ],
    ),
]
# common tags the tag group pages don't link to directly
EXTRA = {
    "Hair": "braid ponytail hair_bun twin_braids side_ponytail sidelocks "
    "double_bun single_braid low_ponytail high_ponytail hair_over_one_eye "
    "bangs blunt_bangs swept_bangs parted_bangs hair_flower hair_bow",
    "Face": "closed_mouth teeth tongue tongue_out upper_teeth_only saliva "
    "mole_under_eye fang fangs parted_lips tears crying grin frown pout "
    "expressionless sweatdrop half-closed_eyes one_eye_closed wink",
    "Clothing": "jewelry earrings necklace bracelet ring choker underwear "
    "uniform see-through highleg clothes_lift official_alternate_costume "
    "alternate_costume barefoot no_shoes shoes boots socks bra",
    "Pose": "hand_up hands_up arms_up arm_up hand_on_hip hands_on_hips "
    "head_tilt looking_back looking_to_the_side looking_away looking_down "
    "looking_up",
    "Background": "sky blue_sky cloud cloudy_sky outdoors indoors day night "
    "night_sky sunset tree grass building window water snow rain",
    "Body": "horns halo mole skindentation muscular abs thighs thick_thighs "
    "fingernails toenails",
    "Objects": "bed pillow book cup phone flower petals umbrella bag sword "
    "weapon gun chair table",
    "Composition": "chibi solo_focus close-up from_above from_below from_side "
    "from_behind profile portrait cowboy_shot",
    "Creatures": "pokemon_(creature) animal cat dog bird",
    "Adult": "hetero",
}
# a tag ending in one of these goes in that category when nothing else
# placed it, e.g. black_thighhighs, red_bow, fox_tail
SUFFIXES = [
    ("Hair", ["_hair", "_braid", "_ponytail", "_bangs", "_hairband"]),
    ("Face", ["_eyes", "_pupils", "_mouth", "_eyebrows", "_eyelashes"]),
    (
        "Clothing",
        [
            "_footwear",
            "_headwear",
            "_legwear",
            "_thighhighs",
            "_pantyhose",
            "_dress",
            "_shirt",
            "_skirt",
            "_jacket",
            "_panties",
            "_bikini",
            "_bow",
            "_ribbon",
            "_gloves",
            "_shorts",
            "_pants",
            "_swimsuit",
            "_kimono",
            "_uniform",
            "_coat",
            "_hat",
            "_sleeves",
            "_necktie",
            "_bra",
            "_shoes",
            "_boots",
            "_socks",
            "_scarf",
            "_cape",
            "_hoodie",
            "_sweater",
            "_vest",
            "_apron",
            "_leotard",
            "_bowtie",
            "_neckerchief",
            "_collar",
            "_belt",
            "_earrings",
            "_choker",
            "_sailor_collar",
            "_serafuku",
            "_bodysuit",
            "_cloak",
            "_robe",
            "_armor",
            "_mask",
            "_hood",
            "_clothes",
            "_outfit",
            "_costume",
            "_hairclip",
            "_sandals",
            "_kneehighs",
            "_capelet",
            "_crown",
        ],
    ),
    ("Background", ["_background", "_sky"]),
    ("Body", ["_tail", "_ears", "_wings", "_horns", "_breasts", "_skin"]),
    ("Composition", ["_focus", "_theme", "_border"]),
]
PREFIXES = [("Action", ["holding_", "eating_", "drinking_"])]
LINK = re.compile(r"\[\[([^\]|]+)(?:\|[^\]]*)?\]\]")
OUT = os.path.join(
    os.path.dirname(__file__),
    "..",
    "server",
    "pinako",
    "data",
    "tag_categories.json",
)


def norm(name: str) -> str:
    return name.strip().lower().replace(" ", "_")


def main() -> None:
    src = sys.argv[1] if len(sys.argv) > 1 else "."
    with open(os.path.join(src, "tag_groups.json"), encoding="utf-8") as f:
        pages = json.load(f)
    with open(os.path.join(src, "selected_tags.csv"), encoding="utf-8") as f:
        general = {
            row["name"] for row in csv.DictReader(f) if row["category"] == "0"
        }
    tags = {}
    counts = {}
    for category, groups in GROUPS:
        counts[category] = 0
        for group in groups:
            key = (
                group if group.startswith("list_of_") else "tag_group:" + group
            )
            body = pages.get(key)
            if body is None:
                print("missing page:", key)
                continue
            for link in LINK.findall(body):
                name = norm(link)
                if name in general and name not in tags:
                    tags[name] = category
                    counts[category] += 1
    for category, names in EXTRA.items():
        for name in names.split():
            if name in general and name not in tags:
                tags[name] = category
                counts[category] += 1
    for name in sorted(general - set(tags)):
        found = None
        for category, ends in SUFFIXES:
            if any(name.endswith(end) for end in ends):
                found = category
                break
        for category, starts in PREFIXES:
            if any(name.startswith(start) for start in starts):
                found = category
        if found:
            tags[name] = found
            counts[found] += 1
    out = {
        "about": (
            "Tag -> General category for auto tags, built from Danbooru's "
            "tag groups by scripts/build-tag-category-map.py on %s. "
            "Override single tags with autotag.category_map in config."
        )
        % date.today().isoformat(),
        "categories": [c for c, _ in GROUPS],
        "tags": dict(sorted(tags.items())),
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("%d of %d general tags mapped" % (len(tags), len(general)))
    for category, count in counts.items():
        print("  %-12s %d" % (category, count))


if __name__ == "__main__":
    main()
