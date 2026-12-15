/**
 * The imbuing window, laid out like the client's: the item (here, what the imbuement goes on, with
 * the world whose Market prices it), the imbuement chosen by tier and icon with its description,
 * and the imbuing itself: the materials as the client's slots, each with its Market price, then the
 * imbue button with what it all costs (the shrine's fee plus the materials, or Yana's Gold Tokens
 * when they're cheaper).
 */
import type { ReactNode } from 'react'
import type { MarketImbuement } from '@tibiagram/shared/siteData'
import { imbuementIcon, type ImbuementCost, type UnitPrice } from '../../lib/imbuements'
import { ageText, goldShort, isStale } from '../../lib/market'
import { assetUrl } from '../../lib/paths'
import { fmt, locale, useT } from '../../i18n'
import { ClientPanel, ClientHelp } from '../ClientPanel'
import { ItemSprite } from '../ItemSprite'
import { ItemSlot } from '../ItemSlot'
import './imbuing.css'

export type ImbuingRow = { imb: MarketImbuement; cost: ImbuementCost }
export type Tier = MarketImbuement['tier']

export const TIERS: readonly Tier[] = ['Basic', 'Intricate', 'Powerful']
const image = (name: string) => assetUrl(`imbuing/${name}.png`)
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The item each kind shows (a TibiaWiki name the item atlas has), as the client shows the item imbued. */
const ITEM_OF: Record<string, string> = {
  armors: 'Magic Plate Armor',
  axes: 'War Axe',
  boots: 'Boots of Haste',
  bows: 'Bow',
  clubs: 'War Hammer',
  containers: 'Golden Backpack',
  crossbows: 'Arbalest',
  fists: 'Depth Claws',
  helmets: 'Steel Helmet',
  'helmets (druid)': 'Terra Hood',
  'helmets (sorcerer)': 'Magician Hat',
  rods: 'Snakebite Rod',
  shields: 'Dragon Shield',
  spellbooks: 'Spellbook of Enlightenment',
  swords: 'Fire Sword',
  wands: 'Wand of Vortex',
}

/** An imbuement's icon from the client's strip. */
export function ImbuementIcon({ imb, className }: { imb: Pick<MarketImbuement, 'type' | 'tier' | 'name'>; className?: string }) {
  return (
    <span
      className={`imbuing-icon${className ? ` ${className}` : ''}`}
      role="img"
      aria-label={imb.name}
      style={{ backgroundImage: `url(${image('imbuement-icons')})`, backgroundPositionX: `${-imbuementIcon(imb) * 64}px` }}
    />
  )
}

