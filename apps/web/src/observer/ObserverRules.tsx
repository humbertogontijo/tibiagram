/**
 * The Observer rule editor: mini world changes, raids, bazaar, training and houses, and the
 * settings every rule shares, edited as a draft and saved together.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  EVENT_FIELDS,
  FORUM_FIELDS,
  NEWS_FIELDS,
  NOTIFICATION_SETTINGS,
  RAID_FIELDS,
  TRAINING_FIELDS,
  VOCATIONS,
  getResource,
  isManagedWorld,
  newBazaarRule,
  newHouseRule,
  newMwcRule,
  newRaidRule,
  newTrainingRule,
  normalizeUserSettings,
  ruleLimits,
  ruleNameProblem,
  type AreaWithSubareas,
  type BridgeSend,
  type CharacterData,
  type DynamicClientSettings,
  type ExploredAreaData,
  type HouseNotificationRule,
  type MiniWorldChange,
  type NotificationSettings,
  type ObserverState,
  type Skill,
  type UserSettings,
  type WatchStatus,
  type WorldData,
  type WorldTypeId,
} from '@tibiagram/tibia-observer'
import { IconAlert, IconCheck, IconPlus, IconTrash } from '../components/icons'
import { fmt, labels, t } from '../i18n'
import { ChipToggles, ErrorBanner, fieldLabel, message, titleCase, useLoad } from './observerUi'

const SETTING_LABEL: Record<NotificationSettings, string> = labels({
  none: 'obs.setOff',
  appNotifications: 'obs.setApp',
  appAndPushNotifications: 'obs.setPush',
})

type Refs = {
  worlds: WorldData[]
  mwc: MiniWorldChange[]
  areas: AreaWithSubareas[]
  explored: ExploredAreaData[]
  characters: CharacterData[]
  skills: Skill[]
  invalid: Set<string>
}

async function loadRefs(send: BridgeSend): Promise<Refs> {
  const settled = await Promise.allSettled([
    getResource(send, 'worlds'),
    getResource(send, 'mwcCatalog'),
    getResource(send, 'areas'),
    getResource(send, 'exploredAreas'),
    getResource(send, 'characters'),
    getResource(send, 'invalidRuleGuids'),
    getResource(send, 'skills'),
  ])
  const v = <T,>(i: number, fallback: T): T => (settled[i]!.status === 'fulfilled' ? ((settled[i] as PromiseFulfilledResult<T>).value ?? fallback) : fallback)
  return {
    worlds: [...v<WorldData[]>(0, [])].sort((a, b) => a.name.localeCompare(b.name)),
    mwc: [...v<MiniWorldChange[]>(1, [])].sort((a, b) => a.name.localeCompare(b.name)),
    areas: [...v<AreaWithSubareas[]>(2, [])].sort((a, b) => a.name.localeCompare(b.name)),
    explored: v<ExploredAreaData[]>(3, []),
    characters: v<CharacterData[]>(4, []),
    invalid: new Set(v<string[]>(5, [])),
    skills: v<Skill[]>(6, []),
  }
}

type Draft = UserSettings
const over = (min: number | undefined, max: number | undefined) => min != null && max != null && min > max
type SetDraft = (fn: (d: Draft) => Draft) => void

export function Rules({ send, state, onSaved }: { send: BridgeSend; state: ObserverState; onSaved: (s: ObserverState) => void }) {
  const saved = useMemo(() => normalizeUserSettings(state.settings), [state.settings])
  const [draft, setDraftState] = useState<Draft>(saved)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [ok, setOk] = useState(false)
  const refs = useLoad(() => loadRefs(send), [send])
  useEffect(() => setDraftState(saved), [saved])

  const setDraft: SetDraft = (fn) => {
    setOk(false)
    setDraftState(fn)
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const limits = state.limits
  const problems = [
    ...draft.miniWorldChangeNotificationRules.map((r) => ruleNameProblem(r.ruleName, limits)),
    ...draft.raidNotificationRules.map((r) => ruleNameProblem(r.ruleName, limits)),
    ...draft.characterBazaarNotificationRules.map((r) => ruleNameProblem(r.ruleName, limits)),
    ...draft.houseNotificationRules.map((r) => ruleNameProblem(r.ruleName, limits)),
    ...draft.characterBazaarNotificationRules.map((r) => (over(r.minLevel, r.maxLevel) || over(r.minSkillLevel, r.maxSkillLevel) ? t('obs.minOverMax') : null)),
    ...draft.houseNotificationRules.map((r) => (r.town && r.houseIds.length ? null : t('obs.pickHouses'))),
  ].filter(Boolean)

  const save = () => {
    setBusy(true)
    setError(null)
    send({ type: 'saveSettings', settings: draft }).then(
      (s) => {
        onSaved(s)
        setBusy(false)
        setOk(true)
      },
      (e: unknown) => {
        setError(message(e))
        setBusy(false)
      },
    )
  }

  const r = refs.data
  return (
    <div className="stack gap-4">
      {refs.error && <ErrorBanner error={refs.error} />}
      {r && r.invalid.size > 0 && (
        <div className="banner">
          <IconAlert />
          <span>{t('obs.invalidRules', { n: r.invalid.size })}</span>
        </div>
      )}
      {!r && refs.loading && <p className="muted">{t('obs.loadingRefs')}</p>}
      {r && (
        <>
          <MwcRules draft={draft} setDraft={setDraft} refs={r} limits={limits} watch={state.watch} />
          <RaidRules draft={draft} setDraft={setDraft} refs={r} limits={limits} watch={state.watch} />
          <BazaarRules draft={draft} setDraft={setDraft} refs={r} limits={limits} />
          <TrainingRules draft={draft} setDraft={setDraft} refs={r} limits={limits} />
          <HouseRules send={send} draft={draft} setDraft={setDraft} refs={r} limits={limits} watch={state.watch} />
          <GlobalRules draft={draft} setDraft={setDraft} />
        </>
      )}
      <div className={`obs-savebar${dirty ? ' dirty' : ''}`}>
        <span className="grow muted small">
          {problems.length ? problems[0] : dirty ? t('obs.unsaved') : ok ? t('obs.savedObs') : t('obs.storedOn')}
        </span>
        <button type="button" className="btn btn-sm btn-ghost" disabled={!dirty || busy} onClick={() => setDraftState(saved)}>
          {t('obs.discard')}
        </button>
        <button type="button" className="btn btn-sm btn-primary" disabled={!dirty || busy || problems.length > 0} onClick={save}>
          {busy ? (
            t('obs.saving')
          ) : ok && !dirty ? (
            <>
              <IconCheck /> {t('obs.saved')}
            </>
          ) : (
            t('common.save')
          )}
        </button>
      </div>
      <ErrorBanner error={error} />
    </div>
  )
}

type SectionProps = { draft: Draft; setDraft: SetDraft; refs: Refs; limits: DynamicClientSettings | null; watch?: WatchStatus }

function Section({
  title,
  count,
  max,
  hint,
  onAdd,
  addLabel,
  children,
}: {
  title: string
  count: number
  max?: number
  hint?: ReactNode
  onAdd?: () => void
  addLabel?: string
  children: ReactNode
}) {
  return (
    <details className="card obs-section" open={count > 0}>
      <summary>
        <span className="grow">
          <b>{title}</b>{' '}
          <span className="muted small">
            {count}
            {max != null ? ` ${t('obs.ofMax', { n: max })}` : ''}
          </span>
        </span>
      </summary>
      <div className="stack gap-3 obs-section-body">
        {hint && <p className="field-hint">{hint}</p>}
        {children}
        {onAdd && (
          <button type="button" className="btn btn-sm self-start" onClick={onAdd} disabled={max != null && count >= max}>
            <IconPlus /> {addLabel ?? t('obs.addRule')}
          </button>
        )}
      </div>
    </details>
  )
}

function SettingSelect({
  label,
  value,
  onChange,
  required,
}: {
  label: string
  value: NotificationSettings | undefined
  onChange: (v: NotificationSettings) => void
  /** Tibiagram relies on it: "Off" isn't offered. */
  required?: boolean
}) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select className="select" value={value ?? 'none'} onChange={(e) => onChange(e.target.value as NotificationSettings)}>
        {NOTIFICATION_SETTINGS.filter((s) => !required || s !== 'none' || value === 'none').map((s) => (
          <option key={s} value={s}>
            {SETTING_LABEL[s]}
          </option>
        ))}
      </select>
    </label>
  )
}

