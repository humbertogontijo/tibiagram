/**
 * The design system's lint: rules in the stylesheets take their values from the tokens at the top
 * of styles.css (see docs/design-system.md). A raw colour, font size, weight, radius, off-scale
 * spacing or a new breakpoint fails here, so the system can't drift one rule at a time.
 */
import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const SRC = import.meta.dir
const FILES = ['styles.css', 'ds.css', 'observer/observer.css', 'pages/styleguide.css', 'components/wheel/wheel.css', 'components/clientPanel.css', 'components/imbuing/imbuing.css', 'components/cyclopedia/cyclopedia.css',
  'components/map/satellite.css', 'components/map/mapWindow.css', 'components/itemSlot.css', 'components/detailsDialog.css']
const BREAKPOINTS = new Set([559, 560, 719, 720, 899, 900, 1099, 1100])
/** Variables a component sets on its element (`style={{ '--slot': … }}`), not tokens. */
const INLINE_VARS = new Set(['--slot', '--look-size', '--meter', '--cell', '--cell-h'])
/** Text set in an SVG's own units, not CSS pixels. */
const SVG_TEXT = new Set(['.radar-name', '.radar-pct'])

type Decl = { file: string; line: number; selector: string; prop: string; value: string }

/** Every declaration outside the token blocks, plus the token names and the media queries. */
function parse(file: string) {
  const text = readFileSync(join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
  const decls: Decl[] = []
  const tokens = new Set<string>()
  const media: { line: number; query: string }[] = []
  const stack: string[] = []
  let buf = ''
  let line = 1
  let start = 1
  for (const ch of text) {
    if (ch === '{') {
      const sel = buf.trim().replace(/\s+/g, ' ')
      if (sel.startsWith('@media')) media.push({ line: start, query: sel })
      stack.push(sel)
      buf = ''
    } else if (ch === '}' || ch === ';') {
      const d = buf.trim()
      const i = d.indexOf(':')
      const selector = stack.filter((s) => !s.startsWith('@')).at(-1) ?? ''
      if (d && i > 0 && !selector.includes('%') && selector !== 'from' && selector !== 'to') {
        const prop = d.slice(0, i).trim()
        const value = d.slice(i + 1).trim().replace(/\s+/g, ' ')
        if (prop.startsWith('--') && selector.startsWith(':root')) tokens.add(prop)
        else decls.push({ file, line: start, selector, prop, value })
      }
      if (ch === '}') stack.pop()
      buf = ''
    } else {
      if (!buf.trim()) start = line
      buf += ch
    }
    if (ch === '\n') line++
  }
  return { decls, tokens, media }
}

const parsed = FILES.map(parse)
const decls = parsed.flatMap((p) => p.decls)
const tokens = new Set(parsed.flatMap((p) => [...p.tokens]))
const at = (d: Decl) => `${d.file}:${d.line} ${d.selector} { ${d.prop}: ${d.value} }`
const failing = (ok: (d: Decl) => boolean, props: RegExp) => decls.filter((d) => props.test(d.prop) && !ok(d)).map(at)

describe('design tokens', () => {
  test('every var() names a token (or a component variable set in a rule)', () => {
    const local = new Set([...INLINE_VARS, ...decls.filter((d) => d.prop.startsWith('--')).map((d) => d.prop)])
    const unknown = decls.flatMap((d) =>
      [...d.value.matchAll(/var\((--[\w-]+)/g)].filter((m) => !tokens.has(m[1]!) && !local.has(m[1]!)).map((m) => `${m[1]} in ${at(d)}`),
    )
    expect(unknown).toEqual([])
  })

  test('no token is defined by itself', () => {
    const css = readFileSync(join(SRC, 'styles.css'), 'utf8')
    const loops = [...css.matchAll(/^\s*(--[\w-]+):([^;]*);/gm)].filter((m) => new RegExp(`var\\(${m[1]}[,)]`).test(m[2]!)).map((m) => m[1])
    expect(loops).toEqual([])
  })

  test('colours come from tokens', () => {
    // Black at an alpha is shading (drop shadows, vignettes), not a colour of the palette.
    const raw = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\((?!0, 0, 0, )/i
    expect(failing((d) => !raw.test(d.value.replace(/url\([^)]*\)/g, '')), /./)).toEqual([])
  })

  test('font sizes are on the type scale', () => {
    const ok = (d: Decl) => /^(var\(--fs-[\w-]+\)|inherit|[\d.]+em)$/.test(d.value) || SVG_TEXT.has(d.selector)
    expect(failing(ok, /^font-size$/)).toEqual([])
  })

  test('font weights are tokens', () => {
    expect(failing((d) => /^(var\(--fw-\w+\)|inherit)$/.test(d.value), /^font-weight$/)).toEqual([])
  })

  test('radii are tokens', () => {
    const ok = (d: Decl) => d.value.split(' ').every((v) => /^(var\(--radius(-\w+)?\)|0|inherit)$/.test(v))
    expect(failing(ok, /^border(-[a-z]+)*-radius$/)).toEqual([])
  })

  test('gaps, paddings and margins are on the space scale', () => {
    // 0 and 1px are fine; so are negative offsets and sums inside calc(), which name what they add up.
    const ok = (d: Decl) => {
      const rest = d.value.replace(/calc\((?:[^()]|\([^()]*\))*\)/g, '').replace(/var\([^)]*\)/g, '')
      return [...rest.matchAll(/(-?)([\d.]+)px/g)].every((m) => m[1] === '-' || Number(m[2]) <= 1)
    }
    expect(failing(ok, /^(gap|row-gap|column-gap|padding(-[a-z-]+)?|margin(-[a-z-]+)?|scroll-(padding|margin)(-[a-z-]+)?)$/)).toEqual([])
  })

  test('transitions use the motion tokens', () => {
    expect(failing((d) => !/\b[\d.]+m?s\b/.test(d.value), /^transition$/)).toEqual([])
  })

  test('layers are named', () => {
    // Small numbers order siblings inside one component; anything above is a page layer.
    const ok = (d: Decl) => /^var\(--z-\w+\)$/.test(d.value) || Math.abs(Number(d.value)) <= 2
    expect(failing(ok, /^z-index$/)).toEqual([])
  })

  test('only .look-canvas sizes a look', () => {
    // Looks keep their own pixels (64px, times a whole --look-scale): no page shrinks or stretches one.
    const sizing = /^(width|height|max-width|max-height|min-width|min-height|scale|zoom|object-fit)$/
    const targetsLook = (sel: string) =>
      sel.split(',').some((part) => {
        const last = part.trim().split(/[\s>+~]+/).at(-1) ?? ''
        return last !== '.look-canvas' && (last.includes('.look-canvas') ? !last.includes(':not(.look-canvas)') : last === 'canvas')
      })
    const hits = decls.filter((d) => (sizing.test(d.prop) || (d.prop === 'transform' && d.value.includes('scale'))) && targetsLook(d.selector) && !d.selector.startsWith('.map-layer'))
    expect(hits.map(at)).toEqual([])
    const scales = decls.filter((d) => d.prop === '--look-scale' && !/^[1-9]\d*$/.test(d.value))
    expect(scales.map(at)).toEqual([])
  })

  test('media queries keep to the four breakpoints', () => {
    const odd = parsed.flatMap((p, i) =>
      p.media.flatMap((m) => [...m.query.matchAll(/(?:min|max)-width: (\d+)px/g)].filter((w) => !BREAKPOINTS.has(Number(w[1]))).map(() => `${FILES[i]}:${m.line} ${m.query}`)),
    )
    expect(odd).toEqual([])
  })
})

describe('components', () => {
  test('no inline spacing, type or colour: use the classes', () => {
    const banned = /\b(margin\w*|padding\w*|fontSize|fontWeight|fontFamily|color|background|borderRadius|gap): ['"\d]/
    const files = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []))
    const hits = files(SRC).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/style=\{\{([^{}]*)\}\}/g)].filter((m) => banned.test(m[1]!)).map((m) => `${f.slice(SRC.length + 1)}: ${m[1]!.trim()}`),
    )
    expect(hits).toEqual([])
  })
})

