# @tibiagram/crystal-server

What Crystal Server's world says about the Tibia map (upstream `zimbadev/crystalserver`, at the
commit pinned in `scripts/crystal.ts`), as static data in `data/crystal-server/`: spawns, NPCs,
bosses, and how to get around the map, `links.json` (`LinksFile`), described below.

| Kind       | From                                                                        | Count |
| ---------- | --------------------------------------------------------------------------- | ----: |
| `floor`    | stairs, ramps and holes (items.xml `floorchange`), with the engine's own destinations (`Tile::queryDestination`) | 26,903 |
| `ladder`   | ladders and rope spots: up one floor, one tile south (`Position:moveUpstairs`) | 3,699 |
| `teleport` | map items with a teleport destination, and the magic forcefields `teleport.lua` gives a `destination` (1,573 teleport items with none in the map are left out) | 911 |
| `script`   | levers, magic walls, `:position()` events, `[Position] = Position` maps, multi-line config rows, `BossLever` entries, and startup-table ids joined with quest scripts | 1,979 |
| `tool`     | closed passages a tool opens (a shovel on a stone pile, a closed trapdoor), to the floor change behind them | 243 |
| `travel`   | NPC travel (boats, carpets) and direct NPC `teleportTo()` calls: from the NPC's spot to each destination | 276 |
| `levitate` | `exani hur "up"` / `"down"` ledges across open air (`levitate.lua` rules: no ceilings, no houses/floor changes/walls/railings, never crossing `z = 7 ↔ 8`), deduplicated per pocket pair | 4,734 |

Also included: `doors`, the 10,524 tiles holding a door, which a minimap may draw as wall.

Crystal is a community rebuild of the real map, so the links are evidence, not truth.
`script` and `travel` come from reading Lua with patterns. `packages/subareas` measures each
kind before using it.

```sh
bun run build   # sparse checkout in .cache/crystalserver (~60 MB), then generated/links.json
```
