/**
 * The imbuement costs tool: what each imbuement tier costs at a shrine on a world, the gold fee plus
 * its materials at the Market's prices (`data/marketPrices.ts`: the player's readings, shared ones or
 * TibiaMarket's, whichever is newest), and for Strike, Vampirism and Void the same materials from
 * Yana for Gold Tokens, the cheaper way marked (`lib/imbuements.ts`). A material is bought at its
 * sell offers average (what buying costs), else its buy offers average.
 *
 * On top, the client's imbuing window for one imbuement (`imbuing/ImbuingWindow.tsx`); below, all of
 * them in a sortable list, as everywhere else on the site, a row opening it in the window. The world
 * is the site's (`useActiveWorld`).
 */
import { useMemo, useState } from 'react'
import type { MarketImbuement } from '@tibiagram/shared/siteData'
import { useActiveWorld } from '../data/characters'
import { useMarketFile } from '../data/market'
import { useMarketPrices } from '../data/marketPrices'
import { imbuementCost, type ImbuementCost, type UnitPrice } from '../lib/imbuements'
import { ageText, goldShort, isStale, type ShownPrice } from '../lib/market'
import { InfoTip } from './InfoTip'
import { ListBar } from './ListControls'
import { MarketInputButton } from './MarketInput'
import { useListView } from './useListView'
import { ImbuingWindow } from './imbuing/ImbuingWindow'
import { ClientPanel } from './ClientPanel'
import { fmt, locale, useT } from '../i18n'

type Row = { imb: MarketImbuement; cost: ImbuementCost }
type Sort = 'name' | 'total' | 'fee'

const TIER_ORDER = { Basic: 0, Intricate: 1, Powerful: 2 } as const
const byName = (a: Row, b: Row) => a.imb.type.localeCompare(b.imb.type) || TIER_ORDER[a.imb.tier] - TIER_ORDER[b.imb.tier]
const unpricedLast = { when: (r: Row) => r.cost.total == null, compare: byName }

/** What one costs to buy: the sell offers average, else the buy offers average. */
export function unitPrice(p: ShownPrice | undefined): UnitPrice | null {
  const gold = p?.sell.avg ?? p?.buy.avg
  return p && gold != null ? { gold, at: p.at } : null
}

