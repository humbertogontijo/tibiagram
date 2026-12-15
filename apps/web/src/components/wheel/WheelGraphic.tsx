/**
 * The wheel as the client draws it (SkillWheel.qml, SkillWheelCorner.qml), as one SVG in the
 * client's 522×522 pixels so it scales with the page: the backdrop, each slice filled from the
 * centre out in its domain's colour (added onto the backdrop), the conviction and dedication perk
 * icons, the four revelation corners with their progress, the vocation's outline on top, and the
 * selection. A click selects a slice or a corner; a right-click (or a double click) fills or
 * empties a slice, as in the game.
 */
import { useEffect, useState, type MouseEvent } from 'react'
import { DOMAIN_SLOTS, largePerk, maxPoints, mediumPerk, MASTERY_INCREASE_PERK, revelationStage, revelationThreshold, smallPerk, type Vocation, domainOfSlot } from '../../lib/wheel/model'
import { mediumPerkName, largePerkName } from '../../lib/wheel/text'
import { wheelImage } from './StripIcon'

const SIZE = 522
const C = SIZE / 2
const SLICE_WIDTH = 50
const LINE = 2
const inner = (r: number) => r * (SLICE_WIDTH + LINE) + 1
const outer = (r: number) => inner(r) + SLICE_WIDTH
const rad = (deg: number) => (deg * Math.PI) / 180

/** Per domain (top left, top right, bottom left, bottom right): each slice's ring and angles, by its index from the centre. */
const LAYOUT: [ring: number, from: number, to: number][][] = [
  [[0, 180, 270], [1, 180, 225], [2, 180, 210], [1, 225, 270], [2, 210, 240], [3, 195, 225], [2, 240, 270], [3, 225, 255], [4, 195, 255]],
  [[0, 270, 360], [1, 315, 360], [2, 330, 360], [1, 270, 315], [2, 300, 330], [3, 315, 345], [2, 270, 300], [3, 285, 315], [4, 285, 345]],
  [[0, 90, 180], [1, 135, 180], [2, 150, 180], [1, 90, 135], [2, 120, 150], [3, 135, 165], [2, 90, 120], [3, 105, 135], [4, 105, 165]],
  [[0, 0, 90], [1, 0, 45], [2, 0, 30], [1, 45, 90], [2, 30, 60], [3, 15, 45], [2, 60, 90], [3, 45, 75], [4, 15, 75]],
]

/** Each slice's ring and angles, by slot. */
const SLICES: { slot: number; domain: number; ring: number; from: number; to: number }[] = DOMAIN_SLOTS.flatMap((slots, domain) =>
  slots.map((slot, i) => {
    const [ring, from, to] = LAYOUT[domain]![i]!
    return { slot, domain, ring, from, to }
  }),
)

/** The client's domain colours: the open slice's base and the filled part (#AARRGGBB in TibiaStyle). */
const BASE = ['rgba(70,178,28,0.19)', 'rgba(174,20,52,0.19)', 'rgba(25,141,64,0.19)', 'rgba(132,29,158,0.19)']
const FILL = ['rgba(148,196,18,0.42)', 'rgba(239,26,56,0.42)', 'rgba(24,205,143,0.42)', 'rgba(230,24,218,0.42)']
const HOVER = 'rgba(128,128,128,0.4)'
const QUARTER = ['TL', 'TR', 'BL', 'BR'] as const
/** Each domain's angle in the client's corner maths (degrees, clockwise from the right). */
const CORNER_BASE = [180, 270, 90, 0]
const OUTLINE = ['knight', 'paladin', 'sorc', 'druid', 'monk']

function arcPath(r0: number, r1: number, from: number, to: number): string {
  const p = (r: number, a: number) => `${(C + r * Math.cos(rad(a))).toFixed(2)} ${(C + r * Math.sin(rad(a))).toFixed(2)}`
  const large = to - from > 180 ? 1 : 0
  const start = r0 <= 1 ? `M ${C} ${C} L ${p(r1, from)}` : `M ${p(r0, from)} L ${p(r1, from)}`
  const back = r0 <= 1 ? 'Z' : `L ${p(r0, to)} A ${r0} ${r0} 0 ${large} 0 ${p(r0, from)} Z`
  return `${start} A ${r1} ${r1} 0 ${large} 1 ${p(r1, to)} ${back}`
}

