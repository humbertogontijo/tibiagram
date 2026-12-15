# Market prices, hunting places and player tools: plan

Date: 2026-12-15 · Status: phase 1 built (2026-12-15); decisions confirmed

What intibia.com has that fits Tibiagram, rebuilt the Tibiagram way: no accounts, no storage on our
Workers, everything computed in the browser, and players sharing what they read from the game over
the Nostr network we already run (`docs/nostr.md`, ADR 0007). Sortable lists, never a site-chosen
"next up".

## What we found (2026-12-15)

- **Intibia's market prices** come from their own API (`/api/fetch-latest-items-prices?world=`),
  one snapshot per world per day: average buy and sell price and the number of buy and sell
  transactions for 77 items (72 imbuement materials; Tibia Coins, Gold Token, Silver Token, Exalted
  Core, Sliver). Their numbers match the **Tibia Items API on RapidAPI**. We don't use it: its free
  plan is 300 requests a month (one world every day for a month is already 30; all ~90 worlds
  would be ~2,700), past that each request is billed, and the key couldn't live in the site.
- **Observer has no market data.** Its API answers 401 to real routes and 404 to unknown ones
  without a token; every market-like path (GET and POST) is 404, and its minimal client version is
  still 1.1.5, the build our endpoint list comes from.
- **TibiaMarket** (`api.tibiamarket.top:8001`) is free, keyless and sends
  `Access-Control-Allow-Origin: *`, so the browser can call it directly. `market_values?server=<world>&item_ids=<ids>`
  gives, per item, current offers, the month's and the day's averages and counts, and `time` (when
  it was read). `item_metadata` maps ids to names and NPC prices. Rate limit: 1 request per 5
  seconds. **Freshness is uneven:** Antica's newest data was 2026-11-13 and most worlds stopped in
  early September 2026. It is a starting point, not today's price.

## Ground rules

1. **No backend for prices.** TibiaMarket is called from the visitor's browser; shared readings go
   over Nostr. Nothing new on the Workers.
2. **Every price says where it's from and how old it is.** "TibiaMarket, 32 days ago", "read by
   Knightly ✓ today", "your reading". No price is shown without its age.
3. **The player's own reading wins**, then shared ones in the existing order (`compareSharers`),
   then TibiaMarket. Within one source, the newest reading wins.
4. **Out of the score.** Prices, hunting places and calculators are tools, not completion.

## Phase 1: Market prices from TibiaMarket

- **Items.** A tracked list in site data (`market.json`): the 77 items Intibia tracks (imbuement
  materials and valuables), each with the TibiaMarket id, the name and the NPC buy/sell prices from
  `item_metadata`, fetched when site data is built (`packages/site-data`, a new stage that only
  re-runs when its input changes). Names join to the catalog where it has them (loot).
- **Source package.** `packages/tibiamarket`, like `packages/kill-stats`: where the API is, how its
  answers read, and a client that keeps to one request per 5 seconds (a queue, shared across tabs
  with a lock as the Observer poll does).
- **Reading.** One `market_values` request per world with every tracked id, cached in
  localStorage per world for 6 hours. Rows older than 7 days show as stale (dimmed, with their
  date).
- **Page.** Tools → **Market**, for the selected character's world (one character picker). A
  sortable list: item, average buy, average sell, transactions in the month, source and age. The
  valuables first as cards (Tibia Coin, Gold Token, Silver Token, Exalted Core, Sliver), with gold per
  Tibia Coin used elsewhere (exercise weapons, below).
- **Credit.** TibiaMarket named beside every price from it, and on About.
- **Terms:** TibiaMarket publishes no terms for its API (checked 2026-12-15); it is keyless,
  documented (`/docs`) and open to any origin, so we use it with credit and within its limit.

**What was built (2026-12-15).**

- **Items from TibiaWiki, not from Intibia's list.** `scrapers/tibia-wiki` reads every imbuement tier
  page (`{{Infobox Imbuement}}`: tier, type, effect, slots, materials) into
  `data/tibia-wiki/v1/imbuements.ts`, which phase 3 reuses. Its 72 materials plus the 5 valuables
  are the same 77 items; every one has exactly one TibiaMarket id.
- **Ids at build time.** `scrapers/tibiamarket` writes TibiaMarket's 5,121 items to
  `data/tibiamarket/items.json`; the site data's `world` stage (not a new stage) joins them into
  `market.json` (`site/market.ts`).
