import { useNavigate } from "react-router-dom";
import { EntryDetailsProvider } from "../components/OpenEntry";
import { CategoryPanel } from "../components/CategoryPanel";
import { MonsterExtraPanel } from "../components/MonsterExtraPanel";
import { AXIS_TABS, PART_METRIC, PartTabs } from "../components/PartTabs";
import { Page, PageHeader } from "../components/ds";
import { TitlesPanel } from "../components/TitlesPanel";
import { TierKey } from "../components/ui";
import { useCatalogState } from "../data/CatalogProvider";
import { useActiveCharacter } from "../data/characters";
import { PART_LABEL, type PartKey } from "../lib/completion";
import { axisOfPart, partHref } from "../lib/siteNav";
import { TIER_MAX_PCT } from "../lib/rarity";
import { PageSkeleton } from "./Character";
import { fmt, fmtDate, tr, useT } from '../i18n'

/**
 * A category with no character selected: every entry, by how rare it is among Char Bazaar
 * characters. With a character, the category page is the character's (`pages/Character.tsx`).
 */
export function ExploreCategory({ part }: { part: PartKey }) {
  const { catalog } = useCatalogState();
  const character = useActiveCharacter() ?? undefined;
  const navigate = useNavigate();
  const metric = PART_METRIC[part];
  const charId = character?.id ?? "";
  const t = useT();
  const siblings = AXIS_TABS[axisOfPart(part)];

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
          title={PART_LABEL[part]}
          sub={t("explore.sub", { from: day(catalog.window.from), to: day(catalog.window.to) })}
          meta={
            <>
              <span>{tr("explore.sold", { n: <b>{fmt(catalog.characters)}</b> })}</span>
              <span>{tr("explore.worlds", { n: <b>{catalog.worlds.length}</b> })}</span>
              <span>{t("explore.updated", { date: day(catalog.generatedAt.slice(0, 10)) })}</span>
            </>
          }
        />

        <div className="stack gap-4">
        {siblings.length > 1 && (
          <PartTabs
            catalog={catalog}
            tabs={siblings}
            className="lg:hidden"
            selected={part}
            onSelect={(k) => navigate(partHref(k))}
          />
        )}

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
