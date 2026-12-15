/**
 * A house on the map, as the client's houses window shows it: the floor around it (the client's
 * satellite view on the surface, else the minimap), the house's fields filled in, its floors to step
 * through and two zoom buttons. It doesn't pan: "Show on map" opens the full map there.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { floorImageUrl, MAP_BOUNDS } from '@tibiagram/tibiamaps'
import type { HouseFloor } from '../../data/houses'
import { useT } from '../../i18n'
import { SatelliteLayer, useMapLook } from '../map/Satellite'
import { floorLabel } from '../map/floors'

const ZOOMS = [2, 3, 4, 6, 8]

/** The box a floor's runs cover: `[x0, y0, x1, y1]` in fields. */
function extent(floor: HouseFloor): [number, number, number, number] {
  const [, ox, oy] = floor
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (let i = 3; i + 2 < floor.length; i += 3) {
    const row = floor[i]!
    const col = floor[i + 1]!
    const len = floor[i + 2]!
    x0 = Math.min(x0, ox! + col)
    x1 = Math.max(x1, ox! + col + len)
    y0 = Math.min(y0, oy! + row)
    y1 = Math.max(y1, oy! + row + 1)
  }
  return [x0, y0, x1, y1]
}

export function HouseMap({ floors, entrance }: { floors: HouseFloor[]; entrance: [number, number, number] }) {
  const t = useT()
  const [look] = useMapLook()
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [width, setWidth] = useState(0)
  const levels = useMemo(() => [...new Set(floors.map((f) => f[0]!))].sort((a, b) => a - b), [floors])
  const [z, setZ] = useState(entrance[2])
  const floor = floors.find((f) => f[0] === z) ?? null
  const [x0, y0, x1, y1] = floor ? extent(floor) : [entrance[0], entrance[1], entrance[0] + 1, entrance[1] + 1]
  // The closest zoom the whole house fits at.
  const HEIGHT = 240
  const fit = ZOOMS.filter((s) => (x1 - x0 + 6) * s <= (width || 300) && (y1 - y0 + 6) * s <= HEIGHT).pop() ?? ZOOMS[0]!
  const [zoom, setZoom] = useState<number | null>(null)
  const s = zoom ?? fit

  useEffect(() => {
    setZ(entrance[2])
    setZoom(null)
  }, [entrance])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // The house's fields, one canvas pixel each.
  useEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx || !floor) return
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.fillStyle = getComputedStyle(c).getPropertyValue('--accent').trim() || 'orange'
    const [, ox, oy] = floor
    for (let i = 3; i + 2 < floor.length; i += 3) ctx.fillRect(ox! + floor[i + 1]! - x0, oy! + floor[i]! - y0, floor[i + 2]!, 1)
  }, [floor, x0, y0])

  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const tx = (width || 300) / 2 - (cx - MAP_BOUNDS.xMin) * s
  const ty = HEIGHT / 2 - (cy - MAP_BOUNDS.yMin) * s
  const half = Math.ceil(Math.max(width || 300, HEIGHT) / s / 2) + 8
  const zi = ZOOMS.indexOf(s)

  return (
    <div ref={box} className="house-map" style={{ height: HEIGHT }}>
      <div className="house-map-layer" style={{ transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>
        <img src={floorImageUrl(z, 'map')} width={MAP_BOUNDS.width} height={MAP_BOUNDS.height} alt="" draggable={false} />
        {look === 'satellite' && <SatelliteLayer z={z} s={s} origin={{ x: MAP_BOUNDS.xMin, y: MAP_BOUNDS.yMin }} box={[cx - half, cy - half, cx + half, cy + half]} />}
        {floor && (
          <canvas
            ref={canvas}
            className="house-map-fields"
            width={x1 - x0}
            height={y1 - y0}
            style={{ left: x0 - MAP_BOUNDS.xMin, top: y0 - MAP_BOUNDS.yMin, width: x1 - x0, height: y1 - y0 }}
          />
        )}
      </div>
      <div className="house-map-buttons">
        <button type="button" className="btn btn-sm" onClick={() => setZoom(ZOOMS[Math.min(ZOOMS.length - 1, zi + 1)]!)} disabled={zi >= ZOOMS.length - 1} aria-label={t('map.zoomIn')}>
          +
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setZoom(ZOOMS[Math.max(0, zi - 1)]!)} disabled={zi <= 0} aria-label={t('map.zoomOut')}>
          −
        </button>
      </div>
      {levels.length > 1 && (
        <div className="house-map-buttons house-map-floors">
          <button type="button" className="btn btn-sm" onClick={() => setZ(levels[levels.indexOf(z) - 1]!)} disabled={levels.indexOf(z) <= 0} aria-label={t('map.floorUp')} title={t('map.floorUp')}>
            ▲
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setZ(levels[levels.indexOf(z) + 1]!)}
            disabled={levels.indexOf(z) >= levels.length - 1}
            aria-label={t('map.floorDown')}
            title={t('map.floorDown')}
          >
            ▼
          </button>
        </div>
      )}
      <span className="house-map-floor">{floorLabel(t, z)}</span>
    </div>
  )
}
