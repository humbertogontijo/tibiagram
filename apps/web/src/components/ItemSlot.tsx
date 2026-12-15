/**
 * An item in a slot, as the game's containers draw it: its picture (`ItemSprite`), an optional stack
 * count in the corner and an optional rarity frame (`Slot`). Clicking it opens the item's details
 * (`useOpenItem`). Outside an `ItemDetailsProvider` it is just the picture.
 */
import type { CSSProperties } from 'react'
import { useT } from '../i18n'
import type { Tier } from '../lib/rarity'
import { useOpenItem } from './ItemDetails'
import { ItemSprite } from './ItemSprite'
import { Slot } from './Slot'
import './itemSlot.css'

export function ItemSlot({
  name,
  id,
  count,
  size = 36,
  tier,
  frame = 'slot',
  className,
  spriteClassName,
}: {
  /** TibiaWiki's or the client's name: picks the picture, and the item when there is no id. */
  name: string
  /** The client's item id, when known: finds the item exactly. */
  id?: number
  /** A stack count shown in the corner (nothing for 0 or 1). */
  count?: number
  /** The slot's side in px (the site's own frame only). */
  size?: number
  /** A rarity frame; none by default. */
  tier?: Tier
  /** `slot`: the site's slot frame. `none`: no frame of its own, `className` draws one (a tool that
   * follows a client window has its own). */
  frame?: 'slot' | 'none'
  className?: string
  spriteClassName?: string
}) {
  const t = useT()
  const open = useOpenItem()
  const inner = (
    <>
      <ItemSprite name={name} className={spriteClassName} />
      {count != null && count > 1 && <span className="item-slot-count">{count}</span>}
    </>
  )
  const body =
    frame === 'slot' ? (
      <Slot rated={tier != null} tier={tier} size={size}>
        {inner}
      </Slot>
    ) : (
      inner
    )
  const cls = `item-slot${className ? ` ${className}` : ''}`
  if (!open)
    return (
      <span className={cls} title={name}>
        {body}
      </span>
    )
  return (
    <button
      type="button"
      className={cls}
      title={name}
      aria-label={t('item.open', { name })}
      style={frame === 'slot' ? ({ '--slot': `${size}px` } as CSSProperties) : undefined}
      onClick={(e) => {
        // A slot inside a clickable row shows the item, not the row.
        e.stopPropagation()
        open({ name, id })
      }}
    >
      {body}
    </button>
  )
}
