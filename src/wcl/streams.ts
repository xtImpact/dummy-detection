/**
 * The event streams of a log download, as structured questions (spec wcl.md 3.3, 3.4).
 * Pure: plan + master data + fights in, `EventsQuery`s out.
 */
import type { FetchPlan, LogAbility, LogFight } from '../contracts/wcl'
import type { Cond } from './filter'
import { MAX_IDS_PER_LIST } from './filter'
import type { EventsQuery } from './report'
import { chunk, sortedIds } from './round'

/** Melee hits are ability 1. */
export const MELEE_ABILITY = 1
/** "Low health" = below 35 % of maximum health (spec wcl.md 3.4). */
export const LOW_HEALTH_PCT = 35
export const DEFENSIVE_AURA_TYPES = ['applybuff', 'removebuff', 'refreshbuff', 'applybuffstack']

/** The id and name lists that decide the streams (spec wcl.md 3.4, "Inputs"). */
export interface StreamLists {
  /** list A: every id of an `ability` request */
  bossAbilityIds: number[]
  /** ids of `ability` requests with `withTargetHealth` */
  withHealthIds: number[]
  /** list R */
  raidDamageIds: number[]
  /** R minus A */
  raidOnlyIds: number[]
  /** list N: log abilities whose lower-cased name contains a requested part */
  namedIds: number[]
  /** A ∪ R ∪ N */
  wantedIds: number[]
  /** wanted − R only − with health */
  plainHitIds: number[]
  meleeSources: string[]
  npcDeathNames: string[]
  /** catalog ids that occur in the log (consumables also by name part) */
  consumableIds: number[]
  interruptIds: number[]
  defensiveAuraIds: number[]
  healerSpellIds: number[]
}

const unique = (names: string[]) => [...new Set(names)]

export function streamLists(plan: FetchPlan, abilities: LogAbility[]): StreamLists {
  const inLog = new Set(abilities.map((ability) => ability.gameId))
  const lowerNames = abilities.map((ability) => ({ id: ability.gameId, name: ability.name.toLowerCase() }))
  const byNamePart = (parts: string[]) => {
    const lowered = parts.map((part) => part.toLowerCase()).filter((part) => part !== '')
    return lowerNames.filter((ability) => lowered.some((part) => ability.name.includes(part))).map((ability) => ability.id)
  }
  const presentOnly = (ids: number[]) => sortedIds(ids.filter((id) => inLog.has(id)))

  const bossAbility: number[] = []
  const withHealth: number[] = []
  const nameParts: string[] = []
  const melee: string[] = []
  const npcDeaths: string[] = []
  for (const request of plan.requests) {
    if (request.stream === 'ability') {
      bossAbility.push(...request.ids)
      if (request.withTargetHealth) withHealth.push(...request.ids)
    } else if (request.stream === 'abilityNamed') nameParts.push(...request.contains)
    else if (request.stream === 'meleeFrom') melee.push(...request.npcNames)
    else if (request.stream === 'npcDeaths') npcDeaths.push(...request.npcNames)
  }

  const bossAbilityIds = sortedIds(bossAbility)
  const withHealthIds = sortedIds(withHealth)
  const raidDamageIds = sortedIds(plan.raidDamageIds)
  const inA = new Set(bossAbilityIds)
  const raidOnlyIds = raidDamageIds.filter((id) => !inA.has(id))
  const namedIds = sortedIds(byNamePart(nameParts))
  const wantedIds = sortedIds([...bossAbilityIds, ...raidDamageIds, ...namedIds])
  const notPlain = new Set([...raidOnlyIds, ...withHealthIds])

  return {
    bossAbilityIds,
    withHealthIds,
    raidDamageIds,
    raidOnlyIds,
    namedIds,
    wantedIds,
    plainHitIds: wantedIds.filter((id) => !notPlain.has(id)),
    meleeSources: unique(melee),
    npcDeathNames: unique(npcDeaths),
    consumableIds: sortedIds([...presentOnly(plan.catalog.consumableIds), ...byNamePart(plan.catalog.consumableNameParts)]),
    interruptIds: presentOnly(plan.catalog.interruptIds),
    defensiveAuraIds: presentOnly(plan.catalog.defensiveAuraIds),
    healerSpellIds: presentOnly(plan.catalog.healerSpellIds),
  }
}

/** Time window of a set of fights: smallest start to largest end (spec wcl.md 3.3). */
export function windowOf(fights: LogFight[]): { startTime: number; endTime: number } {
  return {
    startTime: Math.min(...fights.map((fight) => fight.startTime)),
    endTime: Math.max(...fights.map((fight) => fight.endTime)),
  }
}

