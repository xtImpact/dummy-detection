/**
 * The analysis entry points: fetch plan, extras, report assembly (spec encounter.md 4.9, 5.1, 7;
 * wcl.md 3.7; architecture 13.1). The signatures are frozen (docs/build-plan.md).
 */
import type { BossModule } from '../contracts/boss'
import type { Encounter } from '../contracts/encounter'
import type { Player, PullSummary, Report } from '../contracts/report'
import { REPORT_SCHEMA } from '../contracts/report'
import type { AskReport, EventRequest, FetchPlan, LogBundle, WclEvent } from '../contracts/wcl'
import { catalogPlan } from './catalog'
import { runHealing, healerList } from './core/healing'
import { runSurvival } from './core/survival'
import { buildEncounter, round1, sourceBundle } from './encounter'

export interface AnalyzeOptions {
  /** engine fingerprint, written to `report.engine` */
  engine: string
  /** ISO time, written to `report.log.analyzedAt` */
  analyzedAt: string
}

/** What the fetcher must download for this boss: the mechanics' requests plus the class catalog. */
export function planFetch(boss: BossModule): FetchPlan {
  const requests: EventRequest[] = boss.mechanics.flatMap((m) => m.requests ?? [])
  // The tank signals feed the tank ranking (spec encounter.md 4.8), so they are always asked
  // for. Both only widen unions of the merged boss stream; for Ula'tek the P1 mechanics ask
  // for the same melee sources and ids, so the downloaded set does not change.
  const { meleeFrom, tankOnlyAbilities } = boss.tankSignals
  if (meleeFrom.length > 0) requests.push({ stream: 'meleeFrom', npcNames: [...meleeFrom] })
  if (tankOnlyAbilities.length > 0) requests.push({ stream: 'ability', ids: [...tankOnlyAbilities] })
  return {
    encounterId: boss.encounterId,
    bossNpcGameIds: [...boss.bossNpcGameIds],
    phases: boss.phases.map((p) => ({ key: p.key, wclId: p.wclId })),
    requests,
    raidDamageIds: [...boss.unavoidableRaidDamage],
    catalog: catalogPlan(),
  }
}

/** Ability ids seen in the events answered through `ask`, per encounter (for `report.abilities`). */
const askedAbilityIds = new WeakMap<Encounter, Set<number>>()

/**
 * Runs every mechanic's `fetchExtra` (those that have one), in mechanic order.
 * Returns mechanic id → extra.
 */
export async function fetchExtras(encounter: Encounter, ask: AskReport): Promise<Record<string, unknown>> {
  const seen = askedAbilityIds.get(encounter) ?? new Set<number>()
  askedAbilityIds.set(encounter, seen)
  const watched: AskReport = {
    tables: (requests) => ask.tables(requests),
    async events(requests) {
      const answers = await ask.events(requests)
      for (const list of answers) for (const e of list) addEventIds(seen, e)
      return answers
    },
  }
  const extras: Record<string, unknown> = {}
  for (const m of encounter.boss.mechanics) {
    if (m.fetchExtra) extras[m.id] = await m.fetchExtra(encounter, watched)
  }
  return extras
}

