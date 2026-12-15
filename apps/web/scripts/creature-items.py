#!/usr/bin/env python3
"""Cut the picture of every creature the client draws as an item (`lookEx`: Megasylvan Yselda, Cake
Golem, Realityquake…), which have no outfit frames for the look atlases.

Reads the `lookEx` item ids from `data/tibia-client/staticdata.json` and writes each item's first
sprite, cropped to what's drawn, to `public/outfits/items/<item id>.png`. `outfit-sprites.py` lists
which race id uses which item (`creatures.json` → `item`); MonsterArt shows the picture.

Usage (from apps/web):
  python3 scripts/creature-items.py \\
    ~/Library/Application\\ Support/CipSoft\\ GmbH/Tibia/packages/Tibia.app/Contents/Resources/assets
"""
from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent
CLIENT_IDS = WEB.parent.parent / "data/tibia-client/staticdata.json"
DEST = WEB / "public/outfits/items"

# The sprite reading lives in item-sprite.py (a hyphenated name, so loaded by path).
_spec = importlib.util.spec_from_file_location("item_sprite", Path(__file__).with_name("item-sprite.py"))
sprite = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sprite)  # type: ignore[union-attr]


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    assets = Path(sys.argv[1]).expanduser()
    raw = json.loads(CLIENT_IDS.read_text())
    items = sorted({int(r["lookEx"]) for t in ("monster", "boss") for r in raw.get(t) or [] if r.get("lookEx")})
    catalog = json.loads((assets / "catalog-content.json").read_text())
    appearances = (assets / next(x for x in catalog if x["type"] == "appearances")["file"]).read_bytes()
    sheets: dict[str, object] = {}
    DEST.mkdir(parents=True, exist_ok=True)
    written = 0
    for item in items:
        sid = sprite.sprite_ids(appearances, item)[0]
        sheet = next(x for x in catalog if x["type"] == "sprite" and x["firstspriteid"] <= sid <= x["lastspriteid"])
        if sheet["file"] not in sheets:
            sheets[sheet["file"]] = sprite.sheet_image(assets / sheet["file"])
        img = sheets[sheet["file"]]
        tw, th = sprite.TILE[sheet["spritetype"]]
        cols, k = img.width // tw, sid - sheet["firstspriteid"]
        tile = img.crop(((k % cols) * tw, (k // cols) * th, (k % cols + 1) * tw, (k // cols + 1) * th))
        box = tile.getbbox()
        if not box:  # an invisible item (Planestrider): MonsterArt keeps the monogram
            continue
        tile.crop(box).save(DEST / f"{item}.png", optimize=True)
        written += 1
    print(f"{written} of {len(items)} creature items written to {DEST}")


if __name__ == "__main__":
    main()
