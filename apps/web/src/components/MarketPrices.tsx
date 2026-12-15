/**
 * The Market tool: what Tibia Coins, the tokens, the forge's materials and every imbuement material
 * trade for on a world's Market, averaged over the last 30 days. Each item shows the newest of three
 * readings (`pickPrice` in `lib/market.ts`): the player's own (typed in from the game,
 * `MarketInput.tsx`), other players' (their day posts, `useSharedMarket`) and TibiaMarket's
 * (`data/market.ts`). Every price says how old it is and where it's from; one older than a week is
 * dimmed.
 *
 * A sortable list, as everywhere else on the site.
 */
import { useMemo } from 'react'
import { TIBIAMARKET_SITE } from '@tibiagram/tibiamarket'
import type { MarketFileItem } from '@tibiagram/shared/siteData'
import { useActiveWorld } from '../data/characters'
import { LIST_SCOPE, useMarketFile } from '../data/market'
import { useMarketPrices } from '../data/marketPrices'
import { ageText, goldShort, isStale, type ShownPrice } from '../lib/market'
import { MarketInputButton } from './MarketInput'
import { SharedStampLabel } from './NostrAuthor'
import { ListBar } from './ListControls'
import { useListView } from './useListView'
import { Grid, Stat } from './ds'
import { InfoTip } from './InfoTip'
import { fmt, locale, tr, useT } from '../i18n'
import { ItemSlot } from './ItemSlot'

type Row = { item: MarketFileItem; value: ShownPrice | null }
type Sort = 'name' | 'sell' | 'buy' | 'trades'

const trades = (v: ShownPrice | null) => (v ? v.buy.count + v.sell.count : 0)
const byName = (a: Row, b: Row) => a.item.name.localeCompare(b.item.name)
/** Rows without a price sort after the rest whichever way the list runs. */
const priceLast = { when: (r: Row) => r.value == null, compare: byName }

