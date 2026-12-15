/**
 * The site-wide search (⌘K / Ctrl K / "/"): the pages, the tools, the Explore categories, every
 * catalog entry by name, and Cyclopedia items. A page or tool is opened; an entry or item opens its
 * details where you are (the layout's details providers). Filtering is ours, not cmdk's: thousands
 * of entries, so only the best few of each kind are drawn.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Award,
  CalendarDays,
  Crown,
  GitCompareArrows,
  House,
  Info,
  LayoutGrid,
  Map as MapIcon,
  Package,
  PawPrint,
  ScrollText,
  Shirt,
  Skull,
  Tag,
  User,
  UserCog,
} from 'lucide-react'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from '@/components/shadcn/command'
import { useOpenEntry } from './OpenEntry'
import { useOpenItem } from './ItemDetails'
import { CHARACTER_PATH } from './OpenCharacter'
import { useCatalogState } from '../data/CatalogProvider'
import { useCyclopediaItems, type CyclopediaItemRow } from '../data/cyclopediaItems'
import type { Catalog, EntryKind } from '../data/catalog'
import { PART_LABEL, type PartKey } from '../lib/completion'
import { NAV_GROUPS, partHref, toolHref } from '../lib/siteNav'
import { NAV_GROUP_ICON } from './navIcons'
import { useT } from '../i18n'

/** Each entry kind's group: its Explore category's name and an icon. */
const KINDS: { kind: EntryKind; part: PartKey; icon: ReactNode }[] = [
  { kind: 'bestiary', part: 'charm', icon: <PawPrint /> },
  { kind: 'bosstiary', part: 'boss', icon: <Skull /> },
  { kind: 'achievement', part: 'achievements', icon: <Award /> },
  { kind: 'quest', part: 'quests', icon: <ScrollText /> },
  { kind: 'outfit', part: 'outfits', icon: <Shirt /> },
  { kind: 'mount', part: 'mounts', icon: <Crown /> },
  { kind: 'title', part: 'titles', icon: <Tag /> },
]

const PER_KIND = 6

const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** 0: starts with the text, 1: a word starts with it, 2: has it anywhere; null: doesn't. */
function rank(name: string, q: string): number | null {
  const at = name.indexOf(q)
  if (at < 0) return null
  return at === 0 ? 0 : /[\s'(-]/.test(name[at - 1]!) ? 1 : 2
}

function best<T>(items: T[], q: string, name: (x: T) => string, max: number): T[] {
  const hits: [number, string, T][] = []
  for (const x of items) {
    const n = fold(name(x))
    const r = rank(n, q)
    if (r != null) hits.push([r, n, x])
  }
  hits.sort((a, b) => a[0] - b[0] || a[1].length - b[1].length || a[1].localeCompare(b[1]))
  return hits.slice(0, max).map((h) => h[2])
}

type Entry = { key: string; name: string }
const entriesOf = (catalog: Catalog, kind: EntryKind): Entry[] => (kind === 'title' ? catalog.title : catalog[kind]) as Entry[]

/** Client names are lowercase; show them like the Cyclopedia's detail title. */
const itemLabel = (name: string) => name.charAt(0).toUpperCase() + name.slice(1)

export function SearchPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT()
  const navigate = useNavigate()
  const openEntry = useOpenEntry()
  const openItem = useOpenItem()
  const { catalog } = useCatalogState()
  const [query, setQuery] = useState('')
  // Load items on first open (same file the Items tool uses), so search can find them.
  const [itemsWanted, setItemsWanted] = useState(false)
  const { data: itemsData } = useCyclopediaItems(itemsWanted)

  // ⌘K / Ctrl K anywhere; "/" when not typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey)) {
        e.preventDefault()
        onOpenChange(!open)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  useEffect(() => {
    if (!open) setQuery('')
    else setItemsWanted(true)
  }, [open])

  const pages = useMemo(
    () => [
      { to: '/', label: t('nav.home'), icon: <House /> },
      { to: '/today', label: t('nav.today'), icon: <CalendarDays /> },
      { to: '/map', label: t('nav.map'), icon: <MapIcon /> },
      { to: CHARACTER_PATH, label: t('nav.character'), icon: <User /> },
      { to: '/compare', label: t('nav.compare'), icon: <GitCompareArrows /> },
      { to: '/collections', label: t('nav.collections'), icon: <LayoutGrid /> },
      { to: '/account', label: t('acct.account'), icon: <UserCog /> },
      { to: '/about', label: t('layout.howScore'), icon: <Info /> },
      ...NAV_GROUPS.flatMap((g) =>
        g.areas.flatMap((a) => a.parts.map((p) => ({ to: p.href, label: `${t(g.label)} › ${p.label()}`, icon: NAV_GROUP_ICON[g.key] }))),
      ),
    ],
    [t],
  )

  const q = fold(query.trim())
  const shownPages = q ? best(pages, q, (p) => p.label, 8) : pages.slice(0, 8)
  const groups =
    catalog && q.length >= 2
      ? KINDS.map((k) => ({ ...k, hits: best(entriesOf(catalog, k.kind), q, (e) => e.name, PER_KIND) })).filter((g) => g.hits.length)
      : []
  const itemHits: CyclopediaItemRow[] =
    itemsData && q.length >= 2 ? best(itemsData.items, q, (r) => r[1], PER_KIND) : []

  const go = (fn: () => void) => {
    onOpenChange(false)
    fn()
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('search.open')}
      description={t('search.hint')}
      className="top-[12vh] translate-y-0 sm:max-w-xl"
      commandProps={{ shouldFilter: false, loop: true }}
    >
      <CommandInput value={query} onValueChange={setQuery} placeholder={t('search.placeholder')} />
      <CommandList className="max-h-[min(60vh,28rem)]">
        <CommandEmpty>{t('search.empty', { q: query.trim() })}</CommandEmpty>
        {shownPages.length > 0 && (
          <CommandGroup heading={t('search.pages')}>
            {shownPages.map((p) => (
              <CommandItem key={p.to} value={`page:${p.to}`} onSelect={() => go(() => navigate(p.to))}>
                {p.icon}
                <span className="truncate">{p.label}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {groups.map((g) => (
          <div key={g.kind}>
            <CommandSeparator />
            <CommandGroup heading={PART_LABEL[g.part]}>
              {g.hits.map((e) => (
                <CommandItem
                  key={e.key}
                  value={`${g.kind}:${e.key}`}
                  onSelect={() =>
                    go(() => {
                      if (openEntry) openEntry({ metric: g.kind, key: e.key })
                      else navigate(partHref(g.part))
                    })
                  }
                >
                  {g.icon}
                  <span className="truncate">{e.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </div>
        ))}
        {itemHits.length > 0 && (
          <div>
            <CommandSeparator />
            <CommandGroup heading={t('cyc.items')}>
              {itemHits.map((r) => (
                <CommandItem
                  key={r[0]}
                  value={`item:${r[0]}`}
                  onSelect={() =>
                    go(() => {
                      if (openItem) openItem({ id: r[0], name: r[1] })
                      else navigate(`${toolHref('items')}?item=${r[0]}`)
                    })
                  }
                >
                  <Package />
                  <span className="truncate">{itemLabel(r[1])}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </div>
        )}
      </CommandList>
      {!q && <p className="border-t px-3 py-2 text-xs text-muted-foreground">{t('search.hint')}</p>}
    </CommandDialog>
  )
}