- **Untracked worlds.** TibiaMarket doesn't read every world (Deslumbra, for one), and for those
  it answers a 500 with no CORS headers, which a browser only sees as a failed fetch. The site
  checks `world_data` first (kept a day) and says the world isn't read. Phase 2 is the only source
  for those worlds.
- **One tab, one queue.** The rate limit is kept per tab (`spaced`), not across tabs: with prices
  kept 6 hours a second tab rarely asks, and a 429 is retried once after 5 seconds.
- **The world picker** is shared with spawn chances (`components/WorldSelect.tsx`).

## Phase 2: Market readings over Nostr

Players read prices off the game's Market and share them like guide answers.

- **What's read.** The Market window's statistics for an item: for buy and for sell offers, the
  number of transactions and the highest, average and lowest price over the last 30 days. (Check
  the exact labels and period in the client before writing the parser.)
- **Input from the game, Market tab** (`GameInput`): v1 is a form, pick a tracked item and type the
  numbers, with the previous reading prefilled. Screenshots read in the browser, reusing the
  Cyclopedia scanner's digit glyphs (`lib/digitGlyphs.ts`), come later as a second tab.
- **Where it goes: the day post (kind 36107).** `content` gains
  `market: { [itemId]: { read, buy: [count, hi, avg, lo], sell: [count, hi, avg, lo] } }`. That
  keeps one post per player × world × day, so the existing outbox, proof-of-work, live watch, votes
  on the day, verification and deletion all apply unchanged. Recommended over a kind of its own,
  which would need its own votes and trust.