/** Encounter + extras → Report: survival, healing, then the boss's mechanics in order. Pure. */
export function analyze(encounter: Encounter, extras: Record<string, unknown>, options: AnalyzeOptions): Report {
  const { roster, boss } = encounter
  const survival = runSurvival(encounter)
  const healing = runHealing(encounter)
  const mechanics: Record<string, unknown> = {}
  for (const m of boss.mechanics) mechanics[m.id] = m.analyze(encounter, extras[m.id])

  // ---- roster (spec 4.9)
  const healers = healerList(encounter)
  const healerOf = new Map(healers.map((h) => [h.id, h]))
  const tankSet = new Set(encounter.allTanks)
  const pullsOf = new Map<number, number>()
  for (const a of encounter.attempts) for (const p of a.players) pullsOf.set(p, (pullsOf.get(p) ?? 0) + 1)
  const players: Player[] = roster.sortedByName(pullsOf.keys()).map((id) => ({
    id,
    name: roster.name(id),
    class: roster.classOf(id),
    role: tankSet.has(id) ? 'tank' : healerOf.has(id) ? 'healer' : 'dps',
    healerSpec: healerOf.get(id)?.spec ?? null,
    pulls: pullsOf.get(id)!,
  }))

  // ---- pulls
  const bundle = sourceBundle(encounter)
  const phaseHealth = bundle?.phaseHealth
  const pulls: PullSummary[] = encounter.attempts.map((a) => ({
    n: a.n,
    fightId: a.fightId,
    kill: a.kill,
    bossPct: a.bossPct,
    startMs: a.start,
    endMs: a.end,
    deaths: a.deaths.length,
    wipeCalledT: a.wipeCalledT,
    playerIds: [...a.players],
    tankIds: [...a.tanks],
    ...(boss.scopeLimit ? { limitTs: [...boss.scopeLimit.times(mechanics, a.n)].sort((x, y) => x - y) } : {}),
    phases: a.phases.map((p, i) => {
      if (i === 0) return { key: p.key, startMs: p.start, bossPct: null }
      const sample =
        phaseHealth?.find((h) => h.fightId === a.fightId && h.wclPhaseId === p.wclId && h.startTime === p.start) ??
        phaseHealth?.find((h) => h.fightId === a.fightId && h.wclPhaseId === p.wclId)
      return { key: p.key, startMs: p.start, bossPct: sample?.bossPct == null ? null : round1(sample.bossPct) }
    }),
  }))

  const lastEnd = Math.max(0, ...encounter.attempts.map((a) => a.end))
  const report: Report = {
    schema: REPORT_SCHEMA,
    engine: options.engine,
    log: {
      code: encounter.code,
      title: encounter.title,
      startedAt: encounter.startedAt,
      lastPullEndedAt: encounter.startedAt > 0 ? encounter.startedAt + lastEnd : 0,
      analyzedAt: options.analyzedAt,
    },
    boss: {
      id: boss.id,
      name: bundle?.fights[0]?.name || boss.name,
      encounterId: boss.encounterId,
      difficulty: 5,
    },
    roster: players,
    tanks: [...encounter.allTanks],
    healers,
    pulls,
    survival,
    healing,
    mechanics,
    abilities: {},
  }
  report.abilities = abilityNames(encounter, extras, report)
  return report
}

/** The whole analysis of a downloaded log: buildEncounter → fetchExtras → analyze. */
export async function analyzeLog(
  bundle: LogBundle,
  boss: BossModule,
  ask: AskReport,
  options: AnalyzeOptions,
): Promise<Report> {
  const encounter = buildEncounter(bundle, boss)
  const extras = await fetchExtras(encounter, ask)
  return analyze(encounter, extras, options)
}

// ---------------------------------------------------------------- helpers

const ID_FIELDS = ['abilityGameID', 'extraAbilityGameID', 'killingAbilityGameID'] as const

function addEventIds(into: Set<number>, e: WclEvent): void {
  for (const f of ID_FIELDS) {
    const v = e[f]
    if (typeof v === 'number' && v > 0) into.add(v)
  }
}

/** Keys of record fields that hold ability ids: `abilityId`, `castAbilityId`, `abilityIds`, ... */
const RECORD_ID_KEY = /abilityids?$|abilitygameid$/i

function collectRecordIds(into: Set<number>, value: unknown, depth = 0): void {
  if (depth > 12 || value === null || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const v of value) collectRecordIds(into, v, depth + 1)
    return
  }
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    if (RECORD_ID_KEY.test(key)) {
      if (typeof v === 'number' && v > 0) into.add(v)
      else if (Array.isArray(v)) for (const x of v) if (typeof x === 'number' && x > 0) into.add(x)
    }
    if (typeof v === 'object') collectRecordIds(into, v, depth + 1)
  }
}

/**
 * Names of every ability id the analysis read: the attempts' events, the events answered
 * through `ask`, anything in the extras, and every ability-id field of the records.
 */
function abilityNames(encounter: Encounter, extras: Record<string, unknown>, report: Report): Record<number, string> {
  const ids = new Set<number>(askedAbilityIds.get(encounter) ?? [])
  for (const a of encounter.attempts) {
    for (const list of [a.events, a.lowHealthHits, a.healerCasts]) for (const e of list) addEventIds(ids, e)
  }
  collectRecordIds(ids, extras)
  collectRecordIds(ids, report.survival)
  collectRecordIds(ids, report.healing)
  collectRecordIds(ids, report.mechanics)
  const out: Record<number, string> = {}
  for (const id of [...ids].sort((x, y) => x - y)) {
    const name = encounter.abilityName(id)
    if (name !== undefined) out[id] = name
  }
  return out
}