export function ImbuementCosts() {
  const t = useT()
  const { file, failed: fileFailed } = useMarketFile()
  const world = useActiveWorld()
  const { prices, market } = useMarketPrices(world, file)
  const now = Date.now()
  const loc = locale()

  const nameOf = useMemo(() => new Map((file?.items ?? []).map((i) => [i.id, i.name])), [file])
  const goldTokenId = useMemo(() => file?.items.find((i) => i.name === 'Gold Token')?.id ?? null, [file])
  const rows = useMemo<Row[]>(
    () => (file?.imbuements ?? []).map((imb) => ({ imb, cost: imbuementCost(imb, (id) => unitPrice(prices.get(id)), goldTokenId) })),
    [file, prices, goldTokenId],
  )
  const slots = useMemo(() => [...new Set(rows.flatMap((r) => r.imb.slots))].sort(), [rows])
  const [chosen, setChosen] = useState('Powerful Vampirism')
  const [slot, setSlot] = useState('')
  const selected = rows.find((r) => r.imb.name === chosen) ?? rows[0] ?? null
  const open = (name: string) => {
    setChosen(name)
    const r = rows.find((x) => x.imb.name === name)
    if (r && slot && !r.imb.slots.includes(slot)) setSlot('')
  }

  const list = useListView<Row, Sort>(rows, {
    scope: 'tools.imbuements',
    sorts: {
      name: { label: t('imb.sortName'), dir: 'asc', compare: byName },
      total: { label: t('imb.sortTotal'), dir: 'asc', compare: (a, b) => (a.cost.total ?? 0) - (b.cost.total ?? 0), last: unpricedLast },
      fee: { label: t('imb.sortFee'), dir: 'asc', compare: (a, b) => a.cost.fee - b.cost.fee },
    },
    defaultSort: 'name',
    primary: 3,
    tieBreak: byName,
    search: (r) => [r.imb.name, r.imb.category, ...r.imb.slots, ...r.imb.materials.map(([id]) => nameOf.get(id) ?? '')],
    filters: {
      tier: {
        kind: 'choice',
        label: t('imb.tier'),
        options: (['Basic', 'Intricate', 'Powerful'] as const).map((x) => ({ value: x, label: x })),
        match: (r, v) => r.imb.tier === v,
      },
      slot: {
        kind: 'choice',
        label: t('imb.slot'),
        options: slots.map((x) => ({ value: x, label: x })),
        match: (r, v) => r.imb.slots.includes(v),
      },
      tokens: { kind: 'check', label: t('imb.tokensOnly'), match: (r) => r.cost.tokens != null },
    },
  })

  if (fileFailed) return <p className="muted">{t('market.failedFile')}</p>
  if (!file) return <p className="muted">{t('common.loading')}</p>

  const gold = (n: number | null | undefined) => (n == null ? <span className="muted">—</span> : <span title={`${fmt(n)} gp`}>{goldShort(n, loc)}</span>)
  const oldest = (at: number | null) =>
    at == null ? null : (
      <div className={isStale(at, now) ? 'muted small' : 'small'} title={isStale(at, now) ? t('market.stale') : undefined}>
        {t('imb.pricesAge', { age: ageText(at, now, loc) })}
      </div>
    )
  /** The cheaper way in bold, the dearer one dimmed. */
  const way = (n: number | null, side: 'market' | 'tokens', cheaper: ImbuementCost['cheaper']) =>
    cheaper == null ? gold(n) : cheaper === side ? <b title={t('imb.cheaper')}>{gold(n)}</b> : <span className="muted">{gold(n)}</span>

  return (
    <div className="stack gap-3">
      <p className="muted small">
        {t('imb.intro')} <InfoTip>{t('imb.introHelp')}</InfoTip>
      </p>
      <ImbuingWindow
        rows={rows}
        selected={selected}
        onSelect={open}
        slot={slot}
        onSlot={(s) => {
          setSlot(s)
          // Keep the tier; take the first imbuement there that goes on it.
          if (s && selected && !selected.imb.slots.includes(s)) {
            const next = rows.find((r) => r.imb.tier === selected.imb.tier && r.imb.slots.includes(s))
            if (next) setChosen(next.imb.name)
          }
        }}
        nameOf={nameOf}
        priceOf={(id) => unitPrice(prices.get(id))}
        toolbar={
          <>
            {market.loading && <span className="muted small">{t('market.loading')}</span>}
            {market.untracked && <span className="muted small">{t('market.untracked')}</span>}
            <MarketInputButton world={world} items={file.items} />
          </>
        }
      />
    <ClientPanel title={t('imb.win.all')}>
      <ListBar
        list={list}
        search={{ label: t('imb.search', { n: rows.length }), placeholder: t('imb.search', { n: rows.length }) }}
        count={(n) => t('imb.countN', { n })}
      />
      <table className="boost-table">
        <thead>
          <tr>
            <th>{t('imb.imbuement')}</th>
            <th className="num" title={t('imb.materialsHelp')}>
              {t('imb.materials')}
            </th>
            <th className="num" title={t('imb.tokensHelp')}>
              {t('imb.tokens')}
            </th>
            <th className="num">{t('imb.fee')}</th>
            <th className="num">{t('imb.total')}</th>
          </tr>
        </thead>
        <tbody>
          {list.items.map(({ imb, cost }) => (
            <tr key={imb.name} className={imb.name === selected?.imb.name ? "imbuing-row-on" : undefined}>
              <td>
                <button type="button" className="imbuing-open" onClick={() => open(imb.name)} title={t('imb.win.show')}>
                  <b>{imb.name}</b>
                </button>
                <div className="muted small">
                  {imb.category}
                  {imb.effect.length > 0 && ` ${imb.effect.join(' / ')}`} · {imb.slots.join(', ')}
                </div>
                <div className="muted small">{imb.materials.map(([id, n]) => `${n}× ${nameOf.get(id) ?? id}`).join(', ')}</div>
              </td>
              <td className="num">
                {way(cost.market.gold, 'market', cost.cheaper)}
                {cost.market.missing.length > 0 && (
                  <div className="muted small">{t('imb.noPrice', { items: cost.market.missing.map((id) => nameOf.get(id) ?? id).join(', ') })}</div>
                )}
              </td>
              <td className="num">
                {cost.tokens ? (
                  <>
                    {way(cost.tokens.gold, 'tokens', cost.cheaper)}
                    <div className="muted small">{t('imb.tokenCount', { n: cost.tokens.count })}</div>
                  </>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
              <td className="num">{gold(cost.fee)}</td>
              <td className="num">
                <b>{gold(cost.total)}</b>
                {oldest(
                  cost.cheaper === 'tokens' ? cost.tokens!.oldest : cost.market.gold != null ? cost.market.oldest : (cost.tokens?.oldest ?? cost.market.oldest),
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.items.length && <p className="muted small">{t('filter.nothingMatches')}</p>}
      <p className="muted small">{t('imb.source')}</p>
    </ClientPanel>
    </div>
  )
}
