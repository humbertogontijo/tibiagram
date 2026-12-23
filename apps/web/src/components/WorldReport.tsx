/**
 * Reading the world from the game: players ask a Guide NPC about the world changes, then paste the
 * chat (or pick the file the game's "Save Window" wrote). What it says is kept on this device until
 * server save (`data/worldStatus.ts`), and shared as a link or, when the player turned it on, on
 * Nostr (`share/kinds/guide.ts`). Answers other players shared on Nostr show beside the player's own.
 *
 * - `WorldReportButton`, `ReadFoot`: the "Read from the game" dialog, at the foot of the World
 *   changes card.
 * - `MiniWorldChangesLink`: "All mini world changes", like "All world changes".
 * - `GuideSaid`: a world change's answer today, under its row, with who shared it.
 * - `MiniWorldChanges`: Today's mini world changes, from Observer (the player's own, or what other
 *   players' Observer shared).
 */
import { useEffect, useMemo, useState, type ChangeEvent, type ClipboardEvent, type ReactNode } from 'react'
import { GUIDE_ANSWERS, parseConsole, sentenceIndex, type GuideReport, type ParsedConsole } from '@tibiagram/shared/worldStatus'
import type { SharedStamp } from '@tibiagram/tibia-observer'
import type { Catalog } from '../data/catalog'
import type { Character } from '../data/characters'
import { useImported } from '../data/imported'
import { clearWorldStatus, forgetWorldGuide, saveWorldStatus, useWorldStatus } from '../data/worldStatus'
import { lastServerSaveMs } from '../lib/monsterChecks'
import { publishGuideLater, useSharedWorldDay } from '../nostr/hooks'
import { useNostrSettings } from '../nostr/settings'
import type { Author } from '../nostr/trust'
import { useObserverLive } from '../observer/useObserver'
import { GuideStateText } from './GuideState'
import { guideStateAt, guideStateLine } from '../lib/guideStates'
import { WorldNow } from '../observer/WorldNow'
import { listedOffers } from './EventCalendar'
import { PlaceTiles, placeOf, usePlaceIndex, type PlaceTile } from './PlaceTiles'
import { GameInputButton, GameInputDialog, type GameInputTabs } from './GameInput'
import { IconAlert, IconCheck, IconCopy, IconEdit, IconInfo, IconPaste, IconX } from './icons'
import { AuthorName, SharedStampLabel } from './NostrAuthor'
import { Dialog, useToast } from './ui'
import { locale, tr, useT } from '../i18n'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const MOD = isMac ? '⌘' : 'Ctrl'
const time = (iso: string) => new Date(iso).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The guide keywords to say, in the order guides list them. */
const KEYWORDS = GUIDE_ANSWERS.map((g) => g.keywords[0]!)
/** The world changes that can be picked by hand: the ones whose answers we know. */
const PICKABLE = GUIDE_ANSWERS.filter((g) => g.says.length > 0)

export function WorldReportButton({ character, className = 'btn btn-sm' }: { character: Character; className?: string }) {
  const [open, setOpen] = useState(false)
  if (!character.world.trim()) return null
  return (
    <>
      <GameInputButton className={className} onClick={() => setOpen(true)} />
      {open && <WorldReportDialog character={character} onClose={() => setOpen(false)} />}
    </>
  )
}

