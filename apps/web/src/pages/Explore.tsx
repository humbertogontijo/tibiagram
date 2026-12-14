import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { EntryDetailsProvider } from "../components/OpenEntry";
import { CategoryPanel } from "../components/CategoryPanel";
import { MonsterExtraPanel } from "../components/MonsterExtraPanel";
import {
  PART_METRIC,
  parsePart,
  partSize,
  partSlug,
  PartTabs,
} from "../components/PartTabs";
import { Page, PageHeader } from "../components/ds";
import { TitlesPanel } from "../components/TitlesPanel";
import { TierKey } from "../components/ui";
import { useCatalogState } from "../data/CatalogProvider";
import { useActiveCharacter } from "../data/characters";
import { useStoredChoice } from "../data/prefs";
import { PARTS, type PartKey } from "../lib/completion";
import { TIER_MAX_PCT } from "../lib/rarity";
import { PageSkeleton } from "./Character";
import { fmt, fmtDate, tr, useT } from '../i18n'

export function ExplorePage() {
  const { catalog } = useCatalogState();
  const character = useActiveCharacter() ?? undefined;
  const [params, setParams] = useSearchParams();
  const [lastTab, setLastTab] = useStoredChoice<PartKey>("tibia100.explore.tab", PARTS, "achievements");
  const rawCat = params.get("cat");
  const part = parsePart(rawCat, lastTab);
  const metric = PART_METRIC[part];
  const charId = character?.id ?? "";
  const t = useT();

  const set = (k: string, v: string) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p, { replace: true });
  };
  // A category the page doesn't know (a typo, an old name) is shown as the one opened instead.
  useEffect(() => {
    if (rawCat == null || rawCat === partSlug(part)) return;
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.set("cat", partSlug(part));
        return next;
      },
      { replace: true },
    );
  }, [rawCat, part, setParams]);

  if (!catalog) return <PageSkeleton />;

  const day = (d: string | null) =>
    d
      ? fmtDate(`${d}T12:00:00Z`, {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : "?";

  return (
    <EntryDetailsProvider catalog={catalog} character={character}>
      <Page>
        <PageHeader
          title={t("explore.title")}
          sub={t("explore.sub", { from: day(catalog.window.from), to: day(catalog.window.to) })}
          meta={
            <>
              <span>{tr("explore.sold", { n: <b>{fmt(catalog.characters)}</b> })}</span>
              <span>{tr("explore.worlds", { n: <b>{catalog.worlds.length}</b> })}</span>
              <span>{tr("explore.tracked", { n: <b>{fmt(PARTS.reduce((n, k) => n + partSize(catalog, k), 0))}</b> })}</span>
              <span>{t("explore.updated", { date: day(catalog.generatedAt.slice(0, 10)) })}</span>
            </>
          }
        />

        <div className="stack gap-16">
        <PartTabs
          catalog={catalog}
          tabs={PARTS}
          selected={part}
          onSelect={(k) => {
            setLastTab(k);
            set("cat", partSlug(k));
          }}
        />

          {metric ? (
            <CategoryPanel
              key={`${metric}:${charId}`}
              catalog={catalog}
              metric={metric}
              character={character}
              explore
            />
          ) : part === "echo" || part === "animus" ? (
            <MonsterExtraPanel
              key={`${part}:${charId}`}
              catalog={catalog}
              kind={part}
              character={character}
              explore
            />
          ) : (
            <TitlesPanel
              key={`${part}:${charId}`}
              catalog={catalog}
              character={character}
            />
          )}
        </div>

        <details className="method">
          <summary>{t("explore.how")}</summary>
          <ul>
            <li>{t("explore.m1")}</li>
            <li>
              {tr("explore.m2", {
                mythic: <TierKey tier="mythic" />,
                legendary: <TierKey tier="legendary" />,
                epic: <TierKey tier="epic" />,
                rare: <TierKey tier="rare" />,
                uncommon: <TierKey tier="uncommon" />,
                common: <TierKey tier="common" />,
                pLegendary: `${fmt(TIER_MAX_PCT.legendary)}%`,
                pEpic: `${fmt(TIER_MAX_PCT.epic)}%`,
                pRare: `${fmt(TIER_MAX_PCT.rare)}%`,
                pUncommon: `${fmt(TIER_MAX_PCT.uncommon)}%`,
              })}
            </li>
            <li>{t("explore.m3")}</li>
            <li>{t("explore.m4")}</li>
            <li>{t("explore.m5")}</li>
            <li>{t("explore.m6")}</li>
            <li>{t("explore.m7")}</li>
          </ul>
        </details>
      </Page>
    </EntryDetailsProvider>
  );
}
