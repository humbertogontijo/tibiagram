/**
 * Input from the game for the Market page: what the game's Market window shows under an item's
 * statistics (last 30 days: transactions, highest, average and lowest price, for buy offers and for
 * sell offers), typed in by hand, one item at a time. Saved in this browser (`data/marketReadings.ts`)
 * and, when the player shares, in their day post (`nostr/publishing.ts`).
 *
 * The dialog stays open after each save, so a round of items goes in one after the other.
 */
import { useMemo, useState } from 'react'
import type { MarketFileItem } from '@tibiagram/shared/siteData'
import { saveMarketReading, useMyMarket } from '../data/marketReadings'
import { publishMarketLater } from '../nostr/hooks'
import { useNostrSettings } from '../nostr/settings'
import { checkMarket, type MarketReading, type MarketSideReading } from '../share/kinds/market'
import { serverDay } from '../share/day'
import { GameInputButton, GameInputDialog } from './GameInput'
import { Grid, Group } from './ds'
import { readSide, type SideFields } from '../lib/market'
import { fmt, useT } from '../i18n'

type Side = 'buy' | 'sell'
type Fields = SideFields
const EMPTY: Fields = ['', '', '', '']
const toFields = (r: MarketSideReading | null | undefined): Fields => (r ? (r.map(String) as Fields) : EMPTY)
const FIELD_KEYS = ['market.inCount', 'market.inHi', 'market.inAvg', 'market.inLo'] as const

export function MarketInputButton({ world, items }: { world: string; items: MarketFileItem[] }) {
  const [open, setOpen] = useState(false)
  if (!world.trim()) return null
  return (
    <>
      <GameInputButton className="btn btn-sm" onClick={() => setOpen(true)} />
      {open && <MarketInputDialog world={world} items={items} onClose={() => setOpen(false)} />}
    </>
  )
}

function MarketInputDialog({ world, items, onClose }: { world: string; items: MarketFileItem[]; onClose: () => void }) {
  const t = useT()
  const share = useNostrSettings().share
  const mine = useMyMarket(world)
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  // Valuables keep market.json order (Tibia Coins, tokens, forge); materials by name.
  const valuables = useMemo(() => items.filter((i) => i.group === 'valuable'), [items])
  const materials = useMemo(
    () => items.filter((i) => i.group === 'imbuement').sort((a, b) => a.name.localeCompare(b.name)),
    [items],
  )
  const [itemId, setItemId] = useState<number | null>(null)
  const [fields, setFields] = useState<Record<Side, Fields>>({
    buy: EMPTY,
    sell: EMPTY,
  })
  const [saved, setSaved] = useState<string | null>(null)

  const pick = (id: number | null) => {
    setItemId(id)
    setSaved(null)
    const had = id == null ? undefined : mine.find((r) => r.item === id)
    setFields({ buy: toFields(had?.buy), sell: toFields(had?.sell) })
  }
  const set = (side: Side, i: number, v: string) =>
    setFields((f) => {
      const next = [...f[side]] as Fields
      next[i] = v
      return { ...f, [side]: next }
    })

  const buy = readSide(fields.buy)
  const sell = readSide(fields.sell)
  const error = 'error' in buy ? buy.error : 'error' in sell ? sell.error : !buy.side && !sell.side ? 'market.inEmpty' : null
  const ready = itemId != null && !error

  const save = () => {
    if (!ready || !('side' in buy) || !('side' in sell)) return
    const now = Date.now()
    const reading = checkMarket(itemId, { at: new Date(now).toISOString(), buy: buy.side, sell: sell.side }, serverDay(now), now)
    if (!reading) return
    saveMarketReading(world, reading, now)
    publishMarketLater(world, [reading])
    setSaved(byId.get(itemId)?.name ?? String(itemId))
    setItemId(null)
    setFields({ buy: EMPTY, sell: EMPTY })
  }

  const today = serverDay(Date.now())
  const savedToday = mine.filter((r) => serverDay(Date.parse(r.at)) === today).sort((a, b) => b.at.localeCompare(a.at))

  const sideBlock = (side: Side) => (
    <Group label={t(side === 'buy' ? 'market.buy' : 'market.sell')}>
      <Grid cols={2} min={2}>
        {FIELD_KEYS.map((key, i) => (
          <label key={key} className="field">
            <span className="field-label">{t(key)}</span>
            <input
              className="input"
              inputMode="numeric"
              autoComplete="off"
              value={fields[side][i]}
              disabled={itemId == null}
              onChange={(e) => set(side, i, e.target.value)}
            />
          </label>
        ))}
      </Grid>
    </Group>
  )

  return (
    <GameInputDialog
      open
      onClose={onClose}
      source={t('market.inSource', { world })}
      how={t('market.inHow')}
      help={
        <>
          <p>{t('market.inHelp')}</p>
          <p>{t(share ? 'market.inShare' : 'market.inKept')}</p>
        </>
      }
      body={
        <div className="stack gap-4">
          <label className="field field-md">
            <span className="field-label">{t('market.item')}</span>
            <select className="select" value={itemId ?? ''} onChange={(e) => pick(e.target.value ? Number(e.target.value) : null)}>
              <option value="">{t('market.inPick')}</option>
              {valuables.length > 0 && (
                <optgroup label={t('market.valuables')}>
                  {valuables.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {materials.length > 0 && (
                <optgroup label={t('market.materials')}>
                  {materials.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          <Grid cols={2}>
            {sideBlock('buy')}
            {sideBlock('sell')}
          </Grid>
          {itemId != null && error && error !== 'market.inEmpty' && <p className="field-hint">{t(error)}</p>}
          {savedToday.length > 0 && (
            <Group label={t('market.inToday', { n: savedToday.length })}>
              <Grid as="ul" cols={2} className="small">
                {savedToday.map((r) => (
                  <li key={r.item}>
                    <button type="button" className="linkish" onClick={() => pick(r.item)}>
                      {byId.get(r.item)?.name ?? r.item}
                    </button>{' '}
                    <span className="muted">{summary(r, t)}</span>
                  </li>
                ))}
              </Grid>
            </Group>
          )}
        </div>
      }
      actions={saved && <span className="muted small">{t('market.inSaved', { item: saved })}</span>}
      apply={{
        label: t(share ? 'market.inSaveShare' : 'market.inSave'),
        disabled: !ready,
        onClick: save,
      }}
    />
  )
}

function summary(r: MarketReading, t: ReturnType<typeof useT>): string {
  const side = (s: MarketSideReading | null) => (s ? fmt(s[2]) : '—')
  return `${t('market.buyNote')} ${side(r.buy)} · ${t('market.sellNote')} ${side(r.sell)}`
}
