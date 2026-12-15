/**
 * TibiaMarket's items (id, name, category, NPC gold prices) into `data/tibiamarket/items.json`, for
 * the site data to give the items it prices their TibiaMarket ids (`bun run --cwd
 * scrapers/tibiamarket build`). One request. Prices themselves are read by the browser, per world.
 */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fetchItemMetadata, itemMetadataUrl, spaced } from '@tibiagram/tibiamarket'

const items = await fetchItemMetadata(spaced())
if (items.length < 1000) throw new Error(`item_metadata: only ${items.length} items`)
items.sort((a, b) => a.id - b.id)
const path = join(import.meta.dir, '..', '..', '..', 'data', 'tibiamarket', 'items.json')
const body = `{"source":${JSON.stringify(itemMetadataUrl())},"items":[\n${items.map((i) => JSON.stringify(i)).join(',\n')}\n]}\n`
await writeFile(path, body)
console.log(`items.json: ${items.length} items`)
