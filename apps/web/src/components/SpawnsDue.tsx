/**
 * The world bosses (the world spawns that take a team: `worldBosses` in `spawn-chances.json`) on the
 * character's world that are due today (likely to spawn: `dueToday`), the likeliest first; every
 * other world spawn is on the spawn chances tool. A spawn nobody killed moves the boss on to its
 * next interval, so nothing is ever "overdue".
 */
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Catalog } from '../data/catalog'
import type { Character } from '../data/characters'
import { useWorldChances } from '../data/spawnChances'
import { dueToday, raidChances, worldBossesOf, type SpawnChance } from '../lib/spawnChances'
import { Tile, Tiles } from './ds'
import { MonsterArt } from './LookSprite'
import { pct } from './MonsterSpawn'
import { openRowProps } from './OpenEntry'
import { SpawnChanceDialog } from './SpawnChanceDialog'
import { WhenGroup } from './WhenGroup'
import { useT } from '../i18n'

export function SpawnsDue({ catalog, character }: { catalog: Catalog; character: Character }) {
  const t = useT()
  const world = character.world.trim()
  const loaded = useWorldChances(world)
  const [openKey, setOpenKey] = useState<string | null>(null)
  if (!loaded) return <p className="muted small">{t('common.loading')}</p>
  const { due, dueTotal } = dueToday(worldBossesOf(loaded.chances, loaded.worldBosses))
  const name = (key: string) => loaded.names[key] ?? key

  const group = (label: string, list: SpawnChance[], total: number, tone: string) =>
    list.length > 0 && (
      <WhenGroup label={total > list.length ? t('due.topOf', { label, n: list.length }) : label} count={total}>
        <Tiles>
          {list.map((c) => {
            const boss = catalog.index.bosstiary.get(c.key)
            const entry = boss ?? catalog.index.bestiary.get(c.key)
            return (
              <Tile
                key={c.key}
                art={<MonsterArt metric={boss || !entry ? 'bosstiary' : 'bestiary'} entry={entry ?? { key: c.key, name: name(c.key) }} />}
                title={name(c.key)}
                sub={t('due.chance', { p: pct(c.chance) })}
                aside={<span className={`badge ${tone}`}>{label}</span>}
                {...openRowProps(() => setOpenKey(c.key))}
              />
            )
          })}
        </Tiles>
      </WhenGroup>
    )

  return (
    <div className="stack gap-4">
      {group(t('world.spawnPhase.window'), due, dueTotal, 'badge-ok')}
      {!due.length && <p className="muted small">{t('due.none', { world })}</p>}
      <SpawnChanceDialog
        monsterKey={openKey}
        name={openKey ? name(openKey) : ''}
        world={world}
        catalog={catalog}
        character={character}
        onClose={() => setOpenKey(null)}
      />
    </div>
  )
}

/** "All spawn chances": the tool with the whole list. */
export function SpawnsDueLink() {
  const t = useT()
  return (
    <Link to="/tools/spawn-chances" className="linkish small">
      {t('due.all')}
    </Link>
  )
}

/** How many raid chances Today shows; the rest are on the spawn chances tool. */
const RAIDS_SHOWN = 6

/**
 * The raids likeliest to come today on the character's world, for those whose boss the spawn model
 * tracks (`raidChances`): the boss's chance of showing up is the raid's.
 */
export function RaidChances({ catalog, character, fallback = null }: { catalog: Catalog; character: Character; fallback?: ReactNode }) {
  const t = useT()
  const world = character.world.trim()
  const loaded = useWorldChances(world)
  const [openKey, setOpenKey] = useState<string | null>(null)
  if (!loaded) return fallback
  const list = raidChances(catalog.raid ?? [], loaded.chances)
  if (!list.length) return fallback
  const name = (key: string) => loaded.names[key] ?? key
  return (
    <WhenGroup label={t('raidChance.title')} count={list.length}>
      <Tiles>
        {list.slice(0, RAIDS_SHOWN).map((r) => {
          const boss = catalog.index.bosstiary.get(r.boss)
          const entry = boss ?? catalog.index.bestiary.get(r.boss)
          return (
            <Tile
              key={r.raid.key}
              art={<MonsterArt metric={boss || !entry ? 'bosstiary' : 'bestiary'} entry={entry ?? { key: r.boss, name: name(r.boss) }} />}
              title={r.raid.name}
              sub={t('raidChance.sub', { p: pct(r.chance), boss: name(r.boss) })}
              {...openRowProps(() => setOpenKey(r.boss))}
            />
          )
        })}
      </Tiles>
      <p className="muted small">{t('raidChance.note')}</p>
      <SpawnChanceDialog
        monsterKey={openKey}
        name={openKey ? name(openKey) : ''}
        world={world}
        catalog={catalog}
        character={character}
        onClose={() => setOpenKey(null)}
      />
    </WhenGroup>
  )
}
