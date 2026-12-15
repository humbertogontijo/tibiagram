/**
 * A frame from the game client's windows: a caption bar (with optional actions on the right) over
 * its content. The tools that follow a client window (Wheel of Destiny, imbuing) are built of them.
 */
import type { ReactNode } from 'react'
import './clientPanel.css'

export function ClientPanel({ title, actions, className, children }: { title: ReactNode; actions?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`client-panel${className ? ` ${className}` : ''}`}>
      <header className="client-panel-head">
        <h3>{title}</h3>
        {actions}
      </header>
      <div className="client-panel-body">{children}</div>
    </section>
  )
}

/** The caption's "?": the text shows on hover. */
export function ClientHelp({ text }: { text: string }) {
  return (
    <span className="client-help" title={text} aria-label={text} role="img">
      ?
    </span>
  )
}
