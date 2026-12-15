#!/usr/bin/env python3
"""The Cyclopedia's items, as the game client lists them: every object with the Market flag that
trades as itself, with its Market category, its upgrade classification, the client's description
and the NPCs that sell or buy it (name, place, price, and the currency when it isn't gold). Each
category's pictures go into an atlas of their own, so the items tool loads only the one it shows.

Writes:
  public/cyclopedia/items.json       {"npcs": [[name, place]], "currencies": {id: name},
                                      "items": [[id, name, category, classification, description,
                                                 cell, sells, buys]]}
                                     sells / buys: [[npc index, price, currency id or 0]]
  public/cyclopedia/items-<category>.webp  32 px cells, COLS per row, in the items' order

Usage (from apps/web):
  python3 scripts/cyclopedia-items.py \
    ~/Library/Application\\ Support/CipSoft\\ GmbH/Tibia/packages/Tibia.app/Contents/Resources/assets
"""
from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path

from PIL import Image

WEB = Path(__file__).resolve().parent.parent
DATA = WEB / "public/cyclopedia/items.json"
DEST = WEB / "public/cyclopedia"
SIZE = 32
COLS = 16

_spec = importlib.util.spec_from_file_location("item_sprite", Path(__file__).with_name("item-sprite.py"))
sprite = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sprite)  # type: ignore[union-attr]

# Appearance and AppearanceFlags field numbers (appearances.proto).
F_ID, F_GROUP, F_FLAGS, F_NAME, F_DESC = 1, 2, 3, 4, 5
FLAG_MARKET, FLAG_NPC, FLAG_CLASSIFICATION = 36, 40, 48


def message(b: bytes) -> dict[int, list]:
    out: dict[int, list] = {}
    for f, _, v in sprite.fields(b):
        out.setdefault(f, []).append(v)
    return out


def text(v) -> str:
    return bytes(v).decode("utf8", "replace").strip()


def first_sprite(group: bytes) -> int | None:
    info = next((x for h, _, x in sprite.fields(group) if h == 3), None)
    if info is None:
        return None
    for h, w, x in sprite.fields(info):
        if h == 5:
            return sprite.varint(x, 0)[0] if w == 2 else x
    return None


def main() -> None:
    assets = Path(sys.argv[1])
    catalog = json.loads((assets / "catalog-content.json").read_text())
    app = next(x for x in catalog if x["type"] == "appearances")

    names: dict[int, str] = {}
    sprites: dict[int, int] = {}
    listed: list[dict] = []
    for f, _, obj in sprite.fields((assets / app["file"]).read_bytes()):
        if f != 1:
            continue
        o = message(obj)
        oid = o.get(F_ID, [None])[0]
        if oid is None:
            continue
        if F_NAME in o:
            names[oid] = text(o[F_NAME][0])
        if F_GROUP in o:
            s = first_sprite(o[F_GROUP][0])
            if s is not None:
                sprites[oid] = s
        if F_FLAGS not in o:
            continue
        flags = message(o[F_FLAGS][0])
        if FLAG_MARKET not in flags:
            continue
        market = message(flags[FLAG_MARKET][0])
        # A variant that trades as another object is that object in the Cyclopedia.
        if market.get(2, [oid])[0] != oid or not names.get(oid):
            continue
        npcs = []
        for raw in flags.get(FLAG_NPC, []):
            n = message(raw)
            npcs.append(
                (
                    text(n.get(1, [b""])[0]),
                    text(n.get(2, [b""])[0]),
                    n.get(3, [0])[0],
                    n.get(4, [0])[0],
                    n.get(5, [0])[0],
                )
            )
        cls = message(flags[FLAG_CLASSIFICATION][0]).get(1, [0])[0] if FLAG_CLASSIFICATION in flags else 0
        listed.append(
            {
                "id": oid,
                "name": names[oid],
                "category": market.get(1, [9])[0],
                "show": market.get(3, [oid])[0],
                "classification": cls,
                "description": text(o[F_DESC][0]) if F_DESC in o else "",
                "npcs": npcs,
            }
        )

    listed.sort(key=lambda i: (i["category"], i["name"].lower(), i["id"]))

    npc_index: dict[tuple[str, str], int] = {}
    currencies: dict[int, str] = {}

    def npc(name: str, place: str) -> int:
        return npc_index.setdefault((name, place), len(npc_index))

    sheets = [x for x in catalog if x["type"] == "sprite"]
    cache: dict[str, Image.Image] = {}

    def tile(sid: int) -> Image.Image:
        sheet = next(x for x in sheets if x["firstspriteid"] <= sid <= x["lastspriteid"])
        if sheet["file"] not in cache:
            cache[sheet["file"]] = sprite.sheet_image(assets / sheet["file"])
        img = cache[sheet["file"]]
        tw, th = sprite.TILE[sheet["spritetype"]]
        cols, k = img.width // tw, sid - sheet["firstspriteid"]
        return img.crop(((k % cols) * tw, (k // cols) * th, (k % cols + 1) * tw, (k // cols + 1) * th))

    by_category: dict[int, list[dict]] = {}
    for item in listed:
        by_category.setdefault(item["category"], []).append(item)

    DEST.mkdir(parents=True, exist_ok=True)
    for old in DEST.glob("items-*.webp"):
        old.unlink()
    rows_out = []
    for category, items in by_category.items():
        rows = (len(items) + COLS - 1) // COLS
        atlas = Image.new("RGBA", (COLS * SIZE, rows * SIZE))
        for cell, item in enumerate(items):
            sid = sprites.get(item["show"], sprites.get(item["id"]))
            if sid is not None:
                t = tile(sid)
                if t.width > SIZE or t.height > SIZE:
                    box = t.getbbox()
                    t = t.crop(box) if box else t
                    t.thumbnail((SIZE, SIZE), Image.LANCZOS)
                # Sprites sit in the bottom-right of their tile, as the client draws them.
                atlas.alpha_composite(t, ((cell % COLS) * SIZE + SIZE - t.width, (cell // COLS) * SIZE + SIZE - t.height))
            sells, buys = [], []
            for name, place, sale, buy, currency in item["npcs"]:
                if currency:
                    currencies[currency] = names.get(currency, str(currency))
                if sale:
                    sells.append([npc(name, place), sale, currency])
                if buy:
                    buys.append([npc(name, place), buy, currency])
            rows_out.append(
                [item["id"], item["name"], category, item["classification"], item["description"], cell, sells, buys]
            )
        atlas.save(DEST / f"items-{category}.webp", lossless=True, method=6)

    out = {
        "size": SIZE,
        "cols": COLS,
        "npcs": [list(k) for k in npc_index],
        "currencies": {str(k): v for k, v in sorted(currencies.items())},
        "items": rows_out,
    }
    DATA.write_text(json.dumps(out, separators=(",", ":"), ensure_ascii=False) + "\n")
    print(f"{len(rows_out)} items in {len(by_category)} categories, {len(npc_index)} NPC places")


if __name__ == "__main__":
    main()
