import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CharacterCard, CharacterSummary, RareTile } from '../components/CharacterBits'
import { EntryDetailsProvider } from '../components/OpenEntry'
import { CharacterLink } from '../components/OpenCharacter'
import { Radar, type RadarShares } from '../components/Completion'
import { Grid, Page, PageHeader, Section, Stat, Tiles } from '../components/ds'
import { IconArrowRight, IconPlus, IconSearch } from '../components/icons'
import { UpdateDigestList } from '../components/UpdateDigest'
import { holderPct, type AnyEntry, type Catalog, type Metric } from '../data/catalog'
import type { Character } from '../data/characters'
import { useCatalogState } from '../data/CatalogProvider'
import { ObserverPromo } from '../observer/ObserverPromo'
import { BriefToday, useBriefCharacter, useBriefCharacters } from './Brief'
import { formatCompletion, maxParts, PART_LABEL, PART_UNIT, PARTS, type PartKey } from '../lib/completion'
import type { Owned } from '../lib/insights'
import { fmt, labels, tr, useT } from '../i18n'

/** The landing page. A returning player's own characters come first; the rest is the same for everyone. */
export function HomePage() {
  return <Welcome />
}

const PART_BLURB: Record<PartKey, string> = labels({
  charm: 'blurb.charm',
  boss: 'blurb.boss',
  achievements: 'blurb.achievements',
  titles: 'blurb.titles',
  quests: 'blurb.quests',
  outfits: 'blurb.outfits',
  mounts: 'blurb.mounts',
  animus: 'blurb.animus',
  echo: 'blurb.echo',
})

/**
 * The average Char Bazaar character, category by category: what the landing page draws in place
 * of a character. Always all categories: a player's own choice of what counts is for their
 * characters (and so are quest resets). Null when the data file has no average.
 */
function useBazaarAverage(catalog: Catalog | null) {
  return useMemo(() => {
    const avg = catalog?.scoreAverage
    if (!catalog || !avg?.n) return null
    // A category the data doesn't average (Echo Wardens in older catalogs) shows as "–".
    const shares = Object.fromEntries(PARTS.map((k) => [k, avg.shares[k] ?? null])) as RadarShares
    // Each category to a whole percent, then the average of those, as a character's score is shown.
    const pcts = PARTS.flatMap((k) => (shares[k] == null ? [] : [Math.round(shares[k] * 100)]))
    const ratio = Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) / 100
    return { share: shares, shares, ratio, size: avg.n, max: maxParts(catalog) }
  }, [catalog])
}

/** How many of your characters the landing page shows under the leading one (a row) before pointing at the account page. */
const HOME_CHARACTERS = 3

