# @tibiagram/subareas

Where each Cyclopedia subarea lies on every floor, as an estimate we can measure.

CipSoft's client ships a shape (mask) only for the 212 subareas it draws on floor 7. The
other 233, and every floor off the surface, have no shape anywhere in the client. Its static
data and minimap (floors 0–7) have nothing more on subareas either. This workspace grows the
rest from what we do know, and scores the method against what CipSoft does publish.

## Method

The whole recipe is `scripts/recipe.ts`: `build.ts` writes what it grows and `evaluate.ts` scores
the same code, so a score always describes what ships.

1. **Walkable world**: TibiaMaps' floor images (built from real client minimaps), merged with
   the local Tibia client's own minimap folder when there is one.
   - Grey path pixels are walkable.
   - Small yellow patches (≤ 12 tiles) on the map are floor changes (stairs, ladders, holes,
     rope spots). Larger yellow patches are terrain.
   - A floor change links to the floor changes facing it (within 2 tiles) one floor up and
     down.
   - Crystal Server's teleports (`@tibiagram/crystal-server`) are one-way links.
   - Doors stay as the minimap drew them: a closed door is rock to the walk (below). Opening
     Crystal's 7,647 door tiles cost 15 hidden NPCs (Lower Glooth Factory East, Isle of Ada
     Bastion, Beregar: their NPCs stand behind doors their neighbours then walk through).
   - Crystal Server's stairs, holes and ladders are links too, wherever the minimap didn't draw
     facing floor changes at both ends (`unmarked: true` checks both ends within `linkReach = 2`,
     recovering ~1,165 half-marked stairs/holes in addition to the ~6,300 unmarked ones).
