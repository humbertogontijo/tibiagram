/**
 * The party finder: who's online on the selected character's world right now within a level range,
 * filled in with the levels that share experience with the character (`lib/party.ts`) and editable
 * (back to that range when the character's level changes), filtered by vocation toggles, leaving out the guilds the
 * player names (their members from TibiaData, kept a day; in Filters). Each row copies a private
 * message for Tibia's chat (`*Name* message`, or only the name when the message field is empty).
 * The list is read when the tool opens and on Refresh, never polled.
 */
import { useMemo, useState } from 'react'
import type { OnlinePlayer } from '@tibiagram/tibiadata'
import type { Character } from '../data/characters'
import { useAvoidedGuilds, useOnline } from '../data/party'
import { baseVocationOf, shareRange } from '../lib/party'
import { partyPmText } from '../lib/partyPm'
import { ageText } from '../lib/market'
import { IconCopy, IconRefresh, IconX } from './icons'
import { InfoTip } from './InfoTip'
import { ToolBar, ToolField } from './ds'
import { ListBar } from './ListControls'
import { useListView } from './useListView'
import { useToast } from './ui'
import { fmt, locale, useT } from '../i18n'

type Sort = 'level' | 'near' | 'name'
const VOCATIONS = ['Knight', 'Paladin', 'Sorcerer', 'Druid', 'Monk'] as const
type Voc = (typeof VOCATIONS)[number]
const byName = (a: OnlinePlayer, b: OnlinePlayer) => a.name.localeCompare(b.name)
const characterUrl = (name: string) => `https://www.tibia.com/community/?name=${encodeURIComponent(name)}`

const PM_KEY = 'tibiagram.party.pm.v1'

function loadPm(fallback: string): string {
  try {
    const raw = localStorage.getItem(PM_KEY)
    // null = never set → use the translated default; '' = cleared on purpose.
    if (raw !== null) return raw
  } catch {
    /* storage unavailable */
  }
  return fallback
}

function savePm(text: string) {
  try {
    localStorage.setItem(PM_KEY, text)
  } catch {
    /* kept for this visit */
  }
}