describe('the system stays closed', () => {
  // A page is laid out with the primitives of components/ds.tsx (ds.css). styles.css holds what
  // features still draw themselves, and only shrinks: a new box, heading or grid is a primitive, not
  // a new class. Lower this number when you remove classes; don't raise it.
  const CLASS_BUDGET = 784
  const FLUID_GRIDS = 11
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []))

  test('styles.css gets no new classes', () => {
    const css = readFileSync(join(SRC, 'styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const classes = new Set<string>()
    for (const [, selector] of css.matchAll(/([^{};]+)\{/g)) {
      if (selector!.trim().startsWith('@')) continue
      for (const [, name] of selector!.matchAll(/\.([a-zA-Z][\w-]*)/g)) classes.add(name!)
    }
    expect(classes.size).toBeLessThanOrEqual(CLASS_BUDGET)
  })

  // Columns are counted, not fitted: `auto-fill` grids give each section its own column count.
  // The ones left are feature internals (icon walls, charts); a new grid is `Grid` or `Tiles`.
  test('styles.css gets no new fluid grids', () => {
    const css = readFileSync(join(SRC, 'styles.css'), 'utf8')
    expect([...css.matchAll(/auto-fi(ll|t)/g)].length).toBeLessThanOrEqual(FLUID_GRIDS)
    expect(readFileSync(join(SRC, 'ds.css'), 'utf8')).not.toMatch(/auto-fi(ll|t)/)
  })

  // Tiles are three to a row (two for feature tiles): `Tiles` counts them, never a `Grid` of the page's choosing.
  test('tiles sit in Tiles, not in a Grid', () => {
    const own = files(SRC)
      .filter((f) => !f.endsWith('components/ds.tsx'))
      .filter((f) => /<Grid\b[^>]*>\s*(\{[^<]*)?<(Tile|RareTile)\b/.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(SRC.length + 1))
    expect(own).toEqual([])
  })

  test('pages use PageHeader, not their own page head', () => {
    const own = files(SRC)
      .filter((f) => !f.endsWith('components/ds.tsx') && !f.endsWith('pages/Styleguide.tsx'))
      .filter((f) => /className="page-head\b/.test(readFileSync(f, 'utf8')))
      .map((f) => f.slice(SRC.length + 1))
    expect(own).toEqual([])
  })
})