/** The part of a circle from the top, clockwise, `fill` of the way round. */
function pie(cx: number, cy: number, r: number, fill: number): string {
  if (fill >= 1) return `M ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy} Z`
  if (fill <= 0) return ''
  const a = rad(-90 + fill * 360)
  return `M ${cx} ${cy} L ${cx} ${cy - r} A ${r} ${r} 0 ${fill > 0.5 ? 1 : 0} 1 ${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)} Z`
}

/** A cell of a horizontal icon strip, drawn at (x, y). */
function StripCell({ sheet, cell, cells, index, x, y }: { sheet: string; cell: number; cells: number; index: number; x: number; y: number }) {
  return (
    <svg x={x} y={y} width={cell} height={cell} viewBox={`${index * cell} 0 ${cell} ${cell}`} className="wheel-pixel" aria-hidden>
      <image href={wheelImage(sheet)} width={cell * cells} height={cell} />
    </svg>
  )
}

export type Selection = { kind: 'slice'; slot: number } | { kind: 'corner'; domain: number } | null

export function WheelGraphic({
  vocation,
  points,
  unlocked,
  revelation,
  selected,
  onSelect,
  onToggleFill,
  onHover,
}: {
  vocation: Vocation
  points: readonly number[]
  /** Per slot: it can take points. */
  unlocked: readonly boolean[]
  /** Per domain: its revelation points. */
  revelation: readonly number[]
  selected: Selection
  onSelect: (s: Selection) => void
  /** Fill an open slice or empty a full one (right-click). */
  onToggleFill?: (slot: number) => void
  /** The slice or corner under the pointer, for the Information panel. */
  onHover?: (s: Selection) => void
}) {
  const [hover, setHover] = useState<Selection>(null)
  useEffect(() => onHover?.(hover), [hover, onHover])
  const isSel = (s: Selection, other: Selection) =>
    !!s && !!other && s.kind === other.kind && (s.kind === 'slice' ? s.slot === (other as { slot: number }).slot : s.domain === (other as { domain: number }).domain)

  const sliceAttrs = (slot: number) => ({
    onClick: () => onSelect({ kind: 'slice', slot }),
    onDoubleClick: (e: MouseEvent) => {
      e.preventDefault()
      onToggleFill?.(slot)
    },
    onContextMenu: (e: MouseEvent) => {
      e.preventDefault()
      onSelect({ kind: 'slice', slot })
      onToggleFill?.(slot)
    },
    onPointerEnter: () => setHover({ kind: 'slice', slot }),
    onPointerLeave: () => setHover(null),
  })

  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="wheel-graphic" role="img" aria-label="Wheel of Destiny">
      <image href={wheelImage('backdrop_skillwheel')} width={SIZE} height={SIZE} className="wheel-pixel" />

      {/* Slices: the open slice's base colour, then the filled part, added onto the backdrop. */}
      <g className="wheel-add">
        {SLICES.map(({ slot, domain, ring, from, to }) => {
          const fill = Math.min(1, points[slot]! / maxPoints(slot))
          const r0 = inner(ring)
          const r1 = outer(ring)
          const fr = r0 + fill * (r1 - r0)
          return (
            <g key={slot}>
              {fill > 0 && <path d={arcPath(r0, fill < 0.5 ? Math.ceil(fr) : Math.floor(fr), from, to)} fill={FILL[domain]} />}
              {unlocked[slot] && <path d={arcPath(r0, r1, from, to)} fill={BASE[domain]} />}
            </g>
          )
        })}
        {hover?.kind === 'slice' && (() => {
          const s = SLICES.find((x) => x.slot === hover.slot)!
          return <path d={arcPath(inner(s.ring), outer(s.ring), s.from, s.to)} fill={HOVER} />
        })()}
      </g>

      {/* Perk icons at each slice's middle, the dedication perk at the icon's lower left. */}
      {SLICES.map(({ slot, domain, ring, from, to }) => {
        const mid = rad((from + to) / 2)
        let r = (inner(ring) + outer(ring)) / 2
        if (r < outer(0)) r += 2
        const x = Math.round(Math.cos(mid) * r + C - 15)
        const y = Math.round(Math.sin(mid) * r + C - 15)
        const perk = mediumPerk(slot, vocation)
        const index = perk === MASTERY_INCREASE_PERK ? perk + largePerk(domain, vocation) : perk
        return (
          <g key={slot} className="wheel-noevents">
            <StripCell sheet="icons-skillwheel-mediumperks" cell={30} cells={62} index={index} x={x} y={y} />
            <StripCell sheet="icons-skillwheel-smallperks" cell={16} cells={13} index={smallPerk(slot, vocation)} x={x - 3} y={y + 30 - 16 + 3} />
          </g>
        )
      })}

      {/* The four revelation corners. */}
      {QUARTER.map((q, domain) => {
        const right = domain === 1 || domain === 3
        const bottom = domain >= 2
        const x0 = right ? SIZE - 178 : 0
        const y0 = bottom ? SIZE - 178 : 0
        const bx = right ? SIZE - 85 : 0
        const by = bottom ? SIZE - 85 : 0
        const a = rad(CORNER_BASE[domain]! + 45)
        const cx = Math.round(Math.cos(a) * 311) + C
        const cy = Math.round(Math.sin(a) * 311) + C
        const pts = revelation[domain]!
        const stage = revelationStage(pts)
        const next = Math.min(stage + 1, 3)
        const fill = stage < next ? Math.max(0, Math.min(1, (pts - (stage >= 1 ? revelationThreshold(stage) : 0)) / (revelationThreshold(next) - (stage >= 1 ? revelationThreshold(stage) : 0)))) : 1
        const b0 = rad(CORNER_BASE[domain]! + 40)
        const b1 = rad(CORNER_BASE[domain]! + 50)
        const blob = `M ${C + 270 * Math.cos(b0)} ${C + 270 * Math.sin(b0)} A 270 270 0 0 1 ${C + 270 * Math.cos(b1)} ${C + 270 * Math.sin(b1)} L ${C + 285 * Math.cos(b1)} ${C + 285 * Math.sin(b1)} A 285 285 0 0 0 ${C + 285 * Math.cos(b0)} ${C + 285 * Math.sin(b0)} Z`
        const corner = { kind: 'corner', domain } as const
        const hovered = isSel(hover, corner)
        const lx = right ? SIZE - 118 : 0
        const ly = bottom ? SIZE - 85 : 0
        return (
          <g key={q}>
            <image href={wheelImage(`backdrop_skillwheel_largebonus_${q}`)} x={bx} y={by} width={85} height={85} className="wheel-pixel" />
            <g className="wheel-add">
              {fill > 0 && <path d={pie(cx, cy, 25, fill)} fill={FILL[domain]} />}
              <path d={pie(cx, cy, 25, 1)} fill={FILL[domain]} opacity={0.45} />
              <path d={blob} fill={FILL[domain]} />
              {hovered && <path d={pie(cx, cy, 25, 1)} fill={HOVER} />}
            </g>
            <image href={wheelImage(`backdrop_skillwheel_largebonus_light_${q}`)} x={lx} y={ly} width={118} height={85} opacity={0.4} className="wheel-pixel wheel-noevents" />
            <image href={wheelImage(`backdrop_skillwheel_largebonus_front${stage}_${q}`)} x={x0} y={y0} width={178} height={178} className="wheel-pixel wheel-noevents" />
            <StripCell sheet="icons-skillwheel-largeperks" cell={34} cells={16} index={largePerk(domain, vocation)} x={cx - 17} y={cy - 17} />
            {isSel(selected, corner) && <image href={wheelImage('marker_largeperk')} x={cx - 24} y={cy - 24} width={48} height={48} className="wheel-pixel wheel-noevents" />}
            <circle
              cx={cx}
              cy={cy}
              r={25}
              className="wheel-hit"
              onClick={() => onSelect(corner)}
              onPointerEnter={() => setHover(corner)}
              onPointerLeave={() => setHover(null)}
            >
              <title>{largePerkName(largePerk(domain, vocation))}</title>
            </circle>
          </g>
        )
      })}

      <image href={wheelImage(`backdrop_skillwheel_front_${OUTLINE[vocation]}`)} width={SIZE} height={SIZE} className="wheel-pixel wheel-noevents" />

      {/* The slices' hit areas, on top of everything. */}
      {SLICES.map(({ slot, ring, from, to }) => (
        <path key={slot} d={arcPath(inner(ring) - LINE / 2, outer(ring) + LINE / 2, from, to)} className="wheel-hit" {...sliceAttrs(slot)}>
          <title>{`${mediumPerkName(mediumPerk(slot, vocation), largePerk(domainOfSlot(slot), vocation))[0]} · ${points[slot]} / ${maxPoints(slot)}`}</title>
        </path>
      ))}

      {selected?.kind === 'slice' && (() => {
        const s = SLICES.find((x) => x.slot === selected.slot)!
        return <path d={arcPath(inner(s.ring) - LINE / 2, outer(s.ring) + LINE / 2, s.from, s.to)} className="wheel-selection" />
      })()}
    </svg>
  )
}