function WorldSelect({
  value,
  worlds,
  onChange,
  disabled,
}: {
  value: string | undefined
  worlds: WorldData[]
  onChange: (v: string) => void
  disabled?: boolean
}) {
  const names = worlds.map((w) => w.name)
  if (value && !names.includes(value)) names.unshift(value)
  return (
    <label className="field">
      <span className="field-label">{t('char.world')}</span>
      <select className="select" value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {names.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  )
}

function EnabledToggle({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="toggle self-end">
      <input type="checkbox" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{t('obs.enabled')}</span>
    </label>
  )
}

/** A number that may be left out ("Any"). */
function NumberField({ label, value, onChange }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        className="input num"
        type="number"
        min={1}
        step={1}
        value={value ?? ''}
        placeholder={t('filter.any')}
        onChange={(e) => onChange(e.target.value ? Math.max(1, Math.trunc(Number(e.target.value))) : undefined)}
      />
    </label>
  )
}

function RuleCard({
  name,
  onName,
  invalid,
  limits,
  onRemove,
  managed,
  children,
}: {
  name: string | undefined
  onName?: (v: string) => void
  invalid?: boolean
  limits: DynamicClientSettings | null
  onRemove: () => void
  /** Tibiagram keeps this rule: it can't be removed and only its name and push setting are editable. */
  managed?: boolean
  children: ReactNode
}) {
  const problem = onName ? ruleNameProblem(name, limits) : null
  return (
    <div className={`obs-rule stack gap-12${invalid ? ' invalid' : ''}`}>
      <div className="row gap-2">
        {onName ? (
          <label className="field grow">
            <span className="field-label">{t('obs.ruleName')}</span>
            <input className="input" value={name ?? ''} onChange={(e) => onName(e.target.value)} aria-invalid={!!problem} />
          </label>
        ) : (
          <b className="grow">{name}</b>
        )}
        {managed ? (
          <span className="chip self-end" title={t('obs.managedTitle')}>
            {t('obs.managed')}
          </span>
        ) : (
          <button type="button" className="btn btn-sm btn-ghost btn-icon self-end" onClick={onRemove} aria-label={t('obs.removeRule')}>
            <IconTrash />
          </button>
        )}
      </div>
      {problem && <p className="field-hint obs-problem">{problem}</p>}
      {invalid && <p className="field-hint obs-problem">{t('obs.invalid')}</p>}
      {children}
    </div>
  )
}

