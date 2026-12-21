"""Download Danbooru's tag group wiki pages and the WD tagger's tag list.

Run with plain Python 3 (no packages needed):

    python scripts/fetch-danbooru-tag-groups.py OUT_DIR

Then build the map with scripts/build-tag-category-map.py.

Writes OUT_DIR/tag_groups.json ({page title: wiki body}) and
OUT_DIR/selected_tags.csv. Throttled to about one request per second.
"""

import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

UA = "pinako-tag-map/1.0"
WIKI = "https://danbooru.donmai.us/wiki_pages/%s.json"
TAGS_CSV = (
    "https://huggingface.co/SmilingWolf/wd-eva02-large-tagger-v3"
    "/resolve/main/selected_tags.csv"
)
LINK = re.compile(r"\[\[([^\]|]+)(?:\|[^\]]*)?\]\]")


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=30) as res:
                return res.read()
        except Exception as ex:  # noqa: BLE001
            print("retry", url, ex)
            time.sleep(3 * (attempt + 1))
    raise RuntimeError("failed: " + url)


def slug(title: str) -> str:
    return urllib.parse.quote(title.strip().lower().replace(" ", "_"))


def main() -> None:
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    os.makedirs(out, exist_ok=True)
    pages = {}
    todo = ["tag_groups"]
    while todo:
        title = todo.pop(0)
        key = title.strip().lower().replace(" ", "_")
        if key in pages:
            continue
        try:
            body = json.loads(get(WIKI % slug(title))).get("body", "")
        except Exception as ex:  # noqa: BLE001
            print("skip", title, ex)
            pages[key] = None
            continue
        pages[key] = body
        print(len(pages), key)
        for link in LINK.findall(body):
            norm = link.strip().lower().replace(" ", "_")
            if norm in pages or norm in todo:
                continue
            # list pages are followed only from tag group pages
            if norm.startswith("tag_group:") or (
                norm.startswith("list_of_")
                and (key.startswith("tag_group:") or key == "tag_groups")
            ):
                todo.append(norm)
        time.sleep(1)
    with open(
        os.path.join(out, "tag_groups.json"), "w", encoding="utf-8"
    ) as f:
        json.dump(pages, f, ensure_ascii=False, indent=0)
    with open(os.path.join(out, "selected_tags.csv"), "wb") as f:
        f.write(get(TAGS_CSV))
    print("done:", len(pages), "pages")


if __name__ == "__main__":
    main()