function WorldReportDialog({ character, onClose }: { character: Character; onClose: () => void }) {
  const t = useT()
  const world = character.world.trim()
  const [text, setText] = useState('')
  const parsed = useMemo<ParsedConsole | null>(() => {
    if (!text.trim()) return null
    const now = Date.now()
    return parseConsole(text, { now: new Date(now), since: new Date(lastServerSaveMs(now)) })
  }, [text])
  const otherChar = !!parsed?.askers.length && !parsed.askers.some((a) => sameName(a, character.name))
  const found = parsed?.guide.length ?? 0
  const publish = useNostrSettings().share
  const [tab, setTab] = useState<'chat' | 'pick'>('chat')
  const tabs: GameInputTabs<'chat' | 'pick'> = {
    items: [
      { key: 'chat', icon: <IconPaste />, label: t('wr.tabChat') },
      { key: 'pick', icon: <IconEdit />, label: t('wr.tabPick') },
    ],
    active: tab,
    onPick: setTab,
  }

  // Picking by hand: each world change's answer today (its index in `says`; -1: not asked), starting
  // from what's known today (read here, or shared).
  const today = useGuideToday(world)
  const own = useWorldStatus(world)
  const known = useMemo(
    () => Object.fromEntries(PICKABLE.map((g) => [g.change, today[g.change] ? sentenceIndex(g, today[g.change]!.says[0] ?? '') : -1])),
    [today],
  )
  const [picks, setPicks] = useState<Record<string, number>>({})
  const pickOf = (change: string) => picks[change] ?? known[change] ?? -1
  const changed = PICKABLE.filter((g) => picks[g.change] != null && picks[g.change] !== known[g.change])

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    e.preventDefault()
    setText(e.clipboardData.getData('text/plain'))
  }
  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (!files.length) return
    setText((await Promise.all(files.map((f) => f.text()))).join('\n'))
  }
  const savePicks = () => {
    const at = new Date().toISOString()
    const reports: GuideReport[] = changed.filter((g) => pickOf(g.change) >= 0).map((g) => ({ change: g.change, at, says: [g.says[pickOf(g.change)]!] }))
    const forget = changed.filter((g) => pickOf(g.change) < 0 && own?.guide[g.change]).map((g) => g.change)
    if (reports.length) saveWorldStatus({ world, guide: Object.fromEntries(reports.map((g) => [g.change, g])) })
    forgetWorldGuide(world, forget)
    publishGuideLater(world, reports)
    onClose()
  }
  const save = () => {
    if (!parsed) return
    saveWorldStatus({ world, guide: Object.fromEntries(parsed.guide.map((g) => [g.change, g])) })
    publishGuideLater(world, parsed.guide)
    onClose()
  }

  const saveLabel = t(publish ? 'wr.saveShare' : 'wr.save')
  const publishNote = publish ? <span className="muted small">{t('wr.publishNote')}</span> : null

  if (tab === 'pick')
    return (
      <GameInputDialog
        open
        onClose={onClose}
        tabs={tabs}
        source={t('wr.source', { world })}
        how={t('wr.pickHow')}
        help={<p>{t(publish ? 'wr.subPublish' : 'wr.sub', { world })}</p>}
        body={
          <ul className="wr-pick">
            {PICKABLE.map((g) => (
              <li key={g.change}>
                <label htmlFor={`wr-pick-${g.change}`}>
                  <b>{g.change}</b>
                </label>
                <select
                  id={`wr-pick-${g.change}`}
                  className="select"
                  value={pickOf(g.change)}
                  onChange={(e) => setPicks((p) => ({ ...p, [g.change]: Number(e.target.value) }))}
                >
                  <option value={-1}>{t('wr.pickNone')}</option>
                  {g.says.map((say, i) => {
                    const state = guideStateAt(g.change, i)
                    return (
                      <option key={i} value={i} title={say}>
                        {state ? guideStateLine(state, t) : say}
                      </option>
                    )
                  })}
                </select>
              </li>
            ))}
          </ul>
        }
        actions={publishNote}
        apply={{ label: saveLabel, disabled: !changed.length, onClick: savePicks }}
      />
    )

  return (
    <GameInputDialog
      open
      onClose={onClose}
      tabs={tabs}
      source={t('wr.source', { world })}
      how={t('wr.how')}
      help={
        <>
          <p>{t('wr.step1Text')}</p>
          <p>{tr('wr.step3Guide', { c: <><kbd>{MOD}</kbd> + <kbd>C</kbd></>, save: <i>Save Window</i> })}</p>
          <p>{t(publish ? 'wr.subPublish' : 'wr.sub', { world })}</p>
        </>
      }
      input={
        <div className="stack gap-2">
          <SayList />
          <div className={`paste-zone compact${found ? ' ok' : ''}`}>
            <textarea aria-label={t('wr.pasteHere')} value="" onChange={() => {}} onPaste={onPaste} />
            <div className="paste-zone-label" aria-hidden>
              {found ? (
                <>
                  <span className="paste-ok">
                    <IconCheck />
                  </span>
                  <span className="grow">
                    <b>{t('wr.readGuide', { n: parsed!.guide.length })}</b>
                  </span>
                  <span className="muted small paste-again">{t('imp.pasteAgain')}</span>
                </>
              ) : (
                <>
                  <IconPaste />
                  <span>{tr('imp.clickPress', { keys: <><kbd>{MOD}</kbd> + <kbd>V</kbd></> })}</span>
                </>
              )}
            </div>
          </div>
          <div className="wr-file-row">
            <label className="btn btn-sm wr-file">
              {t('wr.pickFile')}
              <input type="file" accept=".txt,text/plain" multiple onChange={onFiles} />
            </label>
            <SavedFileHint file="NPCs.txt" />
          </div>
        </div>
      }
      reading={parsed ? <ReadFrom parsed={parsed} otherChar={otherChar} name={character.name} /> : null}
      foundCount={parsed ? t('wr.readGuide', { n: found }) : undefined}
      found={parsed ? <ReadResult parsed={parsed} /> : null}
      actions={publishNote}
      apply={{ label: saveLabel, disabled: !found || otherChar, onClick: save }}
    />
  )
}