function replaceAt<T>(list: T[], i: number, patch: Partial<T>): T[] {
  return list.map((x, j) => (j === i ? { ...x, ...patch } : x))
}

function MwcRules({ draft, setDraft, refs, limits, watch }: SectionProps) {
  const rules = draft.miniWorldChangeNotificationRules
  const set = (fn: (l: typeof rules) => typeof rules) => setDraft((d) => ({ ...d, miniWorldChangeNotificationRules: fn(d.miniWorldChangeNotificationRules) }))
  const allIds = refs.mwc.map((m) => m.id)
  return (
    <Section
      title={t('world.mwc')}
      count={rules.length}
      max={ruleLimits(limits).mwc}
      hint={t('obs.mwcHint')}
      onAdd={() => set((l) => [...l, newMwcRule(refs.worlds[0]?.name ?? '', allIds)])}
    >
      {rules.map((rule, i) => {
        const managed = isManagedWorld(watch, 'mwc', rule.world)
        return (
          <RuleCard
            key={rule.ruleId}
            name={rule.ruleName}
            onName={(ruleName) => set((l) => replaceAt(l, i, { ruleName }))}
            invalid={refs.invalid.has(rule.ruleId)}
            limits={limits}
            managed={managed}
            onRemove={() => set((l) => l.filter((_, j) => j !== i))}
          >
            <div className="obs-grid">
              <WorldSelect value={rule.world} worlds={refs.worlds} disabled={managed} onChange={(world) => set((l) => replaceAt(l, i, { world }))} />
              <SettingSelect
                label={t('obs.notify')}
                value={rule.notifications}
                required={managed}
                onChange={(notifications) => set((l) => replaceAt(l, i, { notifications }))}
              />
              <EnabledToggle value={rule.isEnabled} disabled={managed} onChange={(isEnabled) => set((l) => replaceAt(l, i, { isEnabled }))} />
            </div>
            <div className="row gap-2">
              <span className="field-label grow">
                {t('obs.changes')}{' '}
                <span className="muted">{t('obs.nOfM', { n: rule.miniworldChanges.length, m: allIds.length })}</span>
              </span>
              {!managed && (
                <>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => set((l) => replaceAt(l, i, { miniworldChanges: allIds }))}>
                    {t('filter.all')}
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => set((l) => replaceAt(l, i, { miniworldChanges: [] }))}>
                    {t('obs.none')}
                  </button>
                </>
              )}
            </div>
            <ChipToggles
              items={refs.mwc.map((m) => ({ id: m.id, label: m.name }))}
              selected={rule.miniworldChanges}
              disabled={managed}
              onChange={(miniworldChanges) => set((l) => replaceAt(l, i, { miniworldChanges }))}
            />
          </RuleCard>
        )
      })}
    </Section>
  )
}