export function PartyFinder({ character }: { character: Character | null }) {
  const t = useT()
  const toast = useToast()
  const world = character?.world.trim() ?? ''
  const level = character?.level ?? 0
  const online = useOnline(world && level ? world : '')
  const { guilds, add, remove } = useAvoidedGuilds()
  const [guildInput, setGuildInput] = useState('')
  const [guildNote, setGuildNote] = useState<string | null>(null)
  const defaultPm = t('party.pmDefault')
  const [pm, setPm] = useState(() => loadPm(defaultPm))
  /** Empty = every vocation; otherwise only the pressed ones. */
  const [vocs, setVocs] = useState<Set<Voc>>(() => new Set())
  // The level range: the character's share range unless typed over (for that level).
  const [typed, setTyped] = useState<{ level: number; lo: number; hi: number } | null>(null)
  const [shareLo, shareHi] = shareRange(level)
  const lo = typed?.level === level ? typed.lo : shareLo
  const hi = typed?.level === level ? typed.hi : shareHi
  const setRange = (next: { lo?: number; hi?: number }) => setTyped({ level, lo: next.lo ?? lo, hi: next.hi ?? hi })

  const avoided = useMemo(() => new Set(guilds.flatMap((g) => g.members ?? []).map((n) => n.toLowerCase())), [guilds])
  const own = character?.name.trim().toLowerCase()
  const rows = useMemo(
    () =>
      (online.players ?? []).filter(
        (p) =>
          p.level >= lo &&
          p.level <= hi &&
          p.name.toLowerCase() !== own &&
          !avoided.has(p.name.toLowerCase()) &&
          (vocs.size === 0 || vocs.has(baseVocationOf(p.vocation) as Voc)),
      ),
    [online.players, lo, hi, own, avoided, vocs],
  )

  const vocCounts = useMemo(() => {
    const counts: Record<Voc, number> = { Knight: 0, Paladin: 0, Sorcerer: 0, Druid: 0, Monk: 0 }
    for (const p of online.players ?? []) {
      if (p.level < lo || p.level > hi || p.name.toLowerCase() === own || avoided.has(p.name.toLowerCase())) continue
      const v = baseVocationOf(p.vocation)
      if (v in counts) counts[v as Voc]++
    }
    return counts
  }, [online.players, lo, hi, own, avoided])

  const list = useListView<OnlinePlayer, Sort>(rows, {
    scope: 'tools.party',
    sorts: {
      near: { label: t('party.sortNear'), dir: 'asc', compare: (a, b) => Math.abs(a.level - level) - Math.abs(b.level - level) },
      level: { label: t('party.sortLevel'), dir: 'desc', compare: (a, b) => a.level - b.level },
      name: { label: t('party.sortName'), dir: 'asc', compare: byName },
    },
    defaultSort: 'near',
    primary: 3,
    tieBreak: byName,
    search: (p) => p.name,
  })

  if (!character) return <p className="muted">{t('party.noCharacter')}</p>
  if (!world || !level) return <p className="muted">{t('party.noLevel')}</p>

  const addGuild = async () => {
    const name = guildInput.trim()
    if (!name) return
    setGuildNote(null)
    const result = await add(name)
    if (result === 'ok') setGuildInput('')
    else setGuildNote(t(result === 'missing' ? 'party.guildMissing' : 'party.guildFailed', { name }))
  }

  const setMessage = (text: string) => {
    setPm(text)
    savePm(text)
  }

  const copyRow = async (name: string) => {
    const text = partyPmText(name, pm)
    try {
      await navigator.clipboard.writeText(text)
      toast(t('party.copied'))
    } catch {
      toast(t('party.copyFailed'))
    }
  }

  const toggleVoc = (v: Voc) => {
    setVocs((prev) => {
      const next = new Set(prev)
      if (next.has(v)) next.delete(v)
      else next.add(v)
      // All five pressed is the same as none: show everyone.
      if (next.size === VOCATIONS.length) return new Set()
      return next
    })
  }

  const status = online.loading
    ? t('party.reading')
    : online.failed
      ? t('party.failed')
      : online.at
        ? t('party.readAt', { age: ageText(online.at, Date.now(), locale()), n: fmt(online.players?.length ?? 0) })
        : null

  return (
    <div className="stack gap-4">
      <ToolBar actions={status && <span className="muted small">{status}</span>}>
        <ToolField label={t('party.minLevel')}>
          <input
            className="input tool-settings-num"
            type="number"
            min={1}
            value={lo}
            onChange={(e) => setRange({ lo: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
          />
        </ToolField>
        <ToolField label={t('party.maxLevel')}>
          <input
            className="input tool-settings-num"
            type="number"
            min={1}
            value={hi}
            onChange={(e) => setRange({ hi: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
          />
        </ToolField>
        <div className="field">
          <span className="field-label">{t('party.vocation')}</span>
          <div className="chips" role="group" aria-label={t('party.vocation')}>
            {VOCATIONS.map((v) => (
              <button key={v} type="button" className="chip" aria-pressed={vocs.has(v)} onClick={() => toggleVoc(v)}>
                {v}
                <span className="muted">{vocCounts[v]}</span>
              </button>
            ))}
          </div>
        </div>
        <ToolField
          label={
            <>
              {t('party.pm')} <InfoTip>{t('party.pmHelp')}</InfoTip>
            </>
          }
        >
          <input className="input" value={pm} placeholder={t('party.pmPlaceholder')} onChange={(e) => setMessage(e.target.value)} />
        </ToolField>
      </ToolBar>

      <ListBar
        list={list}
        search={{ label: t('party.search'), placeholder: t('party.search') }}
        count={(n) => t('party.playersN', { n })}
        actions={
          <button type="button" className="btn" disabled={online.loading} onClick={online.refresh} title={t('party.refresh')}>
            <IconRefresh /> {t('party.refresh')}
          </button>
        }
        settings={
          <div className="stack gap-2">
            <label className="field field-md">
              <span className="field-label">{t('party.avoid')}</span>
              <span className="row gap-2">
                <input
                  className="input"
                  value={guildInput}
                  placeholder={t('party.guildPlaceholder')}
                  onChange={(e) => setGuildInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void addGuild()}
                />
                <button type="button" className="btn btn-sm" onClick={() => void addGuild()}>
                  {t('party.add')}
                </button>
              </span>
              {guildNote && <span className="field-hint">{guildNote}</span>}
            </label>
            {guilds.length > 0 && (
              <div className="row gap-2 wrap">
                {guilds.map((g) => (
                  <span key={g.name} className="tag" title={g.members ? t('party.members', { n: g.members.length }) : undefined}>
                    {g.name}
                    {g.members ? ` (${g.members.length})` : g.failed ? ' (!)' : ''}{' '}
                    <button type="button" className="linkish" aria-label={t('party.remove', { name: g.name })} onClick={() => remove(g.name)}>
                      <IconX />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        }
      />

    <section className="card card-pad stack gap-3">
      {online.players && (
        <>
          <table className="boost-table">
            <thead>
              <tr>
                <th aria-label={t('party.copyCol')} />
                <th>{t('party.name')}</th>
                <th className="num">{t('party.level')}</th>
                <th>{t('party.vocation')}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((p) => (
                <tr key={p.name}>
                  <td>
                    <button type="button" className="btn btn-icon btn-sm" aria-label={t('party.copy', { name: p.name })} title={t('party.copy', { name: p.name })} onClick={() => void copyRow(p.name)}>
                      <IconCopy />
                    </button>
                  </td>
                  <td>
                    <a href={characterUrl(p.name)} target="_blank" rel="noreferrer">
                      {p.name}
                    </a>
                  </td>
                  <td className="num">{p.level}</td>
                  <td>{p.vocation}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.items.length && <p className="muted small">{t('filter.nothingMatches')}</p>}
        </>
      )}
      <p className="muted small">{t('party.source')}</p>
    </section>
    </div>
  )
}