2. **Starts**:
   - CipSoft's floor-7 masks, as they are.
   - map.dat's subarea labels, and its NPCs, each tagged with a subarea.
   - 150 steps behind those, so official starts win wherever they compete (event/placeholder
     subareas like `azzilon - events` and `Water` are excluded from wiki/creature starts):
     - TibiaWiki pins: `{{Mapper Coords}}` and legacy `Mapper?coords=` URLs in the infobox
       `location` (multiline) of the subarea's wiki page, plus contextual bestiary coordinates for
       umbrella pages (`Fiehonja`, `Rathleton Fungi Sewers`, `The Void Underground`). The page is
       found via TibiaWiki's "Cyclopedia/Map Areas" table, exact/digit/area-stripped names, or
       masked-sibling prefix substitution (`Castle Catacombs` + `Azzilon Castle` → `Azzilon
       Catacombs`), rejecting non-place infoboxes (`Infobox Creature/Boss/NPC/Item`) while keeping
       valid non-infobox place pages (`Poacher Caves`, `The Void`). Section redirects (`Lower
       Glooth Factory East/South/West` → `Oramond Factory Raids#...`) and shared-page `== Section
       ==` headings (`Secret Library` ×4) keep each section's creatures apart. A unique floor-7
       pin on another subarea's mask marks an entrance and follows real player links off floor 7
       (`CHANGE` facing floor links, Crystal stairs/scripts/tools/levitate, or a one-way exit
       teleport landing right beside the surface entrance, such as `Frozen Trench`'s Tyrsung dive)
       rather than blindly dropping through rock to `z+1`. Unstarted subareas whose wiki page
       explicitly states `"under/below [[Host]]"` (`Isle of Ada - Bloodfire Gorge` below `Stag
       Bastion`) likewise follow only real descending player links from `Host`'s floor-7 mask when
       they lead into one unambiguous underground pocket.
     - **Creature fingerprints**: for each maskless non-event subarea, the pockets whose Crystal
       Server spawns match its TibiaWiki creature list (including raw bestiary links for pages that
       don't exist yet, like `Podzilla Bottom`). Each subarea's search is scoped to its own known
       locations (`subareaBoxes`: own mask, official points, or own pins ±128, or a masked
       prefix-sibling's mask ±16 like `Issavi Sewers` → `Issavi`), falling back to its Cyclopedia
       area only when unplaced, and restricted underground (`z > 7`) unless the subarea has
       above-ground evidence.
     - **Signature creatures**: a creature only one subarea's wiki list names puts a start at each
       of its Crystal Server spawns and boss positions (`bosses.json`). This places Netherworld,
       Putrefactory, Gloom Pillars, Darklight Core, Jaded Roots, Crystal Enigma, Monster Graveyard,
       Castle Catacombs, Radiant Ascendancy, and all four Secret Library sections. One outside a
       subarea's own known location starts 300 behind instead of 150.
   - Only for a subarea nothing above starts: shared entrance pins as a last resort.
3. **Growth**: exact multi-tier Dijkstra (`grow.ts`) over walkable tiles: a step costs 2, a
   diagonal 3, and a floor change or link 40.
   - Rock traversal costs 250 a tile and is capped at `maxWallSteps = 4` consecutive wall tiles,
     preventing cross-ocean steals while cutting runtime ~4×.
   - Masked subareas standing over (or within 16 tiles of) an underground maskless official
     label/NPC pay 200 **only when stepping down** (`downFloorCostOf`, never penalizing climbing up
     to towers/rooftops). Partitioning seeds by cost tier guarantees a lower-cost subarea arriving
     later at a staircase still beats a penalized one on the floor below.
   - Walkable reachability (`walkableReach`, exact BFS ignoring walls) determines which pockets
     walking truly never reached (`rock`), independent of wall-hop shortcuts.
4. **Ways in**: Crystal's other links (scripted moves, NPC travel, tool-opened holes, marked
   climbs, `exani hur "up"`/`"down"` levitate ledges across open air, and closed Crystal doors
   across `WALL` tiles) join wherever they lead from genuinely walked ground into a genuinely
   cut-off pocket off the surface, iterated up to 3 rounds via fast BFS before running Dijkstra.
   They live in `spareJumps` and pay `spareCost = 160` (vs `40` for open stairs/ladders and `250`
   for rock), so they open sealed caves (Fibula z9/z10, Isle of Destiny, Oramond Catacombs) and
   `exani hur` cliffs without outracing normal staircases (cutting rock-only off-surface tiles from
   677,459 to 438,227).
5. **Post-growth classification** (`src/complexes.ts`):
   - **Pocket vote**: underground (`z > 7`), each pocket goes wholly to its majority unless two
     official starts stand in it; above ground (`z < 7`, `voteAboveGround`), pockets spanning
     multiple floor-7 masks keep the growth's split.
   - **Who lives there**: `creatureMatcher` reassigns cut-off or mismatched caves using each
     subarea's localized `subareaBoxes` and floor scope.
   - **Unlabelled fallback** (`fillUnlabelled`): pockets beyond `maxWallSteps` inherit from the
     adjacent vertical floor (`z − 1` / `z + 1`), then the floor-7 surface mask, and finally the
     nearest labelled same-floor tile.
   - **Cave-complex classification** (`classifyComplexes`): over stair-connected underground cave
     complexes (`CHANGE` tiles + unmarked physical stairs/ladders, never teleports/doors):
     1. *Inside-cave evidence*: if a masked surface subarea holds a complex with no official or
        wiki start of its own inside it, maskless wiki starts inside the complex win.
     2. *Complex-level creatures*: spawns aggregated over the entire stair-connected complex are
        scored by length-normalized log-likelihood (margin 1.5), recovering whole cave systems
        such as Maze of the Lost Souls.
     3. *Underground siblings*: an unplaced maskless sibling named `<X> Underground*` / `Deeper <X>`
        / `<X> Catacombs` claims underground (`z > 7`) caves held by `<X>` without official starts
        (Dawnport Underground Dungeons).
     4. *Event subareas*: event/placeholder subareas (`azzilon - events`) yield underground pockets
        without official starts to the real subarea in the same complex.
6. **Rescue**: a subarea whose starts all lost every tile to stronger ones gets them as official
   starts and regrows once, keeping only the pockets its starts stand in.
7. A mask with no walkable tile (sea or rock outlines: Krailos, Southern Darama, and Great
   Expedition Island, which no minimap has explored) keeps its mask tiles on floor 7.

Each subarea records what its shape rests on (`basis`): `mask`, `official` (map.dat points)
or `wiki` (pins or creatures only). **424 of the 445 subareas get a shape** (all 212 masks, 74
from map.dat points, 138 from the wiki), up from 411 (and 381 before that). `WHY=<ids> bun run
build` prints each start of those subareas and who ended up with its tile.

The other 34 (`LOST=1 WHY=… bun run build`):

- No start at all: nothing in map.dat, TibiaWiki or Crystal Server points inside them.
  - No wiki page of their own, or one with neither a pin nor a creature of its own: Zao
    Underground, Lava Grotto, Rathleton Fungi Sewers and Slime Pits, Dawnport High Hills,
    Poacher Lair (its page pins only the entrance), Abandoned Headquarters, The Void
    Underground, Deathling Menace, Quirefang, Iksupan Passages, Podzilla Bottom, Events and
    Challenges, Castle Catacombs, Azzilon Challenges, Rattica Underbelly, Frozen Trench.
  - A wiki page shared with siblings: Drowned Library, Blue Grotto, Hatchery, Deepling Mining
    Area and Ancestorial Grounds (all "Fiehonja").
  - Event places: Changing Grounds, Dawnport Pier, Tibiadrome, 25years, TTT Time Traveling
    Tourist, Venore Storehouse, Sheepnado, Here Be Monsters.
- A start in the wrong place, which loses every tile: Lower Glooth Factory West (its wiki pin is
  on floor 13, the factory on 15), Secret Library Energy and Ice Sections (the four sections share the library's
  entrance pin on the Isle of the Kings; Earth and Fire keep shapes, Fire's probably wrong).

## Measured accuracy

`bun run evaluate:recipe` (NPCs) and `bun run evaluate:intibia` (intibia.com's zones) score the
recipe. `--set floorCost=60,wikiHead=100` tries other numbers; any other idea is a change to
`recipe.ts`, scored before and after.

**Off the surface**: map.dat tags each of its ~1,300 NPCs with a subarea, and 400 of them
stand underground. The NPCs are split into 5 groups by (subarea, floor), and each group is
hidden in turn and predicted from everything else (a hidden NPC doesn't count for the sibling rule
either). This is harsher than production, which keeps every NPC:

| NPCs                          | Right (this method) | Previous (2026-12-16) | Before (2026-12-15) | Right (surface mask above, the old rule) |
| ----------------------------- | ------------------: | --------------------: | ------------------: | ---------------------------------------: |
| Above floor 7, masked         |   95.1% (365 / 384) |     93.8% (360 / 384) |   93.2% (358 / 384) |                                      80% |
| Below floor 7, masked         |   72.0% (113 / 157) |     75.0% (120 / 160) |   70.6% (113 / 160) |                                      40% |
| Below floor 7, maskless       |   68.6% (162 / 236) |     69.5% (164 / 236) |   55.9% (132 / 236) |                                       0% |
| All                           | 88.2% (1126 / 1277) |   88.5% (1130 / 1277) | 85.2% (1088 / 1277) |                                        — |

Hidden NPCs whose subarea nothing else starts fell from 39 to 16 underground.

How each step moved the "all" figure:

| Step                                   | All (NPCs) | intibia: tiles right, median per subarea |
| -------------------------------------- | --: | --: |
| Walk from labels, NPCs and masks       | 64% |
| + islands                              | 79% |
| + wiki pins behind a head start        | 80% |
| + pocket vote                          | 81% |
| + creature fingerprints                | 83% |
| + teleports                            | 85% |
| + doors                                | 85.2% | 65.8%, 70.6% |
| + rock at 250 a tile                   | 85.9% | 66.6%, 71.8% |
| + masked over maskless: floors at 200  | 86.3% | 69.0%, 83.0% |
| + signature creatures                  | 86.8% | 75.4%, 95.0% |
| TibiaWiki refetched (2026-12-15)       | 86.7% | 75.4%, 95.0% |
| + rescue                               | 86.4% | 75.4%, 95.0% |
| + entrance pins as a last resort       | 86.4% | 75.6%, 95.4% |
| wiki pages by "Cyclopedia/Map Areas"   | 86.5% | 75.7%, 95.4% |
| + links cost at least the floor cost   | 86.5% | 75.7%, 95.4% |
| + Crystal's stairs the minimap misses  | 86.8% | 77.4%, 97.1% |
| − islands (nothing left to fill)       | 86.8% | 77.4%, 97.1% |
| − doors                                | 87.9% | 77.1%, 97.7% |
| hidden NPCs out of the sibling rule    | 87.4% | 77.1%, 97.7% |
| + popular-name pins (Map Areas)        | 87.4% | 76.3%, 97.1% (wider key, below) |
| + who lives there (cut-off pockets)    | 87.5% | 77.3%, 98.0% (wider key) |
| + ways in                              | 87.7% | 78.6%, 97.9% (wider key) |
| rescue confined to its pockets         | 87.8% | 79.3%, 97.9% (wider key) |
| + who lives there (walked, maskless)   | 87.8% | 80.8%, 97.7% (wider key) |
| ways in landing on a floor change      | 87.9% | 80.9%, 97.7% (wider key) |
| areas as separate boxes + wiki pins    | 87.9% | 81.3%, 97.7% (wider key) |
| signatures outside their area 300 back | 88.0% | 81.3%, 97.7% (wider key) |
| fingerprint ties to the shorter fit    | 88.1% | 81.8%, 97.9% (wider key) |
| (key: wiki redirects, 505 zones)       | 88.1% | 82.2%, 98.2% |
| wiki pins 128 tiles into their area    | 88.5% | 82.3%, 98.6% |
| + wiki sections/coords, exact 2-tier Dijkstra & BFS reach, `maxWallSteps=4`, `subareaBoxes` locality, expanded Crystal scripts + `exani hur` levitate + closed doors in `waysIn` (`spareCost=160`), strict link-based entrances, and stair-connected cave-complex classification | **88.2%** | **90.3% (90.1% tile-indep), med 99.9%, mean 82.5% (140/191 ≥ 90%)** |

"Hidden NPCs out of the sibling rule" changes only the test: until then a hidden NPC still placed its subarea under a
mask for the sibling rule, worth 7 NPCs. Taking each remaining step out again (2026-12-15, with
doors): pocket vote 1098 NPCs and 76.3%, 92.2%; fingerprints 1076 and 74.7%, 93.1%; signatures
1103 and 73.6%, 95.0%; sibling rule 1104 and 75.0%, 94.5%; rescue 1112 and 77.3%, 96.6%
(entrance pins matter only with rescue). Fingerprints cost the masked subareas 8 points on
intibia (65.9% vs 74.1%), but of their 181 starts intibia names, the 28 it disagrees with are
mostly finer Cyclopedia names for caves intibia lumps into the surface (Lycanthrope Grounds in
"Grimvale", Chyllfroest Lost World in "Inukaya", Maze of the Lost Souls in "Folda"); signature
starts agree 7,420 to 9.

Rescue as first written cost 4 hidden NPCs (1107 → 1103) and kept 7 subareas the build would otherwise drop; confined to its pockets it costs none.

**Against intibia.com** (`--experiment intibia`): intibia.com draws its own zones for places off
the surface (its floor-7 zones are CipSoft's masks, from a client older than ours: Red Gullet,
Darkfire Gorge and Onyx Massif are missing). They were collected once into
`.cache/intibia-zones.json` (`scripts/intibia.ts --from` dedupes a raw dump; it fetches nothing,
as intibia's robots.txt disallows `/api/`). They are a local reference only: they never feed the
build and never go into `data/` or the site. `scripts/intibia-key.ts` maps each intibia location to a subarea:

- by its floor-7 piece matching a mask: 186 locations;
- by name, with the depth dropped ("Hellgate -4" → Hellgate): 395;
- by a name holding the other ("Sunken Quarter" → Yalahar Sunken Quarter): 51;
- by TibiaWiki: its name is a subarea's wiki page or a popular name the Map Areas table gives it
  ("Abandoned Sewers" → Oramond Catacombs, "Stag Bastion" → Isle of Ada - Bastion, "Haunted
  Tomb" → Haunted Nexus), or the wiki redirects it to one (`scripts/intibia-redirects.ts`, asked
  once: "Orc Fortress" → Ulderek's Rock, which the loose name match had given to Zao Orc
  Fortress): 105, with their spots;
- by its parent dungeon: 3;
- the other 203 by where most of their tiles grow. That leans on our own growth, so it is frozen
  (`.cache/intibia-key.json`) and the decisions below use only the first five ("independent").

Intibia's places are hunting spots, not Cyclopedia subareas. "Maze of Lost Souls -2" lies in
Carlin Underground and "-6" in Black Sphinx Estate, so the overlap-mapped zones are context, not
truth. Scores are on the walkable tiles some zone covers, off floor 7:

| Independent zones (408 subarea-floors, 151 subareas) | Tiles right | Median IoU per subarea | Before (2026-12-15) |
| ----------------------------------------------------- | ----------: | ---------------------: | ------------------: |
| All                                                   |       77.1% |                  97.7% |        65.8%, 70.6% |
| Masked (42 subareas)                                  |       65.4% |                  91.9% |        52.6%, 55.4% |
| Maskless (109 subareas)                               |       80.4% |                  98.2% |        69.4%, 73.3% |

Mapping by TibiaWiki too widens the independent key to 499 subarea-floors in 187 subareas:
76.3% tiles right, median 97.1% (masked 65.7%, 91.9%; maskless 79.0%, 98.0%); with cut-off
pockets decided by their creatures, 77.3%, median 98.0%; with ways in, **78.6%, median 97.9%
(masked 74.4%, 98.1%; maskless 79.7%, 97.9%)**. Following wiki redirects (2026-12-16) widens it to
505 subarea-floors in 190 subareas, where that recipe scores 82.2%, median 98.2% (81.8%, 97.9%
on the 499). With wiki pins 128 tiles into their area: **82.3%, median 98.6% (masked 76.0%,
98.6%)**. `ROCK=20 bun run build` lists the largest
pockets still reached only through rock, with the Crystal links that touch them. The popular-name
pins add 1,208 right tiles there (Haunted Tomb) and take none. Its worst zones now: Upper Spike's
floor 10 (to Middle Spike), Oramond Catacombs (to Rathleton Catacombs, whose wiki page is
"Oramond Dungeon"), Maze of the Lost Souls (to Black Sphinx Estate and Demona), Banuta, Calassa
and Laguna Islands' caves, Dawnport Underground Dungeons.

By floor (independent, tiles right, before → after): 6: 10.6 → 11.6%, 8: 60.9 → 75.4%,
9: 64.4 → 81.1%, 10: 57.8 → 62.1%, 11: 76.4 → 78.8%, 12: 74.5 → 77.0%, 13: 90.9 → 92.5%,
14: 45.7 → 88.0%, 15: 54.9 → 66.4%. Floors 0–5 are near 100% and unchanged. On all zones, the
overlap-mapped ones included, tiles right went from 77.0% to 76.4%; those zones were mapped
by the old recipe's own growth.

intibia also pins places it has no zone for. Of 30 such pins named like a subarea we couldn't
place before, 11 now land in that subarea (`.cache/intibia-locations.json`, 40 location pages
read once).

**Surface**: with all 212 masks hidden and each subarea grown from its label and NPCs only, 72%
of floor-7 tiles landed in the right subarea (median per subarea 76%). Production has the masks,
so this test was retired.

What didn't help, so it's not used (the code for each is gone; git history has it):

- **All of Crystal Server's stairs and ladders**, not only those the minimap misses: 75.8% on
  independent zones (77.4% for the missed ones only), now that links pay the sibling floor cost;
  74.4% before that.
- **Crystal's scripted moves** (`script`): 943 after reading action ids and unique ids apart (the
  same number is often both: unique id 50085 is a Rookgaard door, action id 50085 a Deeper Banuta
  shortcut, which made a teleport from Rookgaard into Banuta), plus `{ position = …, destination =
  … }` rows and `item.uid == … then teleportTo(Position(…))` checks. Independent zones 79.6%
  (median 97.7%, masked 72.9%), but NPCs 1095 (13 fewer). NPC travel: no change.
- **Passages a tool opens** (`tool`: 243 stone piles, loose piles, large holes and closed
  trapdoors, found as what an open hole decays back into in items.xml). With scripted moves and
  ladders kept unless both ends are yellow: independent zones 78.5%, masked 78.9% but maskless
  78.4%. Ladders and stairs kept unless both ends are yellow, alone with scripts: 77.9%.

  Each of these is a real way around the map, and each fixes some zones while breaking others:
  most remaining errors are decided by which start walks in first, not by a missing link
  (`REACH=<n> bun run evaluate:intibia` regrows the worst zones from their own subarea alone).
  Hellgorge's caves are entered from Goroma's surface; Temple of the Moon Goddess's own start is
  4 steps away but 150 behind; Upper Spike loses to Spike by 5.
- **The sibling rule from TibiaWiki pins too** (a maskless subarea's wiki
  pin under a mask, or at an entrance on it, puts that mask under the rule; 72 masked subareas
  instead of 41): independent zones 77.9% and median 97.1%, Lycanthrope Grounds back (+4,702
  tiles), intibia pins 12 of 30; but NPCs 1107 (one fewer). A close call, left out by the
  rule that both scores must hold.
- **Fingerprints: each pocket to its best fit before the per-subarea cap** (the cap of 4 pockets
  first hands some pockets to a worse fit, like Old Masonry's Warlocks in a Demona cave):
  NPCs 1115 (−7), independent zones 80.2% (−0.7); Demona then takes the Maze instead.
- **Fingerprints: no pocket another subarea fits better** (even when that one has no room left
  under its cap, so Old Masonry's Warlocks leave the Maze): independent zones 81.5%, 98.2%
  (+0.2, +0.5), but NPCs 1122 (−1: Wesley, on the Glooth Factory border, goes to Lower Glooth
  Factory). A close call, left out. Again after the fingerprint tie-break and pin margin: NPCs
  1129 (−1, Wesley), independent zones 82.3%, 98.7% (+0, +0.1).
- **A wider area margin**: 128 tiles gives NPCs 1131 (+8, maskless caves), but independent zones
  80.8% (−0.5): Mintwallin reaches Darama's dragon lair again, and the Maze loses 2,723 tiles.
  96 tiles: NPCs 1125 (+2), independent zones 81.1%, 97.1% (−0.2, −0.6). 128 again on the
  redirect key: NPCs 1133, but 81.9% (−0.3): Ab'Dendriel Underground takes Isle of Evil and
  Edron Forgotten Tomb takes Edron Surroundings. 128 around wiki pins only (masks stay at 64)
  keeps the Lower Spike NPCs without those (kept).
- **A second round of ways in** (links out of the pockets the first round opened, like Liberty
  Bay's quara vortexes): NPCs 1130, independent zones 82.3%, 98.6%, all unchanged (+67 right,
  +52 wrong tiles), for another growth.
- **A rock-only pocket to the mask above it** (the floor-7 mask over most of the pocket, instead of
  the nearest start through rock): of 113,117 independent key tiles in such pockets, the growth
  has 75,367 right and the mask above 60,952. Above the surface, every pocket to the mask below
  it: 21,941 of 55,134 key tiles right, against the growth's 41,306.
- **Floors by subarea kind.** Cutting floors apart helps maskless caves (72% vs 67%) and hurts
  masked subareas (59% vs 72%). Charging masked subareas more to change floors only trades
  one for the other (85.0%, 82.0%, 80.7% overall).

  CipSoft seems to draw underground subareas by what lies under what more than by which
  stairs connect them, and a better-connected map lets surface subareas spill into caves
  that aren't theirs.

- **Second walk into islands through looser floor links**: any walkable tile
  linking to a floor change facing it. NPCs 85.7%, independent zones 66.1%, but maskless
  zones fell from 69.4% to 64.5%: masked subareas above took the caves.
- **Cheaper rock**: 20 a tile scores 64.9% on independent zones, 60 scores 66.9%, 150–400 score
  66.4–66.6%; 250 is the best with the sibling rule (69.0% vs 68.6% at 150, 68.7% at 400).
- **The sibling rule by area** (every masked subarea whose Cyclopedia area has a maskless one
  underground, 198 of 212): independent zones 68.7%, but NPCs 83.7% (masked below 55%).
  A higher sibling cost doesn't add anything either: with rock at 250, 300 scores 68.9% on
  independent zones and 84.6% on NPCs.
- **Crystal Server's map as the world** (`world.otbm` with the client's item
  flags from `appearances.dat`, exact stairs and ladders from Crystal's links, the minimap
  where the map has no tile). It agrees with the minimap on ~96% of walkable tiles and has
  exact floor links, yet scores 66.4% on independent zones (69.0% with the minimap): masked
  caves improve (62.9% vs 55.2%), maskless ones lose (67.4% vs 72.8%). Better connectivity
  again lets surface subareas spill into caves.
- **The minimap plus Crystal's walkable tiles where the minimap has none**:
  75.0% on independent zones, NPCs 86.3%, no better.
- **Walked pockets to any subarea whose creatures fit** (masked ones included): 78.4%, masked
  66.4%, NPCs 1119: the caves of Svargrond Surroundings, Meriana and Nibelor went to whoever's
  list fit, as surface pages list surface creatures. To maskless ones only, without the
  own-mask guard: 80.6% but median 97.1%, Nibelor's caves to Chyllfroest Lost World.
- **Cut-off pockets to whichever subarea's creatures fit best**, even when the owner's own list
  fits too: masked 69.6% but maskless 76.7% (Upper Spike's and Deeper Ingol's mummies and ghosts
  fit other lists as well), 75.2% overall.
- **A separate, smaller head start for creature evidence** (60 or 100 instead of 150): 75.8%
  and 76.3% on the wider key, NPCs 1114.
- **Bosses the Map Areas descriptions name** ("Shulgrax's Seal" for Grounds of Damnation) as
  starts at their Crystal boss places: no tile changes, those subareas already start there. Their
  plain creatures ("Dark Torturer's Seal") live elsewhere too and took Roshamuul Prison's caves.
- **Entrance pins as ordinary starts** (for every subarea): NPCs 86.1%,
  median per subarea 92.2%. Only as a last resort it helps.
- Laying the masks on the floors above.
- Looser floor links (to any walkable tile).
- Other step costs.
- Wiki pins without a head start.
- Fingerprint thresholds (the results barely move).

**Remaining error**:

- 16 of the hidden underground NPCs belong to subareas nothing else places, and 35 subareas
  have no shape (listed above).
- Some caves lost tiles when Crystal's missed stairs came in (intibia tiles, against the recipe
  without them): Lycanthrope Grounds −4,703 of 6,426, Krailos Spider Lair −3,673 of 3,679,
  Hellgorge −2,602, Mintwallin −2,032, while Treasure Island, Talahu, Malada and Inukaya gained.
- Masked islands lose their caves to the neighbour that walks in first (Banuta → Carnivora's
  Rocks, Calassa, Treasure Island, Laguna Islands, Bittermor). Whether CipSoft counts those caves
  as the island's own is unknown; intibia does.
- Sibling caves still split at the wrong floor: the Spike's floors (Middle Spike takes Upper Spike's
  floor 10), Sparkling Pools / Primal Gnome Hub, Lower Glooth Factory, Podzilla Stalk / Maw.

## Commands

```sh
bun run scripts/world.ts                            # TibiaMaps floors into .cache/
bun run --cwd ../../scrapers/tibia-wiki subarea-pins # TibiaWiki pins and creatures → data/tibia-wiki/subarea-pins.json
bun run evaluate:recipe                             # score the production recipe on hidden NPCs
bun run evaluate:intibia                            # score it against intibia.com's zones (needs .cache/intibia-zones.json)
REACH=40 bun run evaluate:intibia                   # …and whether the worst zones' own subarea can walk to them
INTIBIA_LOCS=locs.json bun run evaluate:intibia     # …and every zone's tiles and where they went, as JSON
bun run build                                       # data/subareas/subareas.json and floors/<z>.json
```

`build` also writes each floor's shapes for the map (`src/shapes.ts`) to `data/subareas/floors/<z>.json`:
the grown walkable tiles, each widened `MARGIN` (2) tiles into the rock around it so a cave's outline holds its
walls, and on floor 7 CipSoft's mask wherever it has one. They are stored as row-by-row runs (`dy, dx, length, id`).
`subareas.json` gives each subarea's tile count, box and name spot per floor (`shapes`). The site copies the floors
to `subareas-<z>.json`, and the map loads one floor at a time.

The local client minimap is read from `TIBIA_MINIMAP`, or from the macOS client's default
folder. `TIBIA_MINIMAP=none` leaves it out. Without it, areas newer than TibiaMaps' images
(south of y 32768) have no walkable tiles.
