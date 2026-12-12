/**
 * "Input from the game": the one way in for anything read off the game client, the same button and
 * the same dialog wherever the site takes it. Where it takes one thing (Today: world changes) the
 * button opens that directly; where it takes several (a character's bestiary and bosstiary), it opens
 * a chooser (`GameInputChooser`) first.
 *
 * Every input's dialog (`GameInputDialog`) is laid out the same, in three parts: what starts it (a
 * button, a paste box), what it's reading (pages, a session, chat lines) and what it found (to
 * review), with one height whatever was read, and Back / Cancel / Apply at the foot.
 */
import type { ReactNode } from 'react'
import { useT } from '../i18n'
import { IconChevronLeft, IconPaste } from './icons'
import { InfoTip } from './InfoTip'
import { Dialog } from './ui'

export type GameInputOption = {
  key: string
  icon: ReactNode
  title: string
  text: string
  onPick: () => void
}

/** The button: always this label and icon. */
export function GameInputButton({ onClick, className = 'btn' }: { onClick: () => void; className?: string }) {
  const t = useT()
  return (
    <button type="button" className={className} onClick={onClick}>
      <IconPaste /> <span>{t('game.input')}</span>
    </button>
  )
}

/** What can be brought in from here: picking one closes this and opens it. */
export function GameInputChooser({ open, onClose, options }: { open: boolean; onClose: () => void; options: GameInputOption[] }) {
  const t = useT()
  return (
    <Dialog open={open} onClose={onClose} title={t('game.input')}>
      <div className="game-input-options">
        {options.map((o) => (
          <button key={o.key} type="button" className="game-input-option" onClick={o.onPick}>
            <span className="game-input-icon" aria-hidden>
              {o.icon}
            </span>
            <span className="grow">
              <b>{o.title}</b>
              <span className="muted small">{o.text}</span>
            </span>
          </button>
        ))}
      </div>
    </Dialog>
  )
}

export function GameInputDialog({
  open,
  onClose,
  onBack,
  source,
  how,
  help,
  input,
  reading,
  found,
  foundCount,
  apply,
  actions,
}: {
  open: boolean
  onClose: () => void
  /** Back to the chooser it was opened from. */
  onBack?: () => void
  /** What's brought in ("Cyclopedia"): the title's second half. */
  source: string
  /** One line: what to do in the game. */
  how: string
  /** The longer how-to, one click away. */
  help?: ReactNode
  /** What starts it: buttons, a paste box. */
  input: ReactNode
  /** What it's reading; nothing yet: null. */
  reading: ReactNode | null
  /** What it found, to review; nothing yet: null. */
  found: ReactNode | null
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
          {onBack && (
            <button type="button" className="btn btn-ghost game-input-back" onClick={onBack}>
              <IconChevronLeft /> {t('game.back')}
            </button>
          )}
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
      <div className="game-input">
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
      </div>
    </Dialog>
  )
}
