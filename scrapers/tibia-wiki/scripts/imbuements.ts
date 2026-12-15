/** Refreshes `data/tibia-wiki/v1/imbuements.ts` alone (build-catalog also writes it). */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fetchImbuements } from '../src/imbuements'
import { moduleBody } from '../src/generate/writeGeneratedV1'

const imbuements = await fetchImbuements()
const path = join(import.meta.dir, '..', '..', '..', 'data', 'tibia-wiki', 'v1', 'imbuements.ts')
await writeFile(path, moduleBody(imbuements))
console.log(`imbuements.ts: ${imbuements.length} tiers`)
