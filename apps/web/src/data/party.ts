/**
 * The party finder's data: who's online on a world (TibiaData, read when asked, never polled) and
 * the guilds the player leaves out, with their members (TibiaData, kept a day). All in this browser.
 */
import { useCallback, useEffect, useState } from 'react'
import { fetchGuild, fetchOnlinePlayers, type OnlinePlayer } from '@tibiagram/tibiadata'

const AVOID_KEY = 'tibiagram.party.avoid.v1'
const GUILDS_KEY = 'tibiagram.party.guilds.v1'
const GUILD_MS = 86_400_000

type GuildCache = Record<string, { at: number; name: string; members: string[] }>

const readJson = <T>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T) ?? fallback
  } catch {
    return fallback
  }
}
const writeJson = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* kept for this visit */
  }
}

export type Online = { players: OnlinePlayer[] | null; at: number | null; loading: boolean; failed: boolean; refresh: () => void }

/** Who's online on `world`, read once on opening and again on `refresh`. */
export function useOnline(world: string): Online {
  const [state, setState] = useState<{ world: string; players: OnlinePlayer[] | null; at: number | null; loading: boolean; failed: boolean }>({
    world,
    players: null,
    at: null,
    loading: false,
    failed: false,
  })
  const refresh = useCallback(() => {
    if (!world) return
    setState((s) => ({ ...s, world, loading: true, failed: false }))
    fetchOnlinePlayers(world)
      .then((players) => setState({ world, players, at: Date.now(), loading: false, failed: false }))
      .catch(() => setState((s) => ({ ...s, world, loading: false, failed: true })))
  }, [world])
  useEffect(refresh, [refresh])
  const same = state.world === world
  return { players: same ? state.players : null, at: same ? state.at : null, loading: state.loading, failed: same && state.failed, refresh }
}

export type AvoidedGuild = { name: string; members: string[] | null; failed?: boolean }

/** The guilds left out (as typed, then as the game spells them), with their members (kept a day). */
export function useAvoidedGuilds(): { guilds: AvoidedGuild[]; add: (name: string) => Promise<'ok' | 'missing' | 'failed'>; remove: (name: string) => void } {
  const [names, setNames] = useState<string[]>(() => readJson<string[]>(AVOID_KEY, []))
  const [cache, setCache] = useState<GuildCache>(() => readJson<GuildCache>(GUILDS_KEY, {}))
  const [failed, setFailed] = useState<Set<string>>(new Set())

  const load = useCallback(async (name: string): Promise<'ok' | 'missing' | 'failed'> => {
    try {
      const g = await fetchGuild(name)
      if (!g) return 'missing'
      setCache((c) => {
        const next = { ...c, [name.toLowerCase()]: { at: Date.now(), name: g.name, members: g.members } }
        writeJson(GUILDS_KEY, next)
        return next
      })
      return 'ok'
    } catch {
      setFailed((f) => new Set(f).add(name.toLowerCase()))
      return 'failed'
    }
  }, [])

  // Members older than a day are read again.
  useEffect(() => {
    for (const n of names) {
      const c = cache[n.toLowerCase()]
      if (!c || Date.now() - c.at > GUILD_MS) void load(n)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per list change; `cache` changes as they load
  }, [names, load])

  const add = async (name: string) => {
    const n = name.trim()
    if (!n || names.some((x) => x.toLowerCase() === n.toLowerCase())) return 'ok'
    const result = await load(n)
    if (result !== 'ok') return result
    setNames((list) => {
      const next = [...list, n]
      writeJson(AVOID_KEY, next)
      return next
    })
    return 'ok'
  }
  const remove = (name: string) =>
    setNames((list) => {
      const next = list.filter((x) => x.toLowerCase() !== name.toLowerCase())
      writeJson(AVOID_KEY, next)
      return next
    })

  const guilds = names.map((n) => {
    const c = cache[n.toLowerCase()]
    return { name: c?.name ?? n, members: c?.members ?? null, ...(failed.has(n.toLowerCase()) ? { failed: true } : {}) }
  })
  return { guilds, add, remove }
}
