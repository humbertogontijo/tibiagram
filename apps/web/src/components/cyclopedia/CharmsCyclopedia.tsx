/**
 * The Cyclopedia's charms, laid out like the client's charm window: Major / Minor tabs over a grid
 * of charm cards (the client's icons, framed by the grade reached, greyed while locked, with what
 * the next grade costs), and beside it the charm picked (what it does at each grade, unlocking and
 * upgrading it) and the balance of charm points and Minor Charm Echoes (see `lib/charms.ts`).
 *
 * The grades are the selected character's (they save straight away; a shared character is
 * read-only). With no character the charms can still be browsed. The charm picked is in the link
 * (`?charm=`).
 */
import { useMemo, useRef, type CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Catalog, CharmEntry } from '../../data/catalog'
import { saveCharacter, type Character } from '../../data/characters'
import { charmEffect } from '../../lib/charmEffects'
import { charmBudget, STAGES, type Pool } from '../../lib/charms'
import { assetUrl } from '../../lib/paths'
import { fmt, useT } from '../../i18n'
import { ClientPanel } from '../ClientPanel'
import './cyclopedia.css'

const ROMAN = ['', 'I', 'II', 'III']
const image = (name: string) => assetUrl(`charms/${name}.png`)
type Kind = 'Major' | 'Minor'

/** The charm's icon from the client's strip, on its grade's frame; greyed while locked. */
function CharmIcon({ charm, grade }: { charm: CharmEntry; grade: number }) {
  const icon = { backgroundImage: `url(${image('monster-bonus-effects')})`, backgroundPosition: `${-(charm.gid ?? 0) * 32}px 0` } as CSSProperties
  return (
    <span className={`charm-slot${grade ? '' : ' charm-locked'}`}>
      {grade > 0 && <img className="charm-frame" src={image(`backdrop_charmgrade${grade}`)} alt="" />}
      <span className="charm-icon" role="img" aria-label={charm.name} style={icon} />
    </span>
  )
}

/** A price in charm points or Minor Charm Echoes, with the client's coin. */
function Cost({ n, kind }: { n: number; kind: Kind }) {
  const t = useT()
  const label = t(kind === 'Major' ? 'cyc.charms.pointsUnit' : 'cyc.charms.echoesUnit')
  return (
    <span className="charm-cost" title={label}>
      {fmt(n)}
      <img src={image(kind === 'Major' ? 'charm-points' : 'minor-charm-echoes')} alt={label} />
    </span>
  )
}