type Os = 'mac' | 'windows' | 'linux'
const OS: Os = typeof navigator === 'undefined' ? 'windows' : /Mac|iPhone|iPad/.test(navigator.platform) ? 'mac' : /Linux|X11/.test(navigator.platform) ? 'linux' : 'windows'

/**
 * Where the game's "Save Window" usually writes `file`: the client's `log` folder, inside the package
 * the launcher installs (macOS: the app bundle's Resources).
 */
function savedFilePath(file: string, os: Os): string {
  if (os === 'mac') return `~/Library/Application Support/CipSoft GmbH/Tibia/packages/Tibia.app/Contents/Resources/log/${file}`
  if (os === 'linux') return `~/.local/share/CipSoft GmbH/Tibia/packages/Tibia/log/${file}`
  return `%LOCALAPPDATA%\\Tibia\\packages\\Tibia\\log\\${file}`
}

/** The saved file's usual place, to copy, and (behind an "i") how to open it in the file picker. */
function SavedFileHint({ file }: { file: string }) {
  const t = useT()
  const [help, setHelp] = useState(false)
  const [copied, copy] = useCopy()
  const path = savedFilePath(file, OS)
  // Wraps only after a separator, never inside a folder or file name.
  const parts = path.split(/(?<=[/\\])/)
  return (
    <div className="wr-path">
      <span className="muted small">{t('wr.pathUsual')}</span>
      <div className="wr-path-box">
        <code title={path}>
          {parts.map((part, i) => (
            <span key={i}>
              {part}
              <wbr />
            </span>
          ))}
        </code>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => copy(path)} aria-label={t('wr.copyPath')} title={t('wr.copyPath')}>
          {copied ? <IconCheck /> : <IconCopy />}
        </button>
      </div>
      <button type="button" className="linkish small wr-path-help" aria-expanded={help} onClick={() => setHelp((h) => !h)}>
        <IconInfo /> {t('wr.pathHelp')}
      </button>
      {help && (
        <p className="muted small">
          {tr(OS === 'mac' ? 'wr.pathMac' : OS === 'linux' ? 'wr.pathLinux' : 'wr.pathWindows', {
            keys: OS === 'mac' ? <><kbd>⌘</kbd> + <kbd>⇧</kbd> + <kbd>G</kbd></> : <><kbd>Ctrl</kbd> + <kbd>L</kbd></>,
            field: <i>{OS === 'windows' ? 'File name' : ''}</i>,
          })}
        </p>
      )}
    </div>
  )
}

/**
 * What to say to the Guide NPC, in order: each a button that copies it, to paste into the game's
 * chat. The last one copied stays selected and the ones before keep a check, so after pasting it's
 * clear where you are.
 */
