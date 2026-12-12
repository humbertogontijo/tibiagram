/**
 * The page primitives: the closed set a page is laid out with (see docs/design-system.md). A page is
 * a `Page` of a `PageHeader` and `Section`s; things side by side sit in a `Grid` of 2, 3 or 4 equal
 * columns; an item in a grid is a `Tile` (art, eyebrow, title, a line under it) or a `Stat` (a
 * label and its value); settings are a `SettingsList`; nothing-here is an `EmptyState`. Their rules
 * are in `ds.css`. A page that needs a new box, heading or grid uses these instead of a new class
 * (`styles.test.ts` keeps the count of classes from growing).
 */
import { IconChevronDown } from './icons'
import { useId, type ComponentPropsWithoutRef, type CSSProperties, type ElementType, type ReactNode } from 'react'

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

// ---- page --------------------------------------------------------------------------------

/** A page's column: its header and sections, one rhythm apart. `narrow` for a single form. */
export function Page({ narrow, className, children }: { narrow?: boolean; className?: string; children: ReactNode }) {
  return <div className={cx('page', narrow && 'page-narrow', className)}>{children}</div>
}

/** A page's title, the line under it and its actions. One per page. */
export function PageHeader({ title, sub, meta, actions }: { title: ReactNode; sub?: ReactNode; /** Facts under the line ("113,192 characters sold"). */ meta?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="page-head">
      <div className="page-head-text">
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
        {meta && <div className="page-meta">{meta}</div>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  )
}

/**
 * A titled part of a page. `actions` sit at the title's right: small ghost buttons or links
 * (`SectionLink`). `card` puts the body on a padded card.
 */
export function Section({
  id,
  title,
  icon,
  count,
  sub,
  actions,
  level = 2,
  card,
  className,
  children,
  ...rest
}: {
  id?: string
  title: ReactNode
  icon?: ReactNode
  /** A count beside the title. */
  count?: ReactNode
  sub?: ReactNode
  actions?: ReactNode
  /** 2: a page's section; 3: a part of one (smaller title). */
  level?: 2 | 3
  card?: boolean
  className?: string
  children?: ReactNode
} & Omit<ComponentPropsWithoutRef<'section'>, 'title'>) {
  const auto = useId()
  const titleId = `${id ?? auto}-title`
  const H = `h${level}` as 'h2' | 'h3'
  return (
    <section id={id} className={cx('section', card && 'card card-pad', className)} aria-labelledby={titleId} {...rest}>
      <div className="section-head">
        <div className="section-head-text">
          <H id={titleId} className={level === 2 ? 'section-title' : 'section-title section-title-sm'}>
            {icon}
            {title}
            {count != null && <span className="section-count">{count}</span>}
          </H>
          {sub && <p className="section-sub">{sub}</p>}
        </div>
        {actions && <div className="section-actions">{actions}</div>}
      </div>
      {children}
    </section>
  )
}

// ---- grid --------------------------------------------------------------------------------

/**
 * Equal columns on the page's one grid: 4 for tiles and stats, 3 for cards, 2 for pairs. They fold
 * to 2 and then 1 as the page narrows (`min={2}` keeps two on a phone, for small stats).
 */
export function Grid<T extends ElementType = 'div'>({
  cols,
  min = 1,
  as,
  className,
  children,
  ...rest
}: {
  cols: 2 | 3 | 4
  min?: 1 | 2
  as?: T
  className?: string
  children: ReactNode
} & Omit<ComponentPropsWithoutRef<T>, 'className' | 'children'>) {
  const Tag: ElementType = as ?? 'div'
  return (
    <Tag className={cx('grid', `cols-${cols}`, min === 2 && 'grid-min-2', className)} {...rest}>
      {children}
    </Tag>
  )
}

// ---- tile --------------------------------------------------------------------------------

/**
 * An item in a grid: art at the left, then an eyebrow, a title and what there is to say under it;
 * `aside` at the right. Spread `openRowProps(...)` on it to make the whole tile open something;
 * `selected` marks the one whose panel is open.
 */
export function Tile<T extends ElementType = 'div'>({
  as,
  art,
  eyebrow,
  title,
  sub,
  aside,
  selected,
  expanded,
  tone,
  muted,
  dashed,
  className,
  children,
  ...rest
}: {
  as?: T
  art?: ReactNode
  eyebrow?: ReactNode
  title?: ReactNode
  sub?: ReactNode
  aside?: ReactNode
  selected?: boolean
  /** The tile opens a panel (under its `Tiles`): draws the chevron, and marks it while open. */
  expanded?: boolean
  /** `accent`: wants attention; `ok`: done. */
  tone?: 'accent' | 'ok'
  /** Nothing in it for you: its text steps back. */
  muted?: boolean
  /** A guess, not a fact. */
  dashed?: boolean
  className?: string
  children?: ReactNode
} & Omit<ComponentPropsWithoutRef<T>, 'className' | 'children' | 'title'>) {
  const Tag: ElementType = as ?? 'div'
  const opens = expanded != null
  return (
    <Tag
      className={cx('tile', (selected || expanded) && 'selected', tone && `tile-${tone}`, muted && 'tile-muted', dashed && 'tile-dashed', className)}
      aria-expanded={opens ? expanded : undefined}
      {...rest}
    >
      {art != null && <span className="tile-art">{art}</span>}
      <span className="tile-body">
        {eyebrow && <span className="tile-eyebrow">{eyebrow}</span>}
        {title && (
          <span className="tile-title" title={typeof title === 'string' ? title : undefined}>
            {title}
          </span>
        )}
        {sub && <span className="tile-sub">{sub}</span>}
        {children}
      </span>
      {(aside || opens) && (
        <span className="tile-aside">
          {aside}
          {opens && (
            <span className="tile-chev" aria-hidden>
              <IconChevronDown />
            </span>
          )}
        </span>
      )}
    </Tag>
  )
}

/**
 * Tiles side by side: three to a row, always (two for `feature` tiles: art, an eyebrow and several
 * lines). No section picks its own count. What the opened tile shows goes in `panel`, under them.
 */
export function Tiles<T extends ElementType = 'div'>({
  feature,
  panel,
  as,
  children,
  ...rest
}: { feature?: boolean; panel?: ReactNode; as?: T; children: ReactNode } & Omit<ComponentPropsWithoutRef<T>, 'className' | 'children'>) {
  const grid = (
    <Grid cols={feature ? 2 : 3} as={as as ElementType} {...rest}>
      {children}
    </Grid>
  )
  if (!panel) return grid
  return (
    <div className="tiles">
      {grid}
      <Panel>{panel}</Panel>
    </div>
  )
}

/**
 * A small line in a tile, under its title: something leading (an icon, steps), the text (cut when
 * it doesn't fit), and what ends the line at the right.
 */
export function TileLine({ lead, main, end, endTitle }: { lead?: ReactNode; main?: ReactNode; end?: ReactNode; endTitle?: string }) {
  if (!lead && !main && !end) return null
  return (
    <span className="tile-line">
      {lead}
      {main && (
        <span className="tile-line-main" title={typeof main === 'string' ? main : undefined}>
          {main}
        </span>
      )}
      {end && (
        <span className="tile-line-end" title={endTitle}>
          {end}
        </span>
      )}
    </span>
  )
}

/** Tiles under a small label ("Now", "Next"), within a section. `faded`: what's over. */
export function Group({ label, faded, className, children }: { label?: ReactNode; faded?: boolean; className?: string; children: ReactNode }) {
  return (
    <div className={cx('group', faded && 'group-faded', className)}>
      {label && <div className="group-label">{label}</div>}
      {children}
    </div>
  )
}

/** What an opened tile shows, under its grid. */
export function Panel({ children }: { children: ReactNode }) {
  return <div className="panel">{children}</div>
}

// ---- stat --------------------------------------------------------------------------------

/**
 * A label and its value. With `meter` (0..1) the value sits at the label's right over a bar, as the
 * score's categories; without, under it. `note` is the small print.
 */
export function Stat({
  label,
  value,
  note,
  meter,
  tone,
  icon,
  className,
  title,
}: {
  label: ReactNode
  value: ReactNode
  note?: ReactNode
  meter?: number
  /** `ok`: good news; `accent`: wants attention. */
  tone?: 'ok' | 'accent'
  icon?: ReactNode
  className?: string
  title?: string
}) {
  const bar = meter == null ? null : ({ '--meter': `${Math.max(0, Math.min(1, meter)) * 100}%` } as CSSProperties)
  return (
    <div className={cx('stat', bar && 'stat-meter', tone && `stat-${tone}`, className)} title={title}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">
        {icon}
        {value}
      </span>
      {bar && <span className="stat-bar" style={bar} aria-hidden />}
      {note && <span className="stat-note">{note}</span>}
    </div>
  )
}

// ---- empty state -------------------------------------------------------------------------

/** Nothing here yet: what would be, and the way to get it. `plain` inside a card or a list. */
export function EmptyState({ icon, title, actions, plain, children }: { icon?: ReactNode; title?: ReactNode; actions?: ReactNode; plain?: boolean; children?: ReactNode }) {
  return (
    <div className={cx('empty-state', !plain && 'card')}>
      {icon && <span className="empty-state-icon">{icon}</span>}
      {title && <h3>{title}</h3>}
      {children && <p>{children}</p>}
      {actions && <div className="empty-state-actions">{actions}</div>}
    </div>
  )
}

// ---- settings ----------------------------------------------------------------------------

/** A card of settings, one `Setting` per row. */
export function SettingsList({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx('card settings', className)}>{children}</div>
}

/** One setting: its name (and a hint under it) at the left, its control at the right. */
export function Setting({ id, label, hint, children }: { id?: string; label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div id={id} className="setting">
      <span className="setting-label">
        {label}
        {hint && <span className="setting-hint">{hint}</span>}
      </span>
      <div className="setting-control">{children}</div>
    </div>
  )
}
