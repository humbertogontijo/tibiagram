/**
 * Bestiary and bosstiary kills from the game's Hunting Session Analyser, as an "Input from the
 * game" (./GameInput): the player pastes what "Copy to Clipboard" gives, reviews what each monster
 * gains, and applying puts it in the edit draft. Read in the browser, never uploaded (see
 * `lib/huntLog.ts`).
 */
import { useMemo, useState } from 'react'
import type { Catalog } from '../data/catalog'
import type { Character } from '../data/characters'
import { applyHunt, markImported, parseHuntLog, planHunt, wasImported, type HuntGain } from '../lib/huntLog'
import { entryRow } from '../lib/entryRow'
import { fmt, useT } from '../i18n'
import { EntryRow } from './CategoryRow'
import { GameInputDialog, type GameInputTabs } from './GameInput'
import { CheckButton } from './ui'

const gainId = (g: HuntGain) => `${g.metric}:${g.key}`

export function HuntLogImport({
  catalog,
  character,
  onApply,
  onClose,
  tabs,
}: {
  catalog: Catalog
  character: Character
  onApply: (next: Character, n: number) => void
  onClose: () => void
  /** The other ways in ("Input from the game"'s tabs). */
  tabs?: GameInputTabs<'scan' | 'hunt'>
}) {
  const t = useT()
  const [text, setText] = useState('')
  const parsed = useMemo(() => (text.trim() ? parseHuntLog(text) : null), [text])
  const session = parsed?.ok ? parsed.session : null
  const plan = useMemo(() => (session ? planHunt(catalog, character, session) : null), [catalog, character, session])
  const seen = session ? wasImported(character.id, session) : false
  // Everything starts picked unless this session was already imported here.
  const [unpicked, setUnpicked] = useState<Set<string>>(new Set())
  const picked = plan ? plan.gains.filter((g) => !seen === !unpicked.has(gainId(g))) : []
  const toggle = (id: string) =>
    setUnpicked((u) => {
      const next = new Set(u)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const draft = applyHunt(character, picked)
  const killed = session?.kills.reduce((n, k) => n + k.count, 0) ?? 0

  return (
    <GameInputDialog
      open
      onClose={onClose}
      tabs={tabs}
      source={`${t('metric.bestiary')} · ${t('metric.bosstiary')}`}
      how={t('hunt.how')}
      help={t('hunt.intro')}
      input={
        <>
          <textarea
            className="textarea code"
            rows={3}
            value={text}
            placeholder={t('hunt.placeholder')}
            aria-label={t('game.hunt')}
            onChange={(e) => {
              setText(e.target.value)
              setUnpicked(new Set())
            }}
          />
          {parsed && !parsed.ok && <p className="small text-danger">{parsed.error === 'noSession' ? t('hunt.noSession') : t('hunt.noKills')}</p>}
        </>
      }
      reading={
        session ? (
          <div className="small">
            <p>
              {t('hunt.session', { from: session.from, to: session.to })} · {t('hunt.killedTotal', { n: fmt(killed) })}
              {seen && <b className="text-danger"> · {t('hunt.seen')}</b>}
            </p>
            {plan && plan.unknown.length > 0 && <p className="muted">{t('hunt.unknown', { names: plan.unknown.map((u) => u.name).join(', ') })}</p>}
          </div>
        ) : null
      }
      foundCount={plan?.gains.length ? t('hunt.foundCount', { n: plan.gains.length }) : undefined}
      found={
        plan?.gains.length ? (
          <div className="list" role="list">
            {plan.gains.map((g) => {
              const id = gainId(g)
              const entry = catalog.index[g.metric].get(g.key)
              if (!entry) return null
              const on = picked.includes(g)
              const saved = entryRow(catalog, g.metric, entry, character)
              return (
                <EntryRow
                  key={id}
                  metric={g.metric}
                  row={on ? entryRow(catalog, g.metric, entry, draft) : saved}
                  before={on ? saved : undefined}
                  showOwned
                  compact
                  editable={false}
                  sex={character.sex ?? 'male'}
                  catalog={catalog}
                  lead={<CheckButton on={on} label={t('scan.pick', { name: entry.name })} title={t('scan.pickHint')} onToggle={() => toggle(id)} />}
                  note={<span>{t('hunt.killedN', { n: fmt(g.count) })}</span>}
                />
              )
            })}
          </div>
        ) : null
      }
      apply={{
        label: t('scan.apply', { n: picked.length }),
        disabled: !picked.length,
        onClick: () => {
          markImported(character.id, session!)
          onApply(draft, picked.length)
        },
      }}
    />
  )
}
