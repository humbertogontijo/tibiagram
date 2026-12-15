/**
 * Boss respawns and each world's last kills as of the build (`spawn-chances.json`, from the kill
 * statistics; see the data pipeline's `site/write.ts`), and the days since, read by this browser from
 * the kill statistics and kept in localStorage (`@tibiagram/kill-stats`). Loaded by the spawn chances tool
 * and by the details of a monster that spawns in the world.
 */
import { useEffect, useMemo, useState } from 'react'
import { assetUrl } from '../lib/paths'
import { worldChances, type SpawnChance } from '../lib/spawnChances'
import { lastServerSaveMs, serverParts } from '../lib/monsterChecks'
import { catchUp, RECHECK_MS, tibiamapsSource, type RecentKills, type SavedKills } from '@tibiagram/kill-stats'
import type { SpawnChancesFile } from '@tibiagram/shared/siteData'

/** The tool's list's sort scope. */
export const LIST_SCOPE = 'tools.spawnChances'

/** The server day (it starts at server save) of an instant, `YYYY-MM-DD`. */
function serverDay(ms: number): string {
  const p = serverParts(lastServerSaveMs(ms))
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

/** Today's server day, rolling over at server save. */
export function useServerDay(): string {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(id)
  }, [])
  return serverDay(now)
}

let pending: Promise<SpawnChancesFile> | null = null

function loadSpawnChances(): Promise<SpawnChancesFile> {
  pending ??= fetch(assetUrl('data/spawn-chances.json'), { cache: 'no-cache' }).then((res) => {
    if (!res.ok) throw new Error(`spawn-chances.json: HTTP ${res.status}`)
    return res.json() as Promise<SpawnChancesFile>
  })
  pending.catch(() => {
    pending = null
  })
  return pending
}

export function useSpawnChances(): { file: SpawnChancesFile | null; failed: boolean } {
  const [state, setState] = useState<{ file: SpawnChancesFile | null; failed: boolean }>({ file: null, failed: false })
  useEffect(() => {
    let live = true
    loadSpawnChances().then(
      (file) => live && setState({ file, failed: false }),
      () => live && setState({ file: null, failed: true }),
    )
    return () => {
      live = false
    }
  }, [])
  return state
}

/** Whether the kill statistics track a monster's spawns (false until they load; none read for null). */
export function useSpawnTracked(monsterKey: string | null): boolean {
  const [file, setFile] = useState<SpawnChancesFile | null>(null)
  useEffect(() => {
    if (!monsterKey) return
    let live = true
    loadSpawnChances().then(
      (f) => live && setFile(f),
      () => {},
    )
    return () => {
      live = false
    }
  }, [monsterKey])
  return !!monsterKey && !!file?.monsters[monsterKey]
}

const KILLS_KEY = 'tibiagram.spawnKills.v1'
const source = tibiamapsSource()

function readSaved(): Record<string, SavedKills> {
  try {
    return (JSON.parse(localStorage.getItem(KILLS_KEY) ?? '{}') as Record<string, SavedKills>) ?? {}
  } catch {
    return {}
  }
}

function save(world: string, kills: SavedKills) {
  try {
    localStorage.setItem(KILLS_KEY, JSON.stringify({ ...readSaved(), [world]: kills }))
  } catch {
    /* storage full or blocked: read again next time */
  }
}

/** One catch-up per world at a time in this tab (remounts share it). */
const inFlight = new Map<string, Promise<SavedKills>>()

/**
 * `world`'s kills since the build: what this browser saved at once, then brought up to the newest
 * day (`catchUp`), and looked at again every half hour while open. Null before the first read
 * and while the statistics can't be reached (the build's data is used alone then).
 */
export function useRecentKills(world: string, file: SpawnChancesFile | null): RecentKills | null {
  const [kills, setKills] = useState<{ world: string; data: RecentKills } | null>(null)
  useEffect(() => {
    if (!world || !file) return
    let live = true
    const tracked = (race: string) => {
      const key = file.races[race]
      return !!key && !!file.monsters[key]
    }
    const saved = readSaved()[world]
    if (saved) setKills({ world, data: saved })
    const read = () => {
      let job = inFlight.get(world)
      if (!job) {
        job = catchUp(readSaved()[world] ?? null, world, file.asOf, tracked, source)
        inFlight.set(world, job)
        void job.then((data) => save(world, data), () => {}).finally(() => inFlight.delete(world))
      }
      job.then(
        (data) => live && setKills({ world, data }),
        () => {},
      )
    }
    read()
    const id = window.setInterval(read, RECHECK_MS)
    return () => {
      live = false
      window.clearInterval(id)
    }
  }, [world, file])
  return kills?.world === world ? kills.data : null
}

/** Today's chances on `world` with each monster's name and which are world bosses; null until loaded or without a world. */
export function useWorldChances(world: string): { chances: SpawnChance[]; names: Record<string, string>; worldBosses: string[] } | null {
  const { file } = useSpawnChances()
  const today = useServerDay()
  const recent = useRecentKills(world, file)
  return useMemo(
    () => (file && world ? { chances: worldChances(file, world, today, recent, (race) => file.races[race]).chances, names: file.names, worldBosses: file.worldBosses ?? [] } : null),
    [file, world, today, recent],
  )
}
