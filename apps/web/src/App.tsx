import { lazy, useEffect, type ComponentType } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Layout } from './components/Layout'
import { ToastProvider } from './components/ui'
import { CatalogProvider } from './data/CatalogProvider'
import { MonsterCheckerProvider } from './data/monsterChecker'
import { NotificationsProvider } from './data/notifications'
import { routerBasename } from './lib/paths'
import { pagePath } from './lib/siteNav'
import { HomePage } from './pages/Home'

/**
 * Every page but the home page is its own chunk, fetched when first opened (the layout shows a
 * placeholder meanwhile; see `Layout`).
 */
function page<M>(load: () => Promise<M>, name: keyof M) {
  return lazy(() => load().then((m) => ({ default: m[name] as ComponentType })))
}
const AboutPage = page(() => import('./pages/About'), 'AboutPage')
const BriefPage = page(() => import('./pages/Brief'), 'BriefPage')
const AccountPage = page(() => import('./pages/Account'), 'AccountPage')
const AddCharacterPage = page(() => import('./pages/AddCharacter'), 'AddCharacterPage')
const SitePage = page(() => import('./pages/SitePage'), 'SitePage')
const Moved = page(() => import('./pages/SitePage'), 'Moved')
const ComparePage = page(() => import('./pages/Compare'), 'ComparePage')
const CollectionsPage = page(() => import('./pages/Collections'), 'CollectionsPage')
const CollectionPage = page(() => import('./pages/Collections'), 'CollectionPage')
const SnapshotPage = page(() => import('./pages/Snapshot'), 'SnapshotPage')
const StyleguidePage = page(() => import('./pages/Styleguide'), 'StyleguidePage')
const SharePage = page(() => import('./pages/Share'), 'SharePage')
const NostrPostPage = page(() => import('./pages/Share'), 'NostrPostPage')
const FeedPage = page(() => import('./pages/Feed'), 'FeedPage')
const CharacterProfilePage = page(() => import('./pages/Profile'), 'CharacterProfilePage')
const KeyProfilePage = page(() => import('./pages/Profile'), 'KeyProfilePage')

function ScrollToTop() {
  const page = pagePath(useLocation().pathname)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [page])
  return null
}

export default function App() {
  return (
    <CatalogProvider>
      {/* Above the router: the raid and monster alarms keep sounding on every page. */}
      <NotificationsProvider>
        <MonsterCheckerProvider>
          <ToastProvider>
            <BrowserRouter basename={routerBasename()}>
              <ScrollToTop />
              <Routes>
                <Route element={<Layout />}>
                  <Route index element={<HomePage />} />
                  <Route path="add" element={<AddCharacterPage />} />
                  {/* The character overview, every category and every tool: one page each at the top (pages/SitePage.tsx). */}
                  <Route path=":page" element={<SitePage />} />
                  <Route path="character/:tab" element={<Moved />} />
                  <Route path="explore/:cat?" element={<Moved />} />
                  <Route path="tools/:tool?" element={<Moved />} />
                  <Route path="snapshot/auction/:tab?" element={<SnapshotPage />} />
                  {/* Every share link: a character, a collection, a day's reading, a reader (pages/Share.tsx). */}
                  <Route path="s/:tab?" element={<SharePage />} />
                  <Route path="n/:code/:tab?" element={<NostrPostPage />} />
                  <Route path="today" element={<BriefPage />} />
                  {/* The social side (docs/social.md): the feed, and players' public profiles. */}
                  <Route path="feed" element={<FeedPage />} />
                  <Route path="c/:world/:name" element={<CharacterProfilePage />} />
                  <Route path="p/:key" element={<KeyProfilePage />} />
                  <Route path="compare" element={<ComparePage />} />
                  <Route path="collections" element={<CollectionsPage />} />
                  <Route path="collections/:id" element={<CollectionPage />} />
                  <Route path="account" element={<AccountPage />} />
                  <Route path="about" element={<AboutPage />} />
                  {/* The design system's living reference: not in the nav (see docs/design-system.md). */}
                  <Route path="styleguide" element={<StyleguidePage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </BrowserRouter>
          </ToastProvider>
        </MonsterCheckerProvider>
      </NotificationsProvider>
    </CatalogProvider>
  )
}