- **Validation** (`share/kinds/day.ts`): only tracked items; integers; `lo ≤ avg ≤ hi`; read on that
  day and not after the post; each average within 10× of the item's NPC price range and of the last
  shared median (so a typo can't move a price by orders of magnitude).
- **Price history for free.** Day posts expire after 45 days and the calendar already reads past
  days (`#w` filter over a run of days), so the Market page can draw a 45-day line per item from
  shared readings, with TibiaMarket's month figures as a reference.
- **Share links.** `market` is an optional field, so older links still decode; the share-link
  version doesn't need to change.

### What was built (phase 2, 2026-12-15)

- **The codec** (`apps/web/src/share/kinds/market.ts`): `content.market` is
  `{ "<item id>": { at, buy, sell } }`, each side `[transactions, highest, average, lowest]` or
  null for no trades (`read` in the plan became `at`, an ISO time). It checks the shape only (whole
  numbers, `lo ≤ avg ≤ hi`, lowest not 0, read on the post's day and not after it); the day post
  (`share/kinds/day.ts`) carries it, and a post without readings has no `market` key.
- **Believable, checked where the item list is.** The codec doesn't know which items are tracked or
  what NPCs pay, so the 10× checks run on the Market page (`believable` in `lib/market.ts`):
  against the NPC prices and TibiaMarket's figure. Across players, `loadMarket`
  (`nostr/shared.ts`) drops a reading 10× off the median once three or more players read the item.
- **Which price shows** (`pickPrice`): the newest of the player's own, the shared one and
  TibiaMarket's; on the same moment, own, then shared, then TibiaMarket. *Changed from the plan*
  ("the player's own always wins"): a reading from last week shouldn't hide today's.
- **Own readings** stay in the browser (`data/marketReadings.ts`, 45 days, each item's newest per
  world); today's go into the day post when sharing is on (`publishMarket`, and `publishByHand`).
- **Shared readings** show only with automatic receiving on (`useSharedMarket`, the last 14 days,
  kept 10 minutes); there's no by-hand import for them in v1. The page says so when it's off.
- **The form** (`components/MarketInput.tsx`): input from the game with a `body`; pick an item,
  type both sides (prefilled from the last reading), Save keeps the dialog open for the next item
  and lists today's readings. Works on worlds TibiaMarket doesn't read.
- **Not yet:** the 45-day price line, and screenshots.

## Phase 3: Imbuement costs

- **Catalog.** Imbuements from TibiaWiki (`scrapers/tibia-wiki`): each imbuement's three tiers, what
  each does, the materials and counts per tier, the gold fee, and the Gold Token alternative to the
  materials (2, 4 or 6 tokens). Into site data as `imbuements` (not in `catalog.json` if it's large).
- **Page.** Tools → **Imbuements**: per imbuement and tier, the cost with materials at market prices
  next to the cost with Gold Tokens, the cheaper marked, each price with its source and age (phase
  1 and 2). Sortable list.
- **Materials link to where they drop** (Phase 5's finder).

### What was built (phase 3, 2026-12-15)

- **Data.** The 72 imbuement tiers ride in `market.json` (`imbuements`, `MarketImbuement`): name,
  tier, type, category, effect, slots and materials by TibiaMarket id, joined at build time in
  `site/market.ts`. A tier with a material TibiaMarket lacks would be left out (none today).
- **Fees and tokens by hand** (`apps/web/src/lib/imbuements.ts`): 7,500 / 60,000 / 250,000 gold
  (TibiaWiki "Imbuing"). *Changed from the plan:* Gold Tokens aren't an alternative for every
  imbuement. Yana trades the materials of **Strike, Vampirism and Void** only, for 2 / 4 / 6
  tokens (TibiaWiki, Summer Update 2017, 11.40), so only those rows have a token column.
- **Prices** are the Market tab's (`data/marketPrices.ts`, shared by both tools): a material at its
  sell offers average, else its buy offers average. Each row says how old the oldest price it used
  is; a material without a price is named.
- **Page.** Tools → Imbuements: fee, materials, tokens (the cheaper way bold, the dearer dimmed)
  and total. Sorts by name, cheapest or fee; filters by tier, slot and "Gold Tokens possible". The
  world is the Market tab's, and "Input from the game" is there too, for a missing price.
- **Not yet:** materials linking to where they drop (phase 5), and imbuement scrolls (tradable
  Intricate/Powerful scrolls, not among the 77 items).

## Phase 4: Exercise weapons calculator

- **Inputs.** Vocation, skill, current and target level, % left, loyalty, private dummy (+10%),
  double skill event.
- **Output.** Charges needed, then the cheapest mix of lasting, durable and regular weapons, priced
  in gold (NPC) and in Tibia Coins (Store), with the Store price turned into gold at the world's Tibia
  Coin price (phase 1 and 2), and the time it takes.
- **Data.** Skill formulas, vocation constants and the weapons' charges and prices from TibiaWiki,
  kept in `packages/shared` with tests against a few worked examples.
- Self-contained; can be built at any point.

### What was built (phase 4, 2026-12-15)

- **Formulas** in `packages/shared/src/exercise.ts`, from `docs/research/exercise-weapons.md`
  (TibiaWiki, every number sourced): points per skill level `A * b^(skill - c)`, points per charge
  (7.2 melee and wraps, 4.32 bow, 14.4 shield, 600 mana), house dummy ×1.1, double event ×2,
  loyalty +5% per 360 points (at most +50%) applied to the skill as the game shows it. Tests
  reproduce the wiki's worked examples (knight melee 15 → 66, druid magic level 1 → 66, …).
- **Prices since 1 October 2026** (434,028 / 1,562,500 / 12,500,000 gold; 25 / 90 / 720 TC), from
  the item pages; the wiki's own table and calculator still show the old ones. Every tier costs the
  same per charge, so the "cheapest mix" is the one wasting the fewest charges (`weaponMix`).
- **Page:** Tools → Exercise weapons (`/exercise`). A bar on top, as the Wheel of Destiny's: vocation,
  skill, skill now and % left, filled in from the selected character (skills typed for its own
  vocation are saved on it). Under it target, loyalty, dummy and event; charges, time, the NPC cost, the Store cost in coins and
  in gold at the world's Tibia Coin price (the Market's), the cheaper marked, and what to buy.
  Kept in this browser.

## Phase 5: Hunting places and the creature/item finder

This is the part that is about completion. It needs no new data: `data/subareas/subareas.json`
already has each subarea's creatures and counts, `monsters.json` has exp and loot, and the
character has the bestiary.

- **Hunting places** (a tab on the character's bestiary, or Tools → **Hunting places**, for the
  selected character): every subarea with a creature the character hasn't finished, as a sortable
  list: unfinished creatures there, kills left, charm points still to earn, today's boosted creature
  or an active world change there (Today already knows both), and experience per spawn (exp ×
  count). A row opens the place on the map with its creatures marked.
- **Finder** (Tools → **Finder**): up to any number of creatures or items (no cap; Intibia's free tier
  allows 2, PRO 9). Items become the creatures that drop them (loot, with rarity). The result is
  every subarea, sorted by how many of the asked-for creatures and items it covers, then by spawn
  count. Delivery tasks and imbuement materials are the obvious uses.
- **Map layers.** The map gains layers for the finder's result, today's boosted creature, active
  world changes and raids.

### What was built (phase 5, 2026-12-15)

- **Hunting places are the map's Bestiary tool**, which already listed every subarea with the
  charm points left and the time to finish them. It gained experience per round of spawns
  (experience × spawns), a sort by it, and "Boosted" / "World change" tags with a "Today" filter
  (`data/bestiaryNow.ts`: TibiaData's boosted creature, Observer's mini world changes on the
  character's world).
- **Finder** (Tools → Finder, `lib/finder.ts`): any number of creatures and items; an item stands
  for its droppers (TibiaWiki loot, rarity shown). Subareas sorted by targets covered, then spawns
  of them; a row opens the subarea on the map. Picks kept in this browser. **Removed 2026-12-15**
  with the sidebar's regrouping; the map's Bestiary tool covers finding where to hunt.
- **Not built: a multi-creature map layer.** The map highlights one monster's spawns (its spawn
  grouping is built around one); the finder opens the subarea instead, which shows its spawns.
  Boosted and world-change creatures are a filter in the map's list, not a layer; raids already
  have one.

## Phase 6: Party finder

- Tools → **Party finder**, for the selected character's world: who's online right now within
  XP-sharing range of the character's level (TibiaData's world page lists online players with level
  and vocation), filtered by vocation.
- **Guilds to avoid:** the player names guilds; their member lists come from TibiaData (cached for
  a day) and are left out. Kept in this browser.
- A refresh button and a "last read" time; no polling.

### What was built (phase 6, 2026-12-15)

- Tools → Party finder (`components/PartyFinder.tsx`): TibiaData's online list for the selected
  character's world, filtered to levels that share experience (lowest at least ⅔ of the highest,
  TibiaWiki "Shared Experience"; `lib/party.ts`), sortable by closest level, level or name, with a
  vocation filter. Read on opening and on Refresh, with when it was read.
- Guilds to leave out: typed by name, checked against TibiaData, members kept a day
  (`data/party.ts`); everything in this browser. `packages/tibiadata` gained `fetchOnlinePlayers`
  and `fetchGuild`.
- Now at `/party`, under the sidebar's Tools.

## Phase 7: Smaller additions

- **Why now, in the bestiary list:** "Boosted" and "World change" tags on creatures (Today has both
  facts), and a filter for them.
- **Boss groups in spawn chances:** filters such as Pits of Inferno bosses, Vampire Lord Token bosses,
  archdemons, Rookgaard, kept by hand in site data (`src/kept/`) and linked to the achievements and
  quests they count toward.
- **Raid chance today** on Today's raids, from the kill-statistics spawn model we already have.

### What was built (phase 7, 2026-12-15)

- **Bestiary tags:** the bestiary list (`/bestiary`) tags creatures "Boosted" or "World change" (on the
  selected character's world) and has a "Today" filter, as the map's list does.
- **Boss groups** (`packages/site-data/src/kept/bossGroups.ts`, into `spawn-chances.json`'s
  `groups`): Pits of Inferno bosses (linked to their quest), Vampire Lord Token bosses, archdemons
  (TibiaWiki's category: Ghazbaran and Morgaroth; Orshabaal isn't in it), Rookgaard and the Vengoth
  shadows, each checked on TibiaWiki. A "Group" filter on spawn chances; a group with a quest says
  so under the list.
- **Raid chance today** (`raidChances` in `lib/spawnChances.ts`, `RaidChances` on Today's raids
  card): only raids bringing a boss the spawn model tracks (15 of 107, Ferumbras to Zulazza); the
  boss's chance is the raid's. The raids card now shows without Observer too, for these.

## Later, not in this plan

- **Hunt reports over Nostr:** players share a hunt (place, vocation, level, mode, XP/h, profit/h,
  optionally a video link) as an addressable event of a new kind, ranked by follows and votes like
  day posts; a "where reports are missing" view like Intibia's `/hunts/status`. Worth it once
  the network has enough players to fill it.
- **Wheel of Destiny and Weapon Proficiency planners:** big, outside the score, and need an update
  after every game update. Only if players ask.
- **Recommended charm per creature:** we have no source for it.

## Not doing

- **Telegram or Discord alerts:** notifications stay sound only.
- **Accounts, a forum, comments, a paid tier.**
- **Reading Intibia's API, or the Tibia Items API from the site.**

## Decisions to confirm

1. **Market readings in the day post** (kind 36107) rather than a kind of their own. Recommended.
2. **The form first, screenshots later**, for reading the Market.
3. **The 77 items** for v1; more items once the format holds.
4. **Order:** phases 1–2 first as asked; phase 5 doesn't depend on them and can go in parallel.
