#!/usr/bin/env python3
"""The game client's Cyclopedia map pieces the site draws: its satellite view and its houses.

Satellite: the client's `satellite-<scale>-<x>-<y>-<z>-<hash>.bmp.lzma` files are 512 px squares
of the surface floors (0-7) at three zooms: scale 16 covers 256 fields (2 px a field), 32 covers
512 (1 px a field), 64 covers 1024 (half a pixel a field). `x` and `y` count blocks of 32 fields.
Each becomes a lossless WebP (its transparency kept: nothing was drawn there); lossy WebP
halves the colour resolution, which mutes and smears this pixel art.

Houses: `staticdata`'s houses (id 1, name 2, description 3, rent 4, beds 5, entrance 6, size 7,
guildhall 8, town 9, shop 10) and `staticmapdata`'s house areas: a box (origin, size in fields and
floors) and its fields in order floor, column, row, each a record with its items and the count of
empty fields after it. The fields with items are the house; they're kept per floor as runs.

The `.bmp.lzma` files are a 32-byte CipSoft header, then an LZMA-alone stream with its size field
left unset.

Writes:
  public/map/satellite/<scale>/<z>/<x>-<y>.webp   x, y: the tile's top-left field
  public/map/satellite/index.json   {"<scale>": {"fields": n, "tiles": {"<z>": [[x, y]]}}}
  public/map/houses.json    {"houses": [[id, name, town, rent, beds, size, flags, x, y, z]],
                             "areas": {"<id>": [[z, x0, y0, row, col, len, row, col, len, ...]]}}
                            flags: 1 guildhall, 2 shop; areas: per floor, runs from (x0, y0)

Usage (from apps/web):
  python3 scripts/client-map.py \
    ~/Library/Application\\ Support/CipSoft\\ GmbH/Tibia/packages/Tibia.app/Contents/Resources/assets
"""
from __future__ import annotations

import io
import json
import lzma
import re
import shutil
import sys
from pathlib import Path

from PIL import Image

WEB = Path(__file__).resolve().parent.parent
SATELLITE = WEB / "public/map/satellite"
HOUSES = WEB / "public/map/houses.json"
FIELDS = {16: 256, 32: 512, 64: 1024}


def varint(b: bytes, i: int) -> tuple[int, int]:
    v = s = 0
    while True:
        c = b[i]
        i += 1
        v |= (c & 0x7F) << s
        s += 7
        if c < 0x80:
            return v, i


def fields(b: bytes) -> list[tuple[int, object]]:
    out, i = [], 0
    while i < len(b):
        key, i = varint(b, i)
        f, wire = key >> 3, key & 7
        if wire == 0:
            v, i = varint(b, i)
        elif wire == 2:
            n, i = varint(b, i)
            v, i = b[i : i + n], i + n
        elif wire == 5:
            v, i = int.from_bytes(b[i : i + 4], "little"), i + 4
        elif wire == 1:
            v, i = int.from_bytes(b[i : i + 8], "little"), i + 8
        else:
            raise ValueError(f"wire type {wire}")
        out.append((f, v))
    return out


def one(b: bytes) -> dict[int, object]:
    return {f: v for f, v in fields(b)}


def unpack(path: Path) -> Image.Image:
    b = path.read_bytes()[32:]
    b = b[:5] + b"\xff" * 8 + b[13:]
    return Image.open(io.BytesIO(lzma.decompress(b, format=lzma.FORMAT_ALONE)))


def current(assets: Path, kind: str) -> Path:
    """The file `catalog-content.json` names (an update leaves stale hashed files beside it)."""
    catalog = json.loads((assets / "catalog-content.json").read_text())
    return assets / next(e["file"] for e in catalog if e["type"] == kind)


def satellite(assets: Path) -> None:
    if SATELLITE.exists():
        shutil.rmtree(SATELLITE)
    index: dict[str, dict] = {}
    name = re.compile(r"satellite-(\d+)-(\d+)-(\d+)-(\d+)-[0-9a-f]+\.bmp\.lzma$")
    # Several hashes of one tile can sit side by side after an update: keep the newest.
    newest: dict[tuple[int, int, int, int], Path] = {}
    for path in assets.glob("satellite-*.bmp.lzma"):
        m = name.match(path.name)
        if not m:
            continue
        key = tuple(int(g) for g in m.groups())
        if key not in newest or path.stat().st_mtime > newest[key].stat().st_mtime:
            newest[key] = path
    total = 0
    for (scale, bx, by, z), path in sorted(newest.items()):
        x, y = bx * 32, by * 32
        out = SATELLITE / str(scale) / str(z) / f"{x}-{y}.webp"
        out.parent.mkdir(parents=True, exist_ok=True)
        img = unpack(path).convert("RGBA")
        if img.getchannel("A").getextrema()[1] == 0:
            continue
        img.save(out, "WEBP", lossless=True, quality=100, method=6)
        total += out.stat().st_size
        entry = index.setdefault(str(scale), {"fields": FIELDS[scale], "tiles": {}})
        entry["tiles"].setdefault(str(z), []).append([x, y])
    (SATELLITE / "index.json").write_text(json.dumps(index, separators=(",", ":")))
    n = sum(len(t) for e in index.values() for t in e["tiles"].values())
    print(f"{n} satellite tiles, {total / 1e6:.1f} MB → {SATELLITE}")


def text(v) -> str:
    return bytes(v).decode("utf8", "replace").strip() if isinstance(v, (bytes, bytearray)) else ""


def houses(assets: Path) -> None:
    rows = []
    for f, v in fields(current(assets, "staticdata").read_bytes()):
        if f != 4:
            continue
        h = one(v)
        at = one(h[6])
        flags = (1 if h.get(8) else 0) | (2 if h.get(10) else 0)
        rows.append([h[1], text(h.get(2)), text(h.get(9)), h.get(4, 0), h.get(5, 0), h.get(7, 0), flags, at.get(1, 0), at.get(2, 0), at.get(3, 0)])
    rows.sort(key=lambda r: (r[2], r[1], r[0]))

    areas: dict[str, list[list[int]]] = {}
    for f, v in fields(current(assets, "staticmapdata").read_bytes()):
        if f != 1:
            continue
        entry = one(v)
        box = fields(entry[2])
        origin, size = one(box[0][1]), one(box[1][1])
        x0, y0, z0 = origin.get(1, 0), origin.get(2, 0), origin.get(3, 0)
        w, h, d = size.get(1, 0), size.get(2, 0), size.get(3, 1)
        records = fields(one(box[2][1])[2]) if len(box) > 2 else []
        filled: set[int] = set()
        i = 0
        for _, r in records:
            rec = fields(r)
            if any(ff == 1 for ff, _ in rec):
                filled.add(i)
            i += 1 + sum(x for ff, x in rec if ff == 2)
        floors = []
        for z in range(d):
            runs = []
            for row in range(h):
                col = 0
                while col < w:
                    if z * w * h + col * h + row in filled:
                        start = col
                        while col < w and z * w * h + col * h + row in filled:
                            col += 1
                        runs += [row, start, col - start]
                    else:
                        col += 1
            if runs:
                floors.append([z0 + z, x0, y0, *runs])
        areas[str(entry[1])] = floors

    HOUSES.write_text(json.dumps({"houses": rows, "areas": areas}, separators=(",", ":"), ensure_ascii=False))
    print(f"{len(rows)} houses, {len(areas)} areas, {HOUSES.stat().st_size / 1e3:.0f} kB → {HOUSES}")


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    assets = Path(sys.argv[1]).expanduser()
    satellite(assets)
    houses(assets)


if __name__ == "__main__":
    main()
