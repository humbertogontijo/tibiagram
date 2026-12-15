/**
 * "Input from the game": the one way in for anything read off the game client, the same button and
 * the same dialog wherever the site takes it. Where there's more than one way to bring it in (a
 * character's bestiary: Cyclopedia pages or a hunting session; Today's world changes: a Guide NPC's
 * chat or picking them by hand), the dialog has a tab for each (`GameInputTabs`).
 *
 * Every input's dialog (`GameInputDialog`) is laid out the same, in three parts: what starts it (a
 * button, a paste box), what it's reading (pages, a session, chat lines) and what it found (to
 * review), with one height whatever was read, and Cancel / Apply at the foot. A tab that takes no
 * reading (picking by hand) puts its own `body` in their place.
 */
import type { ReactNode } from 'react'
import { useT } from '../i18n'
import { IconPaste } from './icons'
import { InfoTip } from './InfoTip'
import { Dialog } from './ui'

export type GameInputTab<K extends string = string> = { key: K; icon: ReactNode; label: string; title?: string }
export type GameInputTabs<K extends string = string> = { items: GameInputTab<K>[]; active: K; onPick: (key: K) => void }

/** The button: always this label and icon. */
export function GameInputButton({ onClick, className = 'btn' }: { onClick: () => void; className?: string }) {
  const t = useT()
  return (
    <button type="button" className={className} onClick={onClick}>
      <IconPaste /> <span>{t('game.input')}</span>
    </button>
  )
}

function Tabs<K extends string>({ items, active, onPick }: GameInputTabs<K>) {
  return (
    <div className="tabs game-input-tabs" role="tablist">
      {items.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={tab.key === active}
          title={tab.title}
          onClick={() => tab.key !== active && onPick(tab.key)}
        >
          {tab.icon} {tab.label}
        </button>
      ))}
    </div>
  )
}

export function GameInputDialog<K extends string = string>({
  open,
  onClose,
  tabs,
  source,
  how,
  help,
  input,
  reading,
  found,
  foundCount,
  body,
  apply,
  actions,
}: {
  open: boolean
  onClose: () => void
  /** The other ways to bring the same thing in, when there are. */
  tabs?: GameInputTabs<K>
  /** What's brought in ("Bestiary"): the title's second half. */
  source: string
  /** One line: what to do in the game. */
  how: string
  /** The longer how-to, one click away. */
  help?: ReactNode
  /** What starts it: buttons, a paste box. */
  input?: ReactNode
  /** What it's reading; nothing yet: null. */
  reading?: ReactNode | null
  /** What it found, to review; nothing yet: null. */
  found?: ReactNode | null
  /** In place of the three parts, under `how` (a tab that reads nothing: picking by hand). */
  body?: ReactNode
  /** Shown beside "Found". */
  foundCount?: string
  apply: { label: string; disabled: boolean; onClick: () => void }
  /** Before Apply in the foot (Clear, a note). */
  actions?: ReactNode
}) {
  const t = useT()
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`${t('game.input')} · ${source}`}
      wide
      footer={
        <>
          <span className="grow game-input-actions">{actions}</span>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="btn btn-primary" disabled={apply.disabled} onClick={apply.onClick}>
            {apply.label}
          </button>
        </>
      }
    >
      {tabs && <Tabs {...tabs} />}
      <div className="game-input">
        {body != null ? (
          <section className="game-input-part game-input-found">
            <h3 className="game-input-head">
              <span className="muted game-input-how">{how}</span>
              {help && <InfoTip>{help}</InfoTip>}
            </h3>
            <div className="game-input-scroll">{body}</div>
          </section>
        ) : (
          <>
            <section className="game-input-part">
              <h3 className="game-input-head">
                <span className="game-input-n">1</span> {t('game.from')}
                <span className="muted game-input-how">{how}</span>
                {help && <InfoTip>{help}</InfoTip>}
              </h3>
              {input}
            </section>
            <section className="game-input-part">
              <h3 className="game-input-head">
                <span className="game-input-n">2</span> {t('game.reading')}
              </h3>
              {reading ?? <p className="muted small">{t('game.readingNone')}</p>}
            </section>
            <section className="game-input-part game-input-found">
              <h3 className="game-input-head">
                <span className="game-input-n">3</span> {t('game.found')}
                {foundCount && <span className="muted game-input-how">{foundCount}</span>}
              </h3>
              <div className="game-input-scroll">{found ?? <p className="muted small">{t('game.foundNone')}</p>}</div>
            </section>
          </>
        )}
      </div>
    </Dialog>
  )
}
