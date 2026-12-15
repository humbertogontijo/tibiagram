/**
 * The site's shell: a slim top bar (brand, search, alarms, language, theme, account) over a sidebar
 * of the site's pages (Explore's categories and the tools listed under them) and the page. From the
 * `lg` breakpoint the sidebar is docked; below it, the menu button opens it as a drawer.
 */
import { Suspense, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { CalendarDays, ChevronRight, Compass, GitCompareArrows, House, Info, Menu, Search, User, Wrench } from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  useSidebar,
} from '@/components/shadcn/sidebar'
import { Button } from '@/components/shadcn/button'
import { Kbd } from '@/components/shadcn/kbd'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/shadcn/collapsible'
import { cn } from '@/lib/utils'
import { CHARACTER_PATH } from './OpenCharacter'
import { MapDialogHost, MapProvider } from './map/MapDialog'
import { EntryDetailsProvider } from './OpenEntry'
import { ItemDetailsHost, ItemDetailsProvider } from './ItemDetails'
import { DetailsStackProvider } from './DetailsStack'
import { NpcDetailsProvider } from './NpcDetails'
import { SearchPalette } from './SearchPalette'
import { useActiveCharacter, useActiveWorld, useCharacters } from '../data/characters'
import { useTheme } from '../data/theme'
import { useUnsavedChanges } from '../data/storageHealth'
import { useCatalogState } from '../data/CatalogProvider'
import { CharacterSwitcher } from './CharacterSwitcher'
import { MonsterAlarmMenu } from './MonsterAlarmMenu'
import { BrandMark, IconAlert, IconMoon, IconSun } from './icons'
import { useSyncSiteCharacters } from '../observer/siteSync'
import { CHARACTER_AREAS, EXPLORE_AREAS, TOOL_AREAS, type NavArea } from '../lib/siteNav'
import { fmt, fmtDate, LANGS, setLang, useLang, useT, type Lang } from '../i18n'

export function Layout() {
  const characters = useCharacters()
  // Observer watches the worlds of your own characters only, not of ones shared with you.
  const own = useMemo(() => characters.filter((c) => c.source.kind !== 'shared'), [characters])
  useSyncSiteCharacters(own)
  const [searchOpen, setSearchOpen] = useState(false)

  return (
    <MapProvider>
      <SiteDetails>
        <SidebarProvider className="min-h-svh">
          <TopBar onSearch={() => setSearchOpen(true)} />
          <AppSidebar />
          <div className="flex min-w-0 flex-1 flex-col overflow-x-clip pt-12">
            <Page />
            <Footer />
          </div>
          <SearchPalette open={searchOpen} onOpenChange={setSearchOpen} />
          <MapDialogHost />
        </SidebarProvider>
      </SiteDetails>
    </MapProvider>
  )
}

function Page() {
  const t = useT()
  const { error } = useCatalogState()
  const unsaved = useUnsavedChanges()
  return (
    <main className="mx-auto w-full max-w-(--container) flex-1 px-4 pt-6 pb-14 md:px-6 lg:px-8 lg:pt-8">
      {error && (
        <div className="banner banner-danger mb-5" role="alert">
          <IconAlert />
          <span>{t('layout.catalogError', { error })}</span>
        </div>
      )}
      {unsaved && (
        <div className="banner banner-danger mb-5" role="alert">
          <IconAlert />
          <span>{t('layout.unsaved')}</span>
        </div>
      )}
      <Suspense fallback={<PageLoading />}>
        <Outlet />
      </Suspense>
    </main>
  )
}

// ---- top bar -----------------------------------------------------------------------------

function TopBar({ onSearch }: { onSearch: () => void }) {
  const t = useT()
  const [theme, setTheme] = useTheme()
  const { toggleSidebar } = useSidebar()
  const mac = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform)
  return (
    <header className="topbar fixed inset-x-0 top-0 z-(--z-bar) flex h-12 items-center gap-2 border-b bg-sidebar px-3 md:gap-4 md:px-4">
      <div className="flex shrink-0 items-center gap-1 lg:w-[calc(var(--sidebar-width)-1rem)]">
        <Button variant="ghost" size="icon" className="size-8 lg:hidden" onClick={toggleSidebar} aria-label={t('layout.menu')}>
          <Menu />
        </Button>
        <Link to="/" aria-label={t('layout.home')} className="flex items-center gap-2 font-brand text-2xl font-semibold tracking-tight whitespace-nowrap text-foreground hover:text-foreground">
          <BrandMark />
          <span className="max-sm:hidden">
            Tibia<span className="text-primary">gram</span>
          </span>
        </Link>
      </div>
      <button
        type="button"
        onClick={onSearch}
        className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border bg-surface px-2.5 text-sm text-muted-foreground transition-colors hover:border-line-strong hover:text-text-2 md:max-w-sm"
      >
        <Search className="size-4 shrink-0" />
        <span className="truncate max-sm:sr-only">{t('search.placeholder')}</span>
        <span className="ml-auto hidden items-center gap-0.5 md:flex">
          <Kbd>{mac ? '⌘' : 'Ctrl'}</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>
      <div className="topbar-actions ml-auto flex shrink-0 items-center gap-1 md:gap-2">
        <MonsterAlarmMenu />
        <LanguagePicker />
        <button
          type="button"
          className="btn btn-ghost btn-icon btn-sm"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={theme === 'dark' ? t('layout.toLight') : t('layout.toDark')}
          title={theme === 'dark' ? t('layout.light') : t('layout.dark')}
        >
          {theme === 'dark' ? <IconSun /> : <IconMoon />}
        </button>
        <CharacterSwitcher />
      </div>
    </header>
  )
}

