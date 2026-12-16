/**
 * A floor's picture on a canvas the size of the view, in device pixels: the minimap image, and the
 * client's satellite tiles over it (floors 0-7, look 'satellite'). Drawn here rather than as images
 * in a CSS-scaled layer because browsers smooth scaled layers whatever `image-rendering` says (a
 * promoted layer, a high-DPI screen, WebKit): here enlarged pixels are always hard squares and
 * only shrunk ones are smoothed.
 *
 * The view is the map's: `x`, `y` in CSS pixels where field (`origin.x`, `origin.y`) lands, `s`
 * CSS pixels per field.
 */
import { useEffect, useRef } from 'react'
import { assetUrl } from '../../lib/paths'
import { floorImageUrl, MAP_BOUNDS } from './floors'
import { hasSatellite, satelliteScale, useSatelliteIndex, type MapLook } from './Satellite'

/** Images by URL, loading or loaded; `ready` callbacks run when one finishes. */
const images = new Map<string, HTMLImageElement>()
const failed = new Set<string>()
const ready = new Set<() => void>()

function image(url: string): HTMLImageElement | null {
  let img = images.get(url)
  if (!img) {
    img = new Image()
    img.decoding = 'async'
    img.onload = () => ready.forEach((f) => f())
    img.onerror = () => {
      failed.add(url)
      ready.forEach((f) => f())
    }
    img.src = url
    images.set(url, img)
  }
  return img.complete && img.naturalWidth ? img : null
}

export type CanvasView = { x: number; y: number; s: number }

export function FloorCanvas({
  z,
  look,
  view,
  width,
  height,
  onError,
}: {
  z: number
  look: MapLook
  view: CanvasView
  /** CSS pixels. */
  width: number
  height: number
  /** The floor's minimap image didn't load. */
  onError?: () => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const index = useSatelliteIndex()
  const frame = useRef(0)
  const latest = useRef({ z, look, view, width, height, index, onError })
  latest.current = { z, look, view, width, height, index, onError }

  useEffect(() => {
    const draw = () => {
      frame.current = 0
      const c = ref.current
      const ctx = c?.getContext('2d')
      const { z, look, view, width, height, index, onError } = latest.current
      if (!c || !ctx || !width || !height) return
      const dpr = window.devicePixelRatio || 1
      const W = Math.round(width * dpr)
      const H = Math.round(height * dpr)
      if (c.width !== W || c.height !== H) {
        c.width = W
        c.height = H
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, W, H)
      // Device pixels per field, and the fields in view (relative to the image's corner).
      const k = view.s * dpr
      const fx0 = Math.max(0, Math.floor(-view.x / view.s))
      const fy0 = Math.max(0, Math.floor(-view.y / view.s))
      const fx1 = Math.min(MAP_BOUNDS.width, Math.ceil((width - view.x) / view.s))
      const fy1 = Math.min(MAP_BOUNDS.height, Math.ceil((height - view.y) / view.s))
      if (fx1 <= fx0 || fy1 <= fy0) return
      ctx.setTransform(k, 0, 0, k, view.x * dpr, view.y * dpr)

      const url = floorImageUrl(z)
      const mini = image(url)
      if (failed.has(url)) onError?.()
      if (mini) {
        ctx.imageSmoothingEnabled = k < 1
        ctx.drawImage(mini, fx0, fy0, fx1 - fx0, fy1 - fy0, fx0, fy0, fx1 - fx0, fy1 - fy0)
      }

      if (look !== 'satellite' || !index || !hasSatellite(z)) return
      // Picked by device pixels, so a high-DPI screen gets the finer tiles sooner.
      const scale = satelliteScale(index, z, k)
      if (!scale) return
      const { fields, tiles, native } = scale
      // Enlarged tiles keep hard edges; shrunk ones are smoothed.
      ctx.imageSmoothingEnabled = k < native
      const ox = MAP_BOUNDS.xMin
      const oy = MAP_BOUNDS.yMin
      for (const [x, y] of tiles) {
        const tx = x - ox
        const ty = y - oy
        if (tx + fields <= fx0 || tx >= fx1 || ty + fields <= fy0 || ty >= fy1) continue
        const tile = image(assetUrl(`map/satellite/${scale.key}/${z}/${x}-${y}.webp`))
        if (tile) ctx.drawImage(tile, tx, ty, fields, fields)
      }
    }
    const schedule = () => {
      if (!frame.current) frame.current = requestAnimationFrame(draw)
    }
    ready.add(schedule)
    schedule()
    // A move to another screen changes the device pixel ratio.
    const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
    mq.addEventListener?.('change', schedule)
    return () => {
      ready.delete(schedule)
      mq.removeEventListener?.('change', schedule)
      if (frame.current) cancelAnimationFrame(frame.current)
      frame.current = 0
    }
  }, [z, look, view, width, height, index])

  return <canvas ref={ref} className="map-floor-canvas" style={{ width, height }} aria-hidden="true" />
}
