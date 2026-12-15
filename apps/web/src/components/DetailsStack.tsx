/**
 * One details dialog for the whole site, with a way back. Monster, entry, item and NPC details open
 * each other (an item's "Dropped by", a monster's loot); each opens over the last in the same
 * dialog, and Back returns to the one before, on the tab and scrolled where it was. Close (×, Esc,
 * the backdrop) closes them all.
 *
 * The stack only says which details are showing; each details provider (`EntryDetailsProvider`,
 * `ItemDetailsProvider`, `NpcDetailsProvider`) draws its own, with its own props, when its frame is
 * on top. A provider outside a `DetailsStackProvider` keeps a one-frame stack of its own.
 */
import { createContext, useContext, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import './detailsDialog.css'

/** A details view: which provider draws it (`owner`) and what it shows. */
type Frame = { owner: string; key: string; data: unknown; scroll: number; tab?: string }

/** What a details dialog in the stack takes (see `Dialog`'s `stack`). */
export type DialogStack = {
  /** Back to the details before (none at the bottom of the stack). */
  onBack?: () => void
  /** The dialog body, so its scroll is kept for coming back. */
  bodyRef: RefObject<HTMLDivElement | null>
  /** Where to scroll the body when it opens (coming back to it). */
  scroll: number
  /** The tab it was left on (none: the first), and picking one (DetailsTabs). */
  tab?: string
  onTab: (tab: string) => void
}

type Stack = {
  frames: Frame[]
  push: (f: Omit<Frame, 'scroll'>) => void
  setTab: (tab: string) => void
  back: () => void
  close: () => void
  bodyRef: RefObject<HTMLDivElement | null>
}

/** The most details kept to go back to. */
const MAX_DEPTH = 30

function useStack(): Stack {
  const [frames, setFrames] = useState<Frame[]>([])
  const bodyRef = useRef<HTMLDivElement | null>(null)
  return useMemo(
    () => ({
      frames,
      bodyRef,
      push: (f) =>
        setFrames((fs) => {
          const top = fs.at(-1)
          if (top && top.owner === f.owner && top.key === f.key) return fs
          // Keep where the one being left was scrolled, for Back.
          const kept = top ? [...fs.slice(0, -1), { ...top, scroll: bodyRef.current?.scrollTop ?? 0 }] : fs
          return [...kept, { ...f, scroll: 0 }].slice(-MAX_DEPTH)
        }),
      setTab: (tab) => setFrames((fs) => (fs.length ? [...fs.slice(0, -1), { ...fs.at(-1)!, tab }] : fs)),
      back: () => setFrames((fs) => fs.slice(0, -1)),
      close: () => setFrames([]),
    }),
    [frames],
  )
}

const StackCtx = createContext<Stack | null>(null)

/** The site's details stack (the layout has one around every details provider). */
export function DetailsStackProvider({ children }: { children: ReactNode }) {
  const stack = useStack()
  return <StackCtx.Provider value={stack}>{children}</StackCtx.Provider>
}

/**
 * A details provider's part of the stack: what it shows now (null: another provider's details are on
 * top, or none are open), `open` to show something (over what's open), and what its dialog takes.
 */
export function useDetailsFrame<T>(owner: string): {
  data: T | null
  /** The frame's identity in the stack: a key for the dialog so each frame mounts afresh. */
  frameKey: string
  open: (key: string, data: T) => void
  close: () => void
  stack: DialogStack
} {
  const site = useContext(StackCtx)
  const local = useStack()
  const s = site ?? local
  const top = s.frames.at(-1)
  const mine = top?.owner === owner ? top : null
  return {
    data: mine ? (mine.data as T) : null,
    frameKey: `${s.frames.length}:${mine?.key ?? ''}`,
    open: (key, data) => s.push({ owner, key, data }),
    close: s.close,
    stack: { onBack: s.frames.length > 1 ? s.back : undefined, bodyRef: s.bodyRef, scroll: mine?.scroll ?? 0, tab: mine?.tab, onTab: s.setTab },
  }
}
