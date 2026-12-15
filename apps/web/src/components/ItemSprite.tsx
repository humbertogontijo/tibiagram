/**
 * An item's picture from the site's item atlas (`data/items.ts`), by its TibiaWiki name; a "?"
 * while the atlas loads or when it has no sprite for the name.
 */
import type { CSSProperties } from 'react'
import { ITEM_ATLAS_URL, itemCell, useItemAtlas } from '../data/items'

export function ItemSprite({ name, className }: { name: string; className?: string }) {
  const atlas = useItemAtlas()
  const cell = atlas ? itemCell(atlas, name) : undefined
  if (!atlas || cell == null)
    return (
      <span className="item-unknown" aria-label={name}>
        ?
      </span>
    )
  return (
    <span
      className={`item-sprite${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={name}
      style={
        {
          '--atlas': `url(${ITEM_ATLAS_URL})`,
          '--ix': `${-(cell % atlas.cols) * atlas.size}px`,
          '--iy': `${-Math.floor(cell / atlas.cols) * atlas.size}px`,
        } as CSSProperties
      }
    />
  )
}