function Welcome() {
  const navigate = useNavigate()
  const { catalog } = useCatalogState()
  const [name, setName] = useState('')
  const t = useT()
  const avg = useBazaarAverage(catalog)
  const max = catalog ? (avg?.max ?? maxParts(catalog)) : null
  // Your own characters, most recently updated first: the way back into their lists.
  const mine = useBriefCharacters()
  // The one you last opened (its page or Today) leads, with its day beside it; else the newest.
  const selected = useBriefCharacter()
  const lead = selected ?? mine[0]
  const rest = mine.filter((c) => c !== lead)

  function submit(e: FormEvent) {
    e.preventDefault()
    navigate(name.trim() ? `/add?name=${encodeURIComponent(name.trim())}` : '/add')
  }

  const showcase = useMemo(() => {
    if (!catalog) return []
    const pick = (metric: Metric, n: number): Owned[] =>
      (catalog[metric] as AnyEntry[])
        .map((entry) => ({ metric, entry, pct: holderPct(catalog, metric, entry) }))
        .filter((x) => x.pct != null && x.pct > 0)
        .sort((a, b) => a.pct! - b.pct!)
        .slice(0, n)
    return [...pick('achievement', 3), ...pick('bosstiary', 3), ...pick('bestiary', 3)]
  }, [catalog])

  return (
    <Page>
      <PageHeader title={t('home.title')} sub={<>{t('home.howLine')} <Link to="/about">{t('nav.about')}</Link></>} />

      {mine.length > 0 && (
        <Section
          title={t('home.yours')}
          actions={
            <>
              {rest.length > HOME_CHARACTERS && (
                <Link to="/account" className="btn btn-sm btn-ghost">
                  {t('home.allYours', { n: mine.length })} <IconArrowRight />
                </Link>
              )}
              <Link to="/add" className="btn btn-sm btn-ghost">
                <IconPlus /> {t('acct.addCharacter')}
              </Link>
            </>
          }
        >
          {lead && <HomeCharacter catalog={catalog} character={lead} />}
          {rest.length > 0 && (
            <Grid cols={3}>
              {rest.slice(0, HOME_CHARACTERS).map((c) => (
                <CharacterCard key={c.id} catalog={catalog} character={c} />
              ))}
            </Grid>
          )}
        </Section>
      )}

      <section className="card completion" aria-label={t('home.howComplete')}>
        <div className="completion-main">
          {avg ? (
            <Radar shares={avg.shares} size={248} labels title={t('home.avgChar')} />
          ) : (
            <div className="skeleton home-radar-skeleton" aria-hidden />
          )}
          <div className="completion-score">
            <span className="eyebrow">{t('home.avg')}</span>
            <div className="completion-pct">{avg ? formatCompletion(avg.ratio) : '–'}</div>
            <div className="completion-sub">
              {avg ? (
                tr('home.avgSub', { n: <b>{fmt(avg.size)}</b> })
              ) : (
                t('home.intro')
              )}
            </div>
            <form className="finder home-finder" onSubmit={submit} role="search">
              <label className="sr-only" htmlFor="finder-name">
                {t('home.charName')}
              </label>
              <input
                id="finder-name"
                className="input"
                placeholder={t('home.yourName')}
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
                // A returning player is here for their characters above, not the form.
                autoFocus={mine.length === 0}
              />
              <button type="submit" className="btn btn-primary btn-lg">
                <IconSearch /> <span className="hide-mobile">{t('home.find')}</span>
              </button>
            </form>
            <div className="completion-sub muted small">{t('home.stored')}</div>
          </div>
        </div>

        {max && (
          <Grid cols={3} min={2} className="completion-parts" aria-label={t('tabs.categories')}>
            {PARTS.map((k) => {
              const f = avg?.share[k]
              return (
                <Stat
                  key={k}
                  label={PART_LABEL[k]}
                  value={f != null ? `${fmt(Math.floor(f * 1000) / 10)}%` : '–'}
                  meter={f ?? 0}
                  note={
                    <>
                      <b className="num">
                        {fmt(max[k])} {PART_UNIT[k]}
                      </b>{' '}
                      · {PART_BLURB[k]}
                    </>
                  }
                />
              )
            })}
          </Grid>
        )}
        <p className="completion-formula">
          {t('home.scoreNote')} <Link to="/about">{t('layout.howScore')}</Link>
        </p>
      </section>

      <ObserverPromo />

      {catalog?.updates.length ? <UpdateDigestList catalog={catalog} /> : null}

      {catalog && showcase.length > 0 && (
        <EntryDetailsProvider catalog={catalog} character={lead}>
          <Section
            title={t('home.rarest')}
            actions={
              <Link to="/bestiary" className="btn btn-sm btn-ghost">
                {t('home.exploreAll')} <IconArrowRight />
              </Link>
            }
          >
            <Tiles>
              {showcase.map((item) => (
                <RareTile key={`${item.metric}:${item.entry.key}`} item={item} />
              ))}
            </Tiles>
          </Section>
        </EntryDetailsProvider>
      )}
    </Page>
  )
}

/** Your leading character on the landing page: its card and, beside it, its day (see `BriefToday`). */
function HomeCharacter({ catalog, character }: { catalog: Catalog | null; character: Character }) {
  return (
    <div className="card home-char">
      <CharacterLink id={character.id} className="char-card home-char-main">
        <CharacterSummary catalog={catalog} character={character} />
      </CharacterLink>
      {catalog && <BriefToday catalog={catalog} character={character} />}
    </div>
  )
}