function overFights(fights: LogFight[], rest: Omit<EventsQuery, 'fightIds' | 'startTime' | 'endTime'>): EventsQuery {
  return { fightIds: fights.map((fight) => fight.id), ...windowOf(fights), ...rest }
}

/** The OR-ed clauses of `bossRequested` (spec wcl.md 3.4, clauses 1-7); empty lists left out. */
export function bossRequestedFilter(lists: StreamLists): Cond {
  const clauses: Cond[] = []
  if (lists.wantedIds.length > 0) clauses.push({ all: [{ typeNotIn: ['damage', 'death'] }, { abilityIn: lists.wantedIds }] })
  if (lists.meleeSources.length > 0) {
    clauses.push({ all: [{ typeIn: ['damage'] }, { abilityIn: [MELEE_ABILITY] }, { sourceNameIn: lists.meleeSources }] })
  }
  clauses.push({ typeIn: ['interrupt'] })
  for (const name of lists.npcDeathNames) clauses.push({ all: [{ typeIn: ['death'] }, { targetNameIn: [name] }] })
  if (lists.plainHitIds.length > 0) clauses.push({ all: [{ typeIn: ['damage'] }, { abilityIn: lists.plainHitIds }] })
  if (lists.consumableIds.length > 0) clauses.push({ all: [{ typeIn: ['cast'] }, { abilityIn: lists.consumableIds }] })
  if (lists.interruptIds.length > 0) clauses.push({ all: [{ typeIn: ['cast'] }, { abilityIn: lists.interruptIds }] })
  return clauses.length === 1 ? clauses[0] : { any: clauses }
}

export interface PlannedStreams {
  deaths: EventsQuery
  lowHealthHits: EventsQuery
  /** null when no request asks for health */
  hitsWithHealth: EventsQuery | null
  bossRequested: EventsQuery
  /** one per chunk of 250 ids */
  defensiveAuras: EventsQuery[]
  /** in request order; query null when no pull reached the phase */
  damageToNpc: { npcGameId: number; query: EventsQuery | null }[]
}

export function planStreams(plan: FetchPlan, lists: StreamLists, fights: LogFight[]): PlannedStreams {
  const phaseId = new Map(plan.phases.map((phase) => [phase.key, phase.wclId]))
  const damageToNpc = plan.requests.flatMap((request) => {
    if (request.stream !== 'damageToNpc') return []
    const wclId = phaseId.get(request.reachedPhase)
    // OPEN: a `reachedPhase` key that is not in `plan.phases` gives an empty stream; should it be an error?
    const reached = wclId === undefined ? [] : fights.filter((fight) => fight.phaseTransitions.some((entry) => entry.id === wclId))
    const query =
      reached.length === 0
        ? null
        : overFights(reached, {
            dataType: 'DamageDone',
            // `type = "damage"` is part of the request: without it WCL also returns immune and evade events (spec wcl.md 2.2)
            filter: { all: [{ typeIn: ['damage'] }, { targetGameIdIn: [request.npcGameId] }] },
          })
    return [{ npcGameId: request.npcGameId, query }]
  })

  return {
    deaths: overFights(fights, { dataType: 'Deaths' }),
    lowHealthHits: overFights(fights, {
      dataType: 'DamageTaken',
      includeResources: true,
      filter: { all: [{ typeIn: ['damage'] }, { healthBelowPct: LOW_HEALTH_PCT }] },
    }),
    hitsWithHealth:
      lists.withHealthIds.length === 0
        ? null
        : overFights(fights, {
            dataType: 'DamageTaken',
            includeResources: true,
            filter: { all: [{ typeIn: ['damage'] }, { abilityIn: lists.withHealthIds }] },
          }),
    bossRequested: overFights(fights, { dataType: 'All', filter: bossRequestedFilter(lists) }),
    defensiveAuras: chunk(lists.defensiveAuraIds, MAX_IDS_PER_LIST).map((ids) =>
      overFights(fights, { dataType: 'All', filter: { all: [{ typeIn: DEFENSIVE_AURA_TYPES }, { abilityIn: ids }] } }),
    ),
    damageToNpc,
  }
}

/** `healerCasts` (spec wcl.md 3.4): null without healers or healer buttons. */
export function healerCastsQuery(fights: LogFight[], healerNames: string[], healerSpellIds: number[]): EventsQuery | null {
  if (healerNames.length === 0 || healerSpellIds.length === 0) return null
  return overFights(fights, {
    dataType: 'Casts',
    filter: { all: [{ typeIn: ['cast', 'begincast'] }, { sourceNameIn: healerNames }, { abilityIn: healerSpellIds }] },
  })
}