function LanguagePicker() {
  const lang = useLang()
  const t = useT()
  return (
    <label className="lang-picker" title={t('common.language')}>
      <span className="sr-only">{t('common.language')}</span>
      <select className="lang-select" value={lang} onChange={(e) => setLang(e.target.value as Lang)} aria-label={t('common.language')}>
        {LANGS.map((l) => (
          <option key={l.code} value={l.code}>
            {l.short} · {l.label}
          </option>
        ))}
      </select>
      <span className="lang-short" aria-hidden>
        {LANGS.find((l) => l.code === lang)!.short}
      </span>
    </label>
  )
}

// ---- sidebar -----------------------------------------------------------------------------

/** The accent bar at the left of the current page's row. */
const activeBar =
  "overflow-visible data-[active=true]:font-semibold data-[active=true]:text-foreground before:absolute before:inset-y-1.5 before:-left-2 before:w-0.5 before:rounded-full before:bg-primary before:opacity-0 before:content-[''] data-[active=true]:before:opacity-100"

function AppSidebar() {
  const t = useT()
  const { pathname, search } = useLocation()
  const { setOpenMobile } = useSidebar()
  // A page opened from the drawer closes it.
  useEffect(() => setOpenMobile(false), [pathname, search, setOpenMobile])

  return (
    <Sidebar className="top-12 h-[calc(100svh-3rem)] border-r-0" aria-label={t('nav.main')}>
      <SidebarContent className="gap-0 px-2 py-3">
        <SidebarGroup className="p-0">
          <SidebarMenu className="gap-0.5">
            <NavRow to="/" end icon={<House />} label={t('nav.home')} />
            <NavRow to="/today" icon={<CalendarDays />} label={t('nav.today')} />
          </SidebarMenu>
        </SidebarGroup>

        <NavSection to={CHARACTER_PATH} icon={<User />} label={t('nav.character')}>
          <AreaTree areas={CHARACTER_AREAS} />
        </NavSection>

        <SidebarGroup className="mt-3 p-0">
          <SidebarMenu className="gap-0.5">
            <NavRow to="/compare" icon={<GitCompareArrows />} label={t('nav.compare')} />
          </SidebarMenu>
        </SidebarGroup>

        <NavSection to="/explore" icon={<Compass />} label={t('nav.explore')}>
          <AreaTree areas={EXPLORE_AREAS} />
        </NavSection>

        <NavSection to="/tools" icon={<Wrench />} label={t('nav.tools')}>
          <AreaTree areas={TOOL_AREAS} />
        </NavSection>
      </SidebarContent>
      <SidebarFooter className="border-t px-2 py-3">
        <SidebarMenu>
          <NavRow to="/about" icon={<Info />} label={t('layout.howScore')} />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}

function NavRow({ to, end, icon, label }: { to: string; end?: boolean; icon: ReactNode; label: string }) {
  const { pathname } = useLocation()
  const active = end ? pathname === to : pathname === to || pathname.startsWith(`${to}/`)
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} className={cn('relative h-8 text-md text-sidebar-foreground [&>svg]:size-4', activeBar)}>
        <NavLink to={to} end={end}>
          {icon}
          <span>{label}</span>
        </NavLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

/**
 * A page with its parts listed under it (Explore's categories, the tools). Only the section you're in
 * is open; one you open (or close) by hand stays so until you enter or leave that section.
 */
function NavSection({ to, icon, label, children }: { to: string; icon: ReactNode; label: string; children: ReactNode }) {
  const t = useT()
  const { pathname } = useLocation()
  const here = pathname === to || pathname.startsWith(`${to}/`)
  // A choice made by hand, tied to where you were when you made it.
  const [manual, setManual] = useState<{ here: boolean; open: boolean } | null>(null)
  const open = manual && manual.here === here ? manual.open : here
  return (
    <SidebarGroup className="mt-3 p-0">
      <SidebarMenu>
        <Collapsible asChild open={open} onOpenChange={(o) => setManual({ here, open: o })}>
          <SidebarMenuItem>
            <SidebarMenuButton asChild className={cn('h-8 pr-8 text-md font-semibold [&>svg]:size-4', here ? 'text-foreground' : 'text-sidebar-foreground')}>
              <Link to={to}>
                {icon}
                <span>{label}</span>
              </Link>
            </SidebarMenuButton>
            <CollapsibleTrigger asChild>
              <SidebarMenuAction
                aria-label={t('layout.toggleSection', { name: label })}
                className="top-1.5 text-sidebar-foreground [&>svg]:transition-transform data-[state=open]:[&>svg]:rotate-90"
              >
                <ChevronRight />
              </SidebarMenuAction>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <SidebarMenuSub className="mx-0 ml-4 gap-0 border-sidebar-border px-0 pl-2">{children}</SidebarMenuSub>
            </CollapsibleContent>
          </SidebarMenuItem>
        </Collapsible>
      </SidebarMenu>
    </SidebarGroup>
  )
}

/** A section's pages in groups; only the group you're in lists its pages. */
function AreaTree({ areas }: { areas: NavArea[] }) {
  const { pathname } = useLocation()
  return areas.map((a) => {
    const open = a.parts.some((p) => p.href === pathname)
    // A group of one page is that page.
    if (a.parts.length < 2) return <SubRow key={a.key} to={a.href} active={open} label={a.label()} />
    return (
      <SubRow key={a.key} to={a.href} active={false} here={open} label={a.label()}>
        {open && a.parts.map((p) => <SubRow key={p.key} to={p.href} active={p.href === pathname} label={p.label()} />)}
      </SubRow>
    )
  })
}

/**
 * A part of a section; with children, a group of parts (the character's score areas) that lists
 * them while you're in it.
 */
function SubRow({
  to,
  active,
  here,
  label,
  icon,
  children,
}: {
  to: string
  active: boolean
  here?: boolean
  label: string
  icon?: ReactNode
  children?: ReactNode
}) {
  return (
    <SidebarMenuSubItem>
      <SidebarMenuSubButton
        asChild
        isActive={active}
        className={cn(
          'relative h-7 text-sm text-sidebar-foreground hover:text-foreground data-[active=true]:bg-transparent',
          activeBar,
          'before:-left-[9px]',
          here && 'font-semibold text-foreground',
        )}
      >
        <Link to={to}>
          {icon}
          <span>{label}</span>
        </Link>
      </SidebarMenuSubButton>
      {children && <SidebarMenuSub className="mx-0 ml-2.5 gap-0 border-sidebar-border px-0 pl-2">{children}</SidebarMenuSub>}
    </SidebarMenuSubItem>
  )
}

// ---- footer ------------------------------------------------------------------------------

function Footer() {
  const t = useT()
  const { catalog } = useCatalogState()
  return (
    <footer className="border-t px-4 py-6 text-sm text-muted-foreground md:px-6 lg:px-8">
      <div className="mx-auto flex max-w-(--container) flex-wrap items-center justify-between gap-x-6 gap-y-2.5">
        <span>
          {catalog ? t('layout.footerData', { n: fmt(catalog.characters), date: fmtDate(catalog.generatedAt) }) : t('layout.footerNoData')}
        </span>
        <Link to="/about" className="font-medium text-text-2 hover:text-primary">
          {t('layout.howScore')}
        </Link>
      </div>
    </footer>
  )
}

/**
 * Monster, boss, item and NPC details anywhere on the site (the map dialog's lists, Today's cards,
 * the tools, the search), for the active character. Pages with a character of their own have their
 * own provider.
 */
function SiteDetails({ children }: { children: ReactNode }) {
  const { catalog } = useCatalogState()
  const character = useActiveCharacter() ?? undefined
  const world = useActiveWorld()
  return (
    <DetailsStackProvider>
      <ItemDetailsProvider>
        <EntryDetailsProvider catalog={catalog} character={character}>
          <NpcDetailsProvider world={world}>
            {children}
            <ItemDetailsHost />
          </NpcDetailsProvider>
        </EntryDetailsProvider>
      </ItemDetailsProvider>
    </DetailsStackProvider>
  )
}

/** While a page's chunk loads (first visit to that page). */
function PageLoading() {
  const t = useT()
  return (
    <p className="muted" role="status">
      {t('common.loading')}
    </p>
  )
}
