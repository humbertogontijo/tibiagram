/**
 * The wheel's images (`public/wheel/`, from the client: `scrapers/tibia-client/scripts/wheel.ts`)
 * and its icon strips: one row of square cells, the client's `image://<strip>/<index>`.
 */
import type { CSSProperties } from 'react'

export const wheelImage = (name: string) => `${import.meta.env.BASE_URL}wheel/${name}.png`

/** The strips: cell width, cell count and (when the cells aren't square) cell height. */
const STRIPS: Record<string, readonly [string, number, number, number?]> = {
  mediumperks: ['icons-skillwheel-mediumperks', 30, 62],
  smallperks: ['icons-skillwheel-smallperks', 16, 13],
  largeperks: ['icons-skillwheel-largeperks', 34, 16],
  basicmods: ['icons-skillwheel-basicmods', 30, 49],
  suprememods: ['icons-skillwheel-suprememods', 35, 114],
  gems: ['icons-gematelier-gemvariants', 32, 60],
  domains: ['icons-gematelier-domainaffinity', 26, 4],
  /** Vessel bezels: vocation × 3 + mod slots − 1 with a gem, 15 + mod slots − 1 without. */
  sockets: ['icons-skillwheel-sockets', 34, 18, 39],
  /** A mod's grade frame: grades I..IV, their highlights, then the empty slot (8). */
  modgrades: ['backdrop_modgrades', 50, 9],
} satisfies Record<string, readonly [string, number, number, number?]>

export type Strip = 'mediumperks' | 'smallperks' | 'largeperks' | 'basicmods' | 'suprememods' | 'gems' | 'domains' | 'sockets' | 'modgrades'

export function StripIcon({ strip, index, title, className }: { strip: Strip; index: number; title?: string; className?: string }) {
  const [file, cell, cells, height = cell] = STRIPS[strip]!
  const style = {
    '--cell': `${cell}px`,
    ...(height !== cell && { '--cell-h': `${height}px` }),
    backgroundImage: `url(${wheelImage(file)})`,
    backgroundSize: `${cell * cells}px ${height}px`,
    backgroundPosition: `-${index * cell}px 0`,
  } as CSSProperties
  return <span className={`wheel-strip${className ? ` ${className}` : ''}`} style={style} title={title} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true} />
}

/** A gem's picture: its quality, the vocation's gem family and its domain. */
export const gemIndex = (quality: number, vocation: number, domain: number) => quality + vocation * 12 + domain * 3