function SayList() {
  const t = useT()
  const toast = useToast()
  const [last, setLast] = useState<string | null>(null)
  const [done, setDone] = useState<Set<string>>(new Set())
  const copy = (word: string) =>
    void navigator.clipboard.writeText(word).then(
      () => {
        setLast(word)
        setDone((d) => new Set(d).add(word))
        toast(t('wr.copiedWord', { word }))
      },
      () => toast(t('wr.copyFailed')),
    )
  return (
    <div className="wr-keywords" role="group" aria-label={t('wr.sayLabel')}>
      {['hi', ...KEYWORDS].map((k) => (
        <button
          key={k}
          type="button"
          className={`wr-say${last === k ? ' on' : done.has(k) ? ' done' : ''}`}
          aria-pressed={last === k}
          title={last === k ? t('wr.sayCopied') : t('wr.sayCopy')}
          onClick={() => copy(k)}
        >
          {done.has(k) && <IconCheck />}
          {k}
        </button>
      ))}
    </div>
  )
}

/** Copies `text`; says so for a moment. */
function useCopy(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const id = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(id)
  }, [copied])
  return [
    copied,
    (text: string) =>
      void navigator.clipboard.writeText(text).then(
        () => setCopied(true),
        () => {},
      ),
  ]
}


/** Whose chat it is, and the lines left out of it. */
function ReadFrom({ parsed, otherChar, name }: { parsed: ParsedConsole; otherChar: boolean; name: string }) {
  const t = useT()
  const notes = [
    parsed.askers.length ? t('wr.askedBy', { who: parsed.askers.join(', ') }) : null,
    parsed.old ? t('wr.old', { n: parsed.old }) : null,
    parsed.untimed ? t('wr.untimed') : null,
  ].filter(Boolean)
  return (
    <div className="stack gap-2">
      {otherChar && (
        <div className="banner banner-danger">
          <IconAlert />
          <span>{t('wr.otherChar', { who: parsed.askers.join(', '), name })}</span>
        </div>
      )}
      {notes.map((n) => (
        <p key={n} className="muted small">
          {n}
        </p>
      ))}
    </div>
  )
}

