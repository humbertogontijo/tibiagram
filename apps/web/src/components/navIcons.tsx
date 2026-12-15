/** The sidebar's group icons, shared with the search's page list. */
import type { ReactNode } from 'react'
import { Coins, Hammer, PawPrint, ScrollText, Shirt, Skull } from 'lucide-react'
import type { NavGroupKey } from '../lib/siteNav'

export const NAV_GROUP_ICON: Record<NavGroupKey, ReactNode> = {
  bestiary: <PawPrint />,
  bosses: <Skull />,
  quests: <ScrollText />,
  collect: <Shirt />,
  tools: <Hammer />,
  trade: <Coins />,
}
