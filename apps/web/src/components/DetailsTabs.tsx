/**
 * The tabs of a details dialog (monsters, entries, items, NPCs: DetailsStack). The first is what it
 * is and what's tied to it (a monster's sheet and loot, an item's picture and the monsters that drop
 * it); the others are its own topics (spawns, NPC trades, rarity). A tab with nothing to show is
 * left out, and with one tab there's no tab bar. The tab picked is kept in the stack, so Back
 * returns to it.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { DialogStack } from './DetailsStack'

export type DetailsTab = { id: string; label: string; content: ReactNode }

/** The tab bar (for `Dialog`'s `nav`) and the content of the tab picked. */
export function useDetailsTabs(tabs: (DetailsTab | false | null | undefined)[], stack?: DialogStack): { nav: ReactNode; content: ReactNode } {
  const shown = tabs.filter((x): x is DetailsTab => !!x)
  const [local, setLocal] = useState<string | undefined>(undefined)
  const picked = stack ? stack.tab : local
  const active = shown.find((x) => x.id === picked) ?? shown[0]
  const pick = (id: string) => (stack ? stack.onTab(id) : setLocal(id))

  // A tab picked starts at its top (opening, or coming back, keeps the scroll the stack restores).
  const first = useRef(true)
  const bodyRef = stack?.bodyRef
  const activeId = active?.id
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (bodyRef?.current) bodyRef.current.scrollTop = 0
  }, [activeId, bodyRef])

  const nav =
    shown.length > 1 ? (
      <div className="tabs details-tabs" role="tablist">
        {shown.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={x.id === active?.id} onClick={() => x.id !== active?.id && pick(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
    ) : null
  return { nav, content: active?.content ?? null }
}
