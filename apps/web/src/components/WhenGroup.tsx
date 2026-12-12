/**
 * A group of things by when they happen: coming up, on now, or earlier today. Raids and events on
 * Today both group this way; each passes its own rows. Renders nothing when it has none.
 */
import { Group } from './ds'
import type { ReactNode } from 'react'
import { useT, type MessageKey } from '../i18n'

export type When = 'next' | 'now' | 'earlier'

const LABEL: Record<When, MessageKey> = {
  next: 'when.next',
  now: 'when.now',
  earlier: 'when.earlier',
}

export function WhenGroup({
  when,
  label,
  prefix,
  count,
  className,
  children,
}: {
  /** Sets the label (unless `label` is given) and quiets what's earlier. */
  when?: When
  /** Instead of `when`'s own label. */
  label?: ReactNode
  /** Before the label, with a dot: "Raids · Coming up". */
  prefix?: string
  /** How many it holds: none, and it renders nothing. */
  count?: number
  className?: string
  children: ReactNode
}) {
  const t = useT()
  if (count === 0) return null
  const own = label ?? (when ? t(LABEL[when]) : null)
  const head = prefix && own ? <>{prefix} · {own}</> : (own ?? prefix)
  return (
    <Group label={head} faded={when === 'earlier'} className={className}>
      {children}
    </Group>
  )
}