export function ImbuingWindow({
  rows,
  selected,
  onSelect,
  slot,
  onSlot,
  nameOf,
  priceOf,
  toolbar,
}: {
  rows: ImbuingRow[]
  selected: ImbuingRow | null
  onSelect: (name: string) => void
  /** What the imbuement goes on ('' for anything). */
  slot: string
  onSlot: (slot: string) => void
  nameOf: ReadonlyMap<number, string>
  priceOf: (id: number) => UnitPrice | null
  /** The world and the Market input, on the item frame's right. */
  toolbar: ReactNode
}) {
  const t = useT()
  const loc = locale()
  const now = Date.now()
  const slots = [...new Set(rows.flatMap((r) => r.imb.slots))].sort()
  const tier = selected?.imb.tier ?? 'Powerful'
  const fits = (r: ImbuingRow) => !slot || r.imb.slots.includes(slot)
  const grid = rows.filter((r) => r.imb.tier === tier && fits(r)).sort((a, b) => imbuementIcon(a.imb) - imbuementIcon(b.imb))

  /** The same imbuement at another tier, else the first there. */
  const pickTier = (next: Tier) => {
    const same = rows.find((r) => r.imb.tier === next && r.imb.type === selected?.imb.type && fits(r))
    const first = rows.filter((r) => r.imb.tier === next && fits(r)).sort((a, b) => imbuementIcon(a.imb) - imbuementIcon(b.imb))[0]
    const to = same ?? first
    if (to) onSelect(to.imb.name)
  }

  const gold = (n: number | null | undefined) => (n == null ? '—' : goldShort(n, loc))
  const cost = selected?.cost
  const viaTokens = cost?.cheaper === 'tokens'
  const oldest = cost ? (viaTokens ? cost.tokens!.oldest : cost.market.gold != null ? cost.market.oldest : (cost.tokens?.oldest ?? cost.market.oldest)) : null

  return (
    <div className="imbuing">
      <ClientPanel title={t('imb.win.item')} actions={<span className="imbuing-toolbar">{toolbar}</span>}>
        <div className="imbuing-item">
          <div className="imbuing-item-shown">
            <span className="imbuing-slot imbuing-slot-big">
              {slot && ITEM_OF[slot] ? <ItemSprite name={ITEM_OF[slot]!} className="imbuing-sprite" /> : <img src={image('imbuing-slot-empty')} alt="" className="imbuing-pixel" />}
            </span>
            <span className="imbuing-item-name">{slot ? capital(slot) : t('imb.win.anyItem')}</span>
          </div>
          <ul className="imbuing-kinds" role="group" aria-label={t('imb.slot')}>
            <li>
              <button type="button" className="imbuing-kind" aria-pressed={!slot} title={t('imb.win.anyItem')} onClick={() => onSlot('')}>
                <img src={image('imbuing-slot-empty')} alt={t('imb.win.anyItem')} className="imbuing-pixel imbuing-kind-any" />
              </button>
            </li>
            {slots.map((s) => (
              <li key={s}>
                <button type="button" className="imbuing-kind" aria-pressed={slot === s} title={capital(s)} onClick={() => onSlot(s)}>
                  {ITEM_OF[s] ? <ItemSprite name={ITEM_OF[s]!} /> : <span className="small">{capital(s).slice(0, 2)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      </ClientPanel>

      <ClientPanel title={t('imb.win.choose')}>
        <div className="imbuing-tiers" role="group" aria-label={t('imb.tier')}>
          {TIERS.map((x) => (
            <button key={x} type="button" className="btn btn-sm imbuing-tier" aria-pressed={x === tier} onClick={() => pickTier(x)}>
              <img src={image(`icon-imbuementlevel-${x.toLowerCase()}`)} alt="" className="imbuing-pixel" />
              {t(`imb.win.tier${x}` as 'imb.win.tierBasic')}
            </button>
          ))}
        </div>
        <ul className="imbuing-grid">
          {grid.map((r) => (
            <li key={r.imb.name}>
              <button type="button" className="imbuing-pick" aria-pressed={r.imb.name === selected?.imb.name} title={r.imb.name} onClick={() => onSelect(r.imb.name)}>
                <ImbuementIcon imb={r.imb} />
              </button>
            </li>
          ))}
        </ul>
        {selected && (
          <p className="imbuing-desc">
            <b>{selected.imb.name}</b>
            {` · ${selected.imb.category}`}
            {selected.imb.effect.length > 0 && ` ${selected.imb.effect.join(' / ')}`}
            <span className="muted">{` · ${t('imb.win.goesOn', { slots: selected.imb.slots.join(', ') })}`}</span>
          </p>
        )}
      </ClientPanel>

      <ClientPanel title={selected ? t('imb.win.imbue', { name: selected.imb.name }) : t('imb.win.imbueNone')} actions={<ClientHelp text={t('imb.introHelp')} />}>
        {selected && cost && (
          <>
            <div className="imbuing-action">
              <ul className="imbuing-materials">
                {selected.imb.materials.map(([id, count]) => {
                  const name = nameOf.get(id) ?? String(id)
                  const unit = priceOf(id)
                  return (
                    <li key={id} className="imbuing-material" title={unit ? `${name}: ${fmt(unit.gold)} gp × ${count}` : `${name}: ${t('imb.win.noPrice')}`}>
                      <span className="imbuing-slot">
                        <ItemSlot name={name} id={id} frame="none" spriteClassName="imbuing-sprite" />
                        <span className="imbuing-count">{count}</span>
                      </span>
                      <span className={`small imbuing-price${viaTokens ? ' muted' : ''}`}>{unit ? gold(unit.gold * count) : '—'}</span>
                    </li>
                  )
                })}
              </ul>
              <div className="imbuing-duration" title={t('imb.win.durationHelp')}>
                <span className="imbuing-duration-bar">
                  <span>{t('imb.win.duration')}</span>
                </span>
              </div>
              <img src={image('indicator-arrowright')} alt="" className="imbuing-pixel imbuing-arrow" />
              <div className="imbuing-imbue">
                <span className={`imbuing-imbue-btn${cost.total != null ? '' : ' off'}`}>
                  <img
                    src={image(cost.total != null ? 'imbuing-icon-imbue-active' : 'imbuing-icon-imbue-disabled')}
                    alt={t('imb.total')}
                    className="imbuing-pixel"
                  />
                </span>
                <strong className="imbuing-total" title={cost.total != null ? `${fmt(cost.total)} gp` : undefined}>
                  {gold(cost.total)}
                </strong>
              </div>
            </div>
            <dl className="imbuing-sum">
              <dt>{t('imb.fee')}</dt>
              <dd>{gold(cost.fee)}</dd>
              <dt>{t('imb.materials')}</dt>
              <dd className={viaTokens ? 'muted' : cost.cheaper === 'market' ? 'imbuing-cheaper' : undefined}>
                {gold(cost.market.gold)}
                {cost.market.missing.length > 0 && <span className="muted small"> {t('imb.noPrice', { items: cost.market.missing.map((m) => nameOf.get(m) ?? m).join(', ') })}</span>}
              </dd>
              {cost.tokens && (
                <>
                  <dt title={t('imb.tokensHelp')}>{t('imb.win.orTokens', { n: cost.tokens.count })}</dt>
                  <dd className={viaTokens ? 'imbuing-cheaper' : 'muted'}>{gold(cost.tokens.gold)}</dd>
                </>
              )}
            </dl>
            {oldest != null && (
              <p className={isStale(oldest, now) ? 'muted small imbuing-age' : 'small imbuing-age'} title={isStale(oldest, now) ? t('market.stale') : undefined}>
                {t('imb.pricesAge', { age: ageText(oldest, now, loc) })}
              </p>
            )}
          </>
        )}
      </ClientPanel>
    </div>
  )
}