/** The answers read: known ones, then ones we can't place yet. */
function ReadResult({ parsed }: { parsed: ParsedConsole }) {
  const t = useT()
  return (
    <div className="stack gap-2">
      {!parsed.guide.length && <p className="muted">{t('wr.nothing')}</p>}
      {parsed.guide.length > 0 && (
        <ul className="wr-read">
          {parsed.guide.map((g) => (
            <li key={g.change}>
              <b>{g.change}</b> <GuideSaid report={g} />
            </li>
          ))}
        </ul>
      )}
      {parsed.unknown.length > 0 && (
        <div className="muted small">
          <p>{t('wr.unknown')}</p>
          <ul className="wr-read">
            {parsed.unknown.map((u) => (
              <li key={u.change}>
                <b>{u.change}</b> <q>{u.says.join(' ')}</q>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** A guide answer today: this device's own reading, or one other players shared (with who read it). */
export type GuideToday = GuideReport & { shared?: { authors: Author[]; others: number }; from?: SharedStamp }

/** What a guide said about a world change today, and when (and, shared by others, who read it). */
export function GuideSaid({ report }: { report: GuideToday }) {
  const t = useT()
  return (
    <span className="guide-said">
      <GuideStateText change={report.change} says={report.says[0] ?? ''} />
      {report.count != null && <span className="muted"> · {t('wr.actions', { n: report.count })}</span>} <span className="muted">· {time(report.at)}</span>
      {report.shared && <SharedBy {...report.shared} />}
      {report.from && (
        <>
          {' · '}
          <SharedStampLabel stamp={report.from} />
        </>
      )}
    </span>
  )
}

/** "read by Knightly ✓, npub1… and 2 more · 1 read something else" */
function SharedBy({ authors, others }: { authors: Author[]; others: number }) {
  const t = useT()
  const shown = authors.slice(0, 3)
  return (
    <span className="muted shared-by">
      {' · '}
      {t('wr.readBy')}{' '}
      {shown.map((a, i) => (
        <span key={a.pubkey}>
          {i > 0 && ', '}
          <AuthorName author={a} />
        </span>
      ))}
      {authors.length > shown.length && <> {t('wr.andMore', { n: authors.length - shown.length })}</>}
      {others > 0 && <> · {t('wr.readOther', { n: others })}</>}
    </span>
  )
}

const NO_GUIDE: Record<string, GuideToday> = {}

/** Today's guide answer for each world change on `world`, by change name: this device's own first, then what others shared (added by hand, or live). */
export function useGuideToday(world: string): Record<string, GuideToday> {
  const local = useWorldStatus(world)
  const shared = useSharedWorldDay(world)
  const imported = useImported().guide[world.trim().toLowerCase()]
  const localJson = JSON.stringify(local?.guide ?? null)
  return useMemo(() => {
    const out: Record<string, GuideToday> = {}
    const since = lastServerSaveMs(Date.now())
    for (const [change, g] of Object.entries(shared?.guide ?? {})) if (Date.parse(g.report.at) >= since) out[change] = { ...g.report, shared: { authors: g.authors, others: g.others } }
    // Added by hand from others (automatic receiving off), stamped; this device's own reading wins.
    for (const g of Object.values(imported ?? {})) if (Date.parse(g.at) >= since) out[g.change] = g
    for (const g of Object.values(local?.guide ?? {})) out[g.change] = g
    return Object.keys(out).length ? out : NO_GUIDE
    // `local` is a new object each render: its JSON says whether it changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [localJson, shared, imported])
}

/** The mini world changes on the character's world: what Observer shows (the player's own, or what others shared). */
export function MiniWorldChanges({ catalog, character }: { catalog: Catalog; character: Character }) {
  const t = useT()
  const world = character.world.trim()
  const live = useObserverLive()
  const watched = live.linked && (live.state?.watch.worlds.some((w) => sameName(w.world, world)) ?? false)
  if (!world) return null
  return (
    <div className="stack gap-2">
      {live.linked && !watched && (
        <div className="banner">
          <IconAlert />
          <span>{t('brief.notWatched', { world })}</span>
        </div>
      )}
      <WorldNow
        catalog={catalog}
        character={character}
        kinds={['miniWorldChange']}
        // Without Observer, what shows is what other players' Observer shared (Nostr).
        empty={<p className="muted small">{live.linked ? t('wr.quiet') : t('wr.noneShared', { world })}</p>}
      />
    </div>
  )
}

/** A Today card's last row: what was read today (`children`, when anything was) and the button to read it. */
export function ReadFoot({ character, children }: { character: Character; children?: ReactNode }) {
  const t = useT()
  const [confirmClear, setConfirmClear] = useState(false)
  const world = character.world.trim()
  const status = useWorldStatus(world)
  if (!world) return null
  const has = !!status && Object.keys(status.guide).length > 0
  const clearLabel = t('wr.clearGuide', { world })
  return (
    <div className="tile">
      <span className="tile-body tile-sub">{children}</span>
      {has && (
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => setConfirmClear(true)} title={clearLabel}>
          <IconX /> {t('wr.clear')}
        </button>
      )}
      <WorldReportButton character={character} />
      <Dialog
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        title={t('wr.clear')}
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmClear(false)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => {
                clearWorldStatus(world)
                setConfirmClear(false)
              }}
            >
              {t('wr.clear')}
            </button>
          </>
        }
      >
        <p className="m-0">{clearLabel}</p>
      </Dialog>
    </div>
  )
}

/** Every mini world change with its offers as tiles, by area and subarea. */
export function AllMiniWorldChanges({ catalog, character }: { catalog: Catalog; character: Character | null }) {
  const t = useT()
  const index = usePlaceIndex()
  const tiles = useMemo<PlaceTile[]>(
    () =>
      index
        ? (catalog.mwc ?? []).map((m) => ({
            key: m.key,
            title: m.name,
            line: m.location,
            pin: !!m.location,
            offers: listedOffers(catalog, m, character),
            place: placeOf(index, m.location),
          }))
        : [],
    [catalog, character, index],
  )
  if (!index) return <p className="muted">{t('common.loading')}</p>
  return <PlaceTiles catalog={catalog} tiles={tiles} name={character?.name ?? t('events.you')} />
}

/** "All mini world changes": every one in a dialog, like "All world changes". */
export function MiniWorldChangesLink({ catalog, character, className = 'linkish small' }: { catalog: Catalog; character: Character | null; className?: string }) {
  const t = useT()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {t('wr.allMini')}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('world.mwc')} subtitle={t('wr.allMiniSub')} wide>
        {open && <AllMiniWorldChanges catalog={catalog} character={character} />}
      </Dialog>
    </>
  )
}