function RaidRules({ draft, setDraft, refs, limits, watch }: SectionProps) {
  const rules = draft.raidNotificationRules
  const set = (fn: (l: typeof rules) => typeof rules) => setDraft((d) => ({ ...d, raidNotificationRules: fn(d.raidNotificationRules) }))
  const exploredFor = (world: string | undefined) =>
    new Set(refs.explored.find((e) => e.world.toLowerCase() === (world ?? '').toLowerCase())?.exploredAreas.map((a) => a.areaId) ?? [])
  return (
    <Section
      title={t('world.raids')}
      count={rules.length}
      max={ruleLimits(limits).raid}
      hint={t('obs.raidHint')}
      onAdd={() => {
        const world = refs.worlds[0]?.name ?? ''
        set((l) => [...l, newRaidRule(world, [...exploredFor(world)])])
      }}
    >
      {rules.map((rule, i) => {
        const explored = exploredFor(rule.world)
        const managed = isManagedWorld(watch, 'raid', rule.world)
        return (
          <RuleCard
            key={rule.ruleId ?? i}
            name={rule.ruleName}
            onName={(ruleName) => set((l) => replaceAt(l, i, { ruleName }))}
            invalid={!!rule.ruleId && refs.invalid.has(rule.ruleId)}
            limits={limits}
            managed={managed}
            onRemove={() => set((l) => l.filter((_, j) => j !== i))}
          >
            <div className="obs-grid">
              <WorldSelect value={rule.world} worlds={refs.worlds} disabled={managed} onChange={(world) => set((l) => replaceAt(l, i, { world }))} />
              {RAID_FIELDS.map(([k]) => (
                <SettingSelect key={k} label={fieldLabel(k)} value={rule[k]} required={managed} onChange={(v) => set((l) => replaceAt(l, i, { [k]: v }))} />
              ))}
            </div>
            <div className="row gap-2">
              <span className="field-label grow">
                {t('obs.regions')}{' '}
                <span className="muted">{t('obs.regionsCount', { picked: rule.regionIds?.length ?? 0, explored: explored.size })}</span>
              </span>
              {!managed && (
                <>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => set((l) => replaceAt(l, i, { regionIds: [...explored] }))}>
                    {t('obs.allExplored')}
                  </button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => set((l) => replaceAt(l, i, { regionIds: [] }))}>
                    {t('obs.none')}
                  </button>
                </>
              )}
            </div>
            <ChipToggles
              items={refs.areas.map((a) => ({ id: a.areaId, label: a.name, title: a.subareas.map((s) => s.name).join(', ') || undefined }))}
              selected={rule.regionIds ?? []}
              dim={(id) => !explored.has(id)}
              disabled={managed}
              onChange={(regionIds) => set((l) => replaceAt(l, i, { regionIds }))}
            />
          </RuleCard>
        )
      })}
    </Section>
  )
}

const WORLD_TYPES: { id: WorldTypeId; label: string }[] = [
  { id: 'openPvP', label: 'Open PvP' },
  { id: 'optionalPvP', label: 'Optional PvP' },
  { id: 'hardcorePvP', label: 'Hardcore PvP' },
  { id: 'retroOpenPvP', label: 'Retro Open PvP' },
  { id: 'retroHardcorePvP', label: 'Retro Hardcore PvP' },
]

