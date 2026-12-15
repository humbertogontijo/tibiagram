/**
 * Every page at the top of the site's paths but the fixed ones (Today, Compare…): the character
 * overview (`/character`), a category (`/bestiary`) or a tool (`/charms`, `/map`). One route for all,
 * so moving between categories keeps the character page mounted (and an edit draft with it).
 */
import { Navigate, useLocation, useParams } from 'react-router-dom'
import { CharacterPage } from './Character'
import { ToolPage } from './Tools'
import { movedPath, sitePageOf } from '../lib/siteNav'

export function SitePage() {
  const { page } = useParams()
  const { pathname, search, hash } = useLocation()
  // GitHub Pages answers a path that is also a folder of `public/` (`/map`, `/outfits`) with a
  // redirect to `/map/` before the app's fallback: drop the slash, so the sidebar marks the page.
  if (pathname.endsWith('/')) return <Navigate to={`${pathname.replace(/\/+$/, '')}${search}${hash}`} replace />
  if (page === 'character') return new URLSearchParams(search).has('tab') ? <Moved /> : <CharacterPage part={null} />
  const site = sitePageOf(page)
  if (!site) return <Navigate to="/" replace />
  if (site.kind === 'part') return <CharacterPage part={site.part} />
  return <ToolPage tool={site.tool} />
}

/**
 * An old link (`/character/<cat>`, `/explore/<cat>`, `/tools/<id>`): to where it lives now, its
 * query kept. Older links still named the category in the query (`?cat=` on Explore, `?tab=` on
 * the character page); a tool's query is its own (the map's `tab`).
 */
export function Moved() {
  const { pathname, search } = useLocation()
  const params = new URLSearchParams(search)
  const [base] = pathname.split('/').filter(Boolean)
  let path = pathname
  if (base !== 'tools') {
    const named = params.get('cat') ?? params.get('tab')
    if (named) path = `/${base}/${named}`
    params.delete('cat')
    params.delete('tab')
  }
  const q = params.toString()
  return <Navigate to={`${movedPath(path) ?? '/'}${q ? `?${q}` : ''}`} replace />
}