export function CharmsCyclopedia({ catalog, character }: { catalog: Catalog; character: Character | null }) {
  const t = useT()
  const [params, setParams] = useSearchParams()
  const editable = !!character && character.source.kind !== 'shared'
  const budget = useMemo(() => (character ? charmBudget(catalog, character) : null), [catalog, character])
  const gradeOf = (key: string) => budget?.charms.find((r) => r.charm.key === key)?.stage ?? 0

  const selected = catalog.charm.find((c) => c.key === params.get('charm')) ?? null
  const kind: Kind = selected?.type ?? (params.get('tab') === 'minor' ? 'Minor' : 'Major')
  const charms = useMemo(() => catalog.charm.filter((c) => c.type === kind).sort((a, b) => a.name.localeCompare(b.name)), [catalog, kind])
  const pick = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v == null) next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }

  // Stacked (a phone): the charm picked is under the grid, so go to it.
  const sideRef = useRef<HTMLDivElement>(null)
  const open = (key: string) => {
    pick({ charm: key, tab: null })
    if (window.matchMedia('(max-width: 899px)').matches) requestAnimationFrame(() => sideRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  function setGrade(key: string, grade: number) {
    if (!character || !editable) return
    const next = { ...character.charms }
    if (grade <= 0) delete next[key]
    else next[key] = grade
    saveCharacter({ ...character, charms: next })
  }

  return (
    <div className="stack">
      {character && !editable && <div className="banner">{t('char.readOnly')}</div>}
      <div className="charms-cyc">
        <ClientPanel title={t('tools.charms')}>
          <div className="charm-tabs" role="tablist" aria-label={t('tools.charms')}>
            {(['Major', 'Minor'] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                className="btn btn-sm charm-tab"
                aria-selected={kind === k}
                onClick={() => pick({ tab: k === 'Minor' ? 'minor' : null, charm: null })}
              >
                <img src={image(k === 'Major' ? 'icon-charms-major' : 'icon-charms-minor')} alt="" />
                {t(k === 'Major' ? 'cyc.charms.major' : 'cyc.charms.minor')}
              </button>
            ))}
          </div>
          <ul className="charm-grid">
            {charms.map((charm) => {
              const grade = gradeOf(charm.key)
              const next = grade < STAGES ? charm.costs[grade] : undefined
              return (
                <li key={charm.key}>
                  <button type="button" className="charm-card" aria-pressed={charm.key === selected?.key} onClick={() => open(charm.key)}>
                    <span className="charm-card-name">{charm.name}</span>
                    <CharmIcon charm={charm} grade={grade} />
                    <span className="small">
                      {next == null ? <span className="muted">{t('cyc.charms.maxGrade')}</span> : <Cost n={next} kind={charm.type} />}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </ClientPanel>

        <div ref={sideRef} className="charms-side cyc-detail-anchor">
          <ClientPanel title={selected?.name ?? t('cyc.charms.selected')}>
            {selected ? (
              <CharmDetails charm={selected} grade={gradeOf(selected.key)} editable={editable} onGrade={(g) => setGrade(selected.key, g)} />
            ) : (
              <p className="muted">{t('cyc.charms.pick')}</p>
            )}
          </ClientPanel>
          <ClientPanel title={t('cyc.charms.balance')}>
            {character && budget ? (
              <Balance character={character} points={budget.points} echoes={budget.echoes} editable={editable} />
            ) : (
              <div className="stack gap-2">
                <p className="muted small">{t('cyc.charms.needCharacter')}</p>
                <Link to="/add" className="btn btn-sm btn-primary charm-add">
                  {t('acct.addCharacter')}
                </Link>
              </div>
            )}
          </ClientPanel>
        </div>
      </div>
    </div>
  )
}

/** The charm picked: its effect at each grade with that grade's cost, and the unlock / upgrade buttons. */
function CharmDetails({ charm, grade, editable, onGrade }: { charm: CharmEntry; grade: number; editable: boolean; onGrade: (g: number) => void }) {
  const t = useT()
  const next = grade < STAGES ? grade + 1 : null
  return (
    <div className="stack gap-3">
      <div className="charm-head">
        <CharmIcon charm={charm} grade={grade} />
        <div className="stack gap-1">
          <span className="small muted">
            {t(charm.type === 'Major' ? 'cyc.charms.majorOne' : 'cyc.charms.minorOne')} · {grade ? t('cyc.charms.grade', { g: ROMAN[grade]! }) : t('cyc.charms.locked')}
          </span>
          <span className="small">{charmEffect(charm.gid, grade || 1)}</span>
        </div>
      </div>
      <ol className="charm-grades">
        {[1, 2, 3].map((g) => (
          <li key={g} className={g <= grade ? 'on' : undefined}>
            <span className="charm-grade-n">{ROMAN[g]}</span>
            <span className="small">{charmEffect(charm.gid, g)}</span>
            <Cost n={charm.costs[g - 1] ?? 0} kind={charm.type} />
          </li>
        ))}
      </ol>
      {editable && (
        <div className="charm-actions">
          {next != null && (
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onGrade(next)}>
              {grade ? t('cyc.charms.upgrade', { g: ROMAN[next]! }) : t('cyc.charms.unlock')}
            </button>
          )}
          {grade > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => onGrade(grade - 1)}>
              {grade > 1 ? t('cyc.charms.downgrade', { g: ROMAN[grade - 1]! }) : t('cyc.charms.lock')}
            </button>
          )}
        </div>
      )}
      {charm.type === 'Major' && <p className="muted small">{t('charms.paidPoints')}</p>}
    </div>
  )
}

/** Charm points and Minor Charm Echoes left, and the promotion and Charm Expansion switches. */
function Balance({ character, points, echoes, editable }: { character: Character; points: Pool; echoes: Pool; editable: boolean }) {
  const t = useT()
  function setFlag(field: 'promoted' | 'charmExpansion', on: boolean) {
    const next = { ...character }
    if (on) next[field] = true
    else delete next[field]
    saveCharacter(next)
  }
  return (
    <div className="stack gap-3">
      <PoolRow label={t('charms.points')} pool={points} kind="Major" />
      <PoolRow label={t('charms.echoes')} pool={echoes} kind="Minor" />
      {points.available < 0 && <p className="small charm-warn">{t('charms.overPoints', { n: fmt(-points.available) })}</p>}
      {echoes.available < 0 && <p className="small charm-warn">{t('charms.overEchoes', { n: fmt(-echoes.available) })}</p>}
      <div className="chips">
        {(['promoted', 'charmExpansion'] as const).map((f) => (
          <button key={f} type="button" className="chip" aria-pressed={!!character[f]} disabled={!editable} onClick={() => setFlag(f, !character[f])}>
            {t(f === 'promoted' ? 'charms.promoted' : 'charms.expansion')}
          </button>
        ))}
      </div>
    </div>
  )
}

function PoolRow({ label, pool, kind }: { label: string; pool: Pool; kind: Kind }) {
  const t = useT()
  const pct = pool.max ? Math.min(100, (pool.spent / pool.max) * 100) : 0
  return (
    <div className="stack gap-1">
      <div className="charm-pool-row">
        <span className="small muted">{label}</span>
        <span className={pool.available < 0 ? 'charm-left neg' : 'charm-left'}>
          <Cost n={pool.available} kind={kind} />
        </span>
      </div>
      <div className="charm-meter" title={t('charms.spentOfMax', { n: fmt(pool.spent), max: fmt(pool.max) })}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <span className="small muted">{t('charms.earnedSpent', { earned: fmt(pool.earned), spent: fmt(pool.spent) })}</span>
    </div>
  )
}