function BazaarRules({ draft, setDraft, refs, limits }: SectionProps) {
  const rules = draft.characterBazaarNotificationRules
  const set = (fn: (l: typeof rules) => typeof rules) =>
    setDraft((d) => ({ ...d, characterBazaarNotificationRules: fn(d.characterBazaarNotificationRules) }))
  return (
    <Section
      title={t('obs.catBazaar')}
      count={rules.length}
      max={ruleLimits(limits).bazaar}
      hint={t('obs.bazaarHint')}
      onAdd={() => set((l) => [...l, newBazaarRule()])}
    >
      {rules.map((rule, i) => (
        <RuleCard
          key={rule.ruleId ?? i}
          name={rule.ruleName}
          onName={(ruleName) => set((l) => replaceAt(l, i, { ruleName }))}
          invalid={!!rule.ruleId && refs.invalid.has(rule.ruleId)}
          limits={limits}
          onRemove={() => set((l) => l.filter((_, j) => j !== i))}
        >
          <div className="obs-grid">
            <SettingSelect
              label={t('obs.auctionStarted')}
              value={rule.characterAuctionStarted}
              onChange={(characterAuctionStarted) => set((l) => replaceAt(l, i, { characterAuctionStarted }))}
            />
            <EnabledToggle value={rule.isEnabled ?? true} onChange={(isEnabled) => set((l) => replaceAt(l, i, { isEnabled }))} />
            <NumberField label={t('obs.minLevel')} value={rule.minLevel} onChange={(minLevel) => set((l) => replaceAt(l, i, { minLevel }))} />
            <NumberField label={t('obs.maxLevel')} value={rule.maxLevel} onChange={(maxLevel) => set((l) => replaceAt(l, i, { maxLevel }))} />
            {(refs.skills.length > 0 || rule.skillId != null) && (
              <label className="field">
                <span className="field-label">{t('obs.skill')}</span>
                <select
                  className="select"
                  value={rule.skillId ?? ''}
                  onChange={(e) =>
                    set((l) => replaceAt(l, i, e.target.value ? { skillId: Number(e.target.value) } : { skillId: undefined, minSkillLevel: undefined, maxSkillLevel: undefined }))
                  }
                >
                  <option value="">{t('filter.any')}</option>
                  {refs.skills.map((s) => (
                    <option key={s.skillId} value={s.skillId}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {rule.skillId != null && (
              <>
                <NumberField label={t('obs.minSkill')} value={rule.minSkillLevel} onChange={(minSkillLevel) => set((l) => replaceAt(l, i, { minSkillLevel }))} />
                <NumberField label={t('obs.maxSkill')} value={rule.maxSkillLevel} onChange={(maxSkillLevel) => set((l) => replaceAt(l, i, { maxSkillLevel }))} />
              </>
            )}
            <label className="field">
              <span className="field-label">{t('obs.addWorld')}</span>
              <select
                className="select"
                value=""
                onChange={(e) => {
                  const w = e.target.value
                  if (w) set((l) => replaceAt(l, i, { worlds: [...new Set([...(rule.worlds ?? []), w])] }))
                }}
              >
                <option value="">{t('obs.anyWorld')}</option>
                {refs.worlds
                  .filter((w) => !rule.worlds?.includes(w.name))
                  .map((w) => (
                    <option key={w.name} value={w.name}>
                      {w.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          {(rule.worlds?.length ?? 0) > 0 && (
            <div className="chips">
              {rule.worlds!.map((w) => (
                <button
                  key={w}
                  type="button"
                  className="chip"
                  aria-pressed
                  title={t('obs.remove')}
                  onClick={() => set((l) => replaceAt(l, i, { worlds: rule.worlds!.filter((x) => x !== w) }))}
                >
                  {w} ×
                </button>
              ))}
            </div>
          )}
          <span className="field-label">{t('obs.vocations')}</span>
          <ChipToggles
            items={VOCATIONS.map((v) => ({ id: v, label: titleCase(v) }))}
            selected={(rule.vocations ?? []) as string[]}
            onChange={(vocations) => set((l) => replaceAt(l, i, { vocations: vocations as typeof rule.vocations }))}
          />
          <span className="field-label">{t('obs.worldTypes')}</span>
          <ChipToggles items={WORLD_TYPES} selected={rule.worldTypes ?? []} onChange={(worldTypes) => set((l) => replaceAt(l, i, { worldTypes }))} />
          <div className="row gap-4 wrap">
            {(
              [
                ['battlEyeProtected', 'obs.beGreen'],
                ['battlEyeInitiallyActive', 'obs.beYellow'],
                ['notProtected', 'obs.beNone'],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="toggle">
                <input type="checkbox" checked={rule[k] ?? false} onChange={(e) => set((l) => replaceAt(l, i, { [k]: e.target.checked }))} />
                <span>{t(label)}</span>
              </label>
            ))}
          </div>
        </RuleCard>
      ))}
    </Section>
  )
}

function TrainingRules({ draft, setDraft, refs, limits }: SectionProps) {
  const rules = draft.offlineTrainingNotificationRules
  const set = (fn: (l: typeof rules) => typeof rules) =>
    setDraft((d) => ({ ...d, offlineTrainingNotificationRules: fn(d.offlineTrainingNotificationRules) }))
  const max = ruleLimits(limits).training
  const ruled = new Set(rules.map((r) => String(r.characterId)))
  const free = refs.characters.filter((c) => !ruled.has(String(c.characterId)))
  return (
    <Section title={t('obs.training')} count={rules.length} max={max} hint={t('obs.trainingHint')}>
      {rules.map((rule, i) => (
        <RuleCard key={String(rule.characterId ?? i)} name={rule.characterName ?? t('obs.characterN', { id: String(rule.characterId) })} limits={limits} onRemove={() => set((l) => l.filter((_, j) => j !== i))}>
          <div className="obs-grid">
            {TRAINING_FIELDS.map(([k]) => (
              <SettingSelect key={k} label={fieldLabel(k)} value={rule[k]} onChange={(v) => set((l) => replaceAt(l, i, { [k]: v }))} />
            ))}
          </div>
        </RuleCard>
      ))}
      {free.length > 0 && rules.length < max && (
        <label className="field field-md">
          <span className="field-label">{t('obs.addChar')}</span>
          <select
            className="select"
            value=""
            onChange={(e) => {
              const c = free.find((x) => String(x.characterId) === e.target.value)
              if (c) set((l) => [...l, newTrainingRule(c.characterId, c.name)])
            }}
          >
            <option value="">{t('add.choose')}</option>
            {free.map((c) => (
              <option key={c.characterId} value={c.characterId}>
                {c.name} ({c.world})
              </option>
            ))}
          </select>
        </label>
      )}
    </Section>
  )
}

function HouseRules({ send, draft, setDraft, refs, limits, watch }: SectionProps & { send: BridgeSend }) {
  const rules = draft.houseNotificationRules
  const set = (fn: (l: typeof rules) => typeof rules) => setDraft((d) => ({ ...d, houseNotificationRules: fn(d.houseNotificationRules) }))
  return (
    <Section
      title={t('obs.catHouses')}
      count={rules.length}
      max={ruleLimits(limits).house}
      hint={t('obs.houseHint')}
      onAdd={() => set((l) => [...l, newHouseRule(watch?.worlds[0]?.world ?? refs.worlds[0]?.name ?? '')])}
    >
      {rules.map((rule, i) => (
        <RuleCard
          key={rule.ruleId ?? i}
          name={rule.ruleName}
          onName={(ruleName) => set((l) => replaceAt(l, i, { ruleName }))}
          invalid={!!rule.ruleId && refs.invalid.has(rule.ruleId)}
          limits={limits}
          onRemove={() => set((l) => l.filter((_, j) => j !== i))}
        >
          <HouseFields send={send} rule={rule} worlds={refs.worlds} onChange={(patch) => set((l) => replaceAt(l, i, patch))} />
        </RuleCard>
      ))}
    </Section>
  )
}

/** A house rule's world, town and houses. Observer lists the towns of a world and the houses of a town. */
function HouseFields({
  send,
  rule,
  worlds,
  onChange,
}: {
  send: BridgeSend
  rule: HouseNotificationRule
  worlds: WorldData[]
  onChange: (patch: Partial<HouseNotificationRule>) => void
}) {
  const { world, town, isGuildHall, houseIds } = rule
  const [query, setQuery] = useState('')
  const towns = useLoad(async () => (world ? ((await getResource(send, 'towns', { world })) ?? []) : []), [send, world])
  const houses = useLoad(async () => (world && town ? ((await getResource(send, 'houses', { world, towns: [town] })) ?? []) : []), [send, world, town])
  const townNames = [...new Set([...(town ? [town] : []), ...(towns.data ?? [])])].sort((a, b) => a.localeCompare(b))
  const q = query.trim().toLowerCase()
  const listed = houses.loading
    ? []
    : (houses.data ?? [])
        .filter((h) => h.isGuildHall === isGuildHall)
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  const picked = new Set(houseIds.map(Number))
  const shown = listed.filter((h) => !q || h.name.toLowerCase().includes(q))
  return (
    <>
      <div className="obs-grid">
        <WorldSelect value={world} worlds={worlds} onChange={(w) => onChange({ world: w })} />
        <label className="field">
          <span className="field-label">{t('houses.town')}</span>
          <select className="select" value={town} disabled={towns.loading && !townNames.length} onChange={(e) => onChange({ town: e.target.value, houseIds: [] })}>
            {!town && <option value="">{t('add.choose')}</option>}
            {townNames.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">{t('houses.kind')}</span>
          <select className="select" value={isGuildHall ? 'guildhalls' : 'houses'} onChange={(e) => onChange({ isGuildHall: e.target.value === 'guildhalls', houseIds: [] })}>
            <option value="houses">{t('houses.kind.houses')}</option>
            <option value="guildhalls">{t('houses.kind.guildhalls')}</option>
          </select>
        </label>
        <SettingSelect label={t('obs.newOwner')} value={rule.houseOwnerChanged} onChange={(houseOwnerChanged) => onChange({ houseOwnerChanged })} />
        <SettingSelect label={t('obs.auctioned')} value={rule.houseAuctioned} onChange={(houseAuctioned) => onChange({ houseAuctioned })} />
        <EnabledToggle value={rule.isEnabled} onChange={(isEnabled) => onChange({ isEnabled })} />
      </div>
      <ErrorBanner error={towns.error ?? houses.error} />
      {town && (
        <>
          <div className="row gap-2">
            <span className="field-label grow">
              {t('obs.catHouses')} <span className="muted">{t('obs.nOfM', { n: picked.size, m: listed.length })}</span>
            </span>
            <button type="button" className="btn btn-sm btn-ghost" disabled={!listed.length} onClick={() => onChange({ houseIds: listed.map((h) => Number(h.houseId)) })}>
              {t('filter.all')}
            </button>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => onChange({ houseIds: [] })}>
              {t('obs.none')}
            </button>
          </div>
          <input className="input" type="search" value={query} placeholder={t('obs.findHouse')} aria-label={t('obs.findHouse')} onChange={(e) => setQuery(e.target.value)} />
          {houses.loading && <p className="muted small">{t('common.loading')}</p>}
          <div className="obs-houses">
            <ChipToggles
              items={shown.map((h) => ({
                id: Number(h.houseId),
                label: h.name,
                title: [t('houses.sqm', { n: fmt(h.houseSize) }), h.rentGold ? t('houses.rentN', { n: fmt(h.rentGold) }) : ''].filter(Boolean).join(' · '),
              }))}
              selected={houseIds.map(Number)}
              onChange={(ids) => onChange({ houseIds: ids })}
            />
          </div>
        </>
      )}
    </>
  )
}

function GlobalRules({ draft, setDraft }: { draft: Draft; setDraft: SetDraft }) {
  const groups = [
    ['world.events', 'eventNotificationRule', EVENT_FIELDS],
    ['obs.catNews', 'newsNotificationRule', NEWS_FIELDS],
    ['obs.catForum', 'forumNotificationRule', FORUM_FIELDS],
  ] as const
  return (
    <>
      {groups.map(([title, key, fields]) => {
        const rule = draft[key] as unknown as Record<string, NotificationSettings>
        const on = fields.filter(([k]) => rule[k] && rule[k] !== 'none').length
        return (
          <details key={key} className="card obs-section">
            <summary>
              <span className="grow">
                <b>{t(title)}</b> <span className="muted small">{on ? t('obs.nOn', { n: on }) : t('obs.offLower')}</span>
              </span>
            </summary>
            <div className="obs-grid obs-section-body">
              {fields.map(([k]) => (
                <SettingSelect
                  key={k}
                  label={fieldLabel(k)}
                  value={rule[k]}
                  required={key === 'eventNotificationRule'}
                  onChange={(v) => setDraft((d) => ({ ...d, [key]: { ...(d[key] as object), [k]: v } }))}
                />
              ))}
            </div>
          </details>
        )
      })}
    </>
  )
}