/** The site's world (`useActiveWorld`: the selected character's, else the one picked for the site). */
export function MarketPrices() {
  const t = useT()
  const { file, failed: fileFailed } = useMarketFile()
  const world = useActiveWorld()
  const { prices, market, shared } = useMarketPrices(world, file)
  const now = Date.now()
  const loc = locale()

  const rows = useMemo<Row[]>(() => (file?.items ?? []).map((item) => ({ item, value: prices.get(item.id) ?? null })), [file, prices])
  const valuables = rows.filter((r) => r.item.group === 'valuable')
  const materials = useMemo(() => rows.filter((r) => r.item.group === 'imbuement'), [rows])
  const imbuementTypes = useMemo(() => [...new Set(materials.flatMap((r) => r.item.imbuements ?? []))].sort(), [materials])

  const list = useListView<Row, Sort>(materials, {
    scope: LIST_SCOPE,
    sorts: {
      name: { label: t('market.sortName'), dir: 'asc', compare: byName },
      sell: {
        label: t('market.sortSell'),
        dir: 'desc',
        compare: (a, b) => (a.value?.sell.avg ?? 0) - (b.value?.sell.avg ?? 0),
        last: priceLast,
      },
      buy: {
        label: t('market.sortBuy'),
        dir: 'desc',
        compare: (a, b) => (a.value?.buy.avg ?? 0) - (b.value?.buy.avg ?? 0),
        last: priceLast,
      },
      trades: {
        label: t('market.sortTrades'),
        dir: 'desc',
        compare: (a, b) => trades(a.value) - trades(b.value),
        last: priceLast,
      },
    },
    defaultSort: 'name',
    primary: 4,
    tieBreak: byName,
    search: (r) => [r.item.name, ...(r.item.imbuements ?? [])],
    filters: {
      imbuement: {
        kind: 'choice',
        label: t('market.imbuement'),
        options: imbuementTypes.map((x) => ({ value: x, label: x })),
        match: (r, v) => !!r.item.imbuements?.includes(v),
      },
    },
  })

  if (fileFailed) return <p className="muted">{t('market.failedFile')}</p>
  if (!file) return <p className="muted">{t('common.loading')}</p>

  const gold = (n: number | null | undefined) => (n == null ? <span className="muted">—</span> : <span title={`${fmt(n)} gp`}>{goldShort(n, loc)}</span>)
  const age = (v: ShownPrice | null) => {
    if (!v) return <span className="muted">—</span>
    const stale = isStale(v.at, now)
    return (
      <span className={stale ? 'muted' : undefined} title={stale ? t('market.stale') : new Date(v.at).toLocaleString(loc)}>
        {ageText(v.at, now, loc)}
      </span>
    )
  }
  const from = (v: ShownPrice | null) => {
    if (!v) return null
    if (v.source === 'mine') return <span className="muted">{t('market.fromMine')}</span>
    if (v.source === 'tibiamarket') return <span className="muted">TibiaMarket</span>
    return (
      <>
        {v.by && <SharedStampLabel stamp={v.by} />}
        {!!v.others && <span className="muted"> {t('market.fromOthers', { n: v.others })}</span>}
      </>
    )
  }

  return (
    <section className="card card-pad stack gap-3 market-prices">
      <p className="muted small">
        {t('market.intro')} <InfoTip>{t('market.introHelp')}</InfoTip>
      </p>
      <div className="row gap-2 wrap">
        {market.loading && <span className="muted small">{t('market.loading')}</span>}
        {market.failed && <span className="muted small">{market.values ? t('market.failedKept') : t('market.failed')}</span>}
        {market.untracked && <span className="muted small">{t('market.untracked')}</span>}
        <span className="grow" />
        <MarketInputButton world={world} items={file.items} />
      </div>
      {!shared && <p className="muted small">{t('market.sharedOff')}</p>}

      <h3>{t('market.valuables')}</h3>
      <Grid cols={3} min={2}>
        {valuables.map(({ item, value }) => (
          <Stat
            key={item.id}
            label={item.name}
            value={gold(value?.sell.avg)}
            className={value && isStale(value.at, now) ? 'muted' : undefined}
            note={
              value ? (
                <>
                  {t('market.buyNote')} {gold(value.buy.avg)} · {age(value)} · {from(value)}
                </>
              ) : market.values ? (
                t('market.noValue')
              ) : null
            }
          />
        ))}
      </Grid>

      <h3>{t('market.materials')}</h3>
      <ListBar
        list={list}
        search={{
          label: t('market.search', { n: materials.length }),
          placeholder: t('market.search', { n: materials.length }),
        }}
        count={(n) => t('market.itemsN', { n })}
      />
      <table className="boost-table market-table">
        <thead>
          <tr>
            <th>{t('market.item')}</th>
            <th className="num" title={t('market.buyHelp')}>
              {t('market.buy')}
            </th>
            <th className="num" title={t('market.sellHelp')}>
              {t('market.sell')}
            </th>
            <th className="num">{t('market.trades')}</th>
            <th>{t('market.read')}</th>
          </tr>
        </thead>
        <tbody>
          {list.items.map(({ item, value }) => (
            <tr key={item.id} className={value && isStale(value.at, now) ? 'muted' : undefined}>
              <td>
                <div className="item-cell">
                  <ItemSlot name={item.name} id={item.id} size={34} />
                  <div>
                    <b>{item.name}</b>
                    {item.imbuements && <div className="muted small">{item.imbuements.join(', ')}</div>}
                  </div>
                </div>
              </td>
              <td className="num">{gold(value?.buy.avg)}</td>
              <td className="num">{gold(value?.sell.avg)}</td>
              <td className="num">{value ? fmt(trades(value)) : <span className="muted">—</span>}</td>
              <td className="small">
                {age(value)}
                {value && <div className="small">{from(value)}</div>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!list.items.length && <p className="muted small">{t('filter.nothingMatches')}</p>}
      <p className="muted small">
        {tr('market.sources', {
          link: (
            <a href={TIBIAMARKET_SITE} target="_blank" rel="noreferrer">
              TibiaMarket
            </a>
          ),
        })}
      </p>
    </section>
  )
}
