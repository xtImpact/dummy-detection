/**
 * Mechanic builders a boss configures in a few lines (spec ulatek-rest.md 2).
 * The types and signatures are frozen (docs/build-plan.md).
 * All records are produced pull by pull, in pull order.
 */
import type { MechanicModule } from '../../contracts/boss'
import type { Attempt, Encounter, KickerRef, Roster } from '../../contracts/encounter'
import type { Moment } from '../../contracts/report'
import type { AskReport, EventRequest, WclEvent } from '../../contracts/wcl'

/** Highest damage first, ties by name. */
export interface DamageByPlayer {
  player: number
  damage: number
}

// ---------------------------------------------------------------- avoidable hits (2.1)

export interface AvoidableConfig {
  ids?: number[]
  /** lower-case parts of ability names */
  nameContains?: string[]
}

export interface AvoidableHit extends Moment {
  player: number
  abilityId: number
  /** the hit's `amount` */
  damage: number
  lethal: boolean
}

export function findAvoidableHits(encounter: Encounter, config: AvoidableConfig): AvoidableHit[] {
  const match = { ids: config.ids ?? [], nameContains: config.nameContains ?? [] }
  const out: AvoidableHit[] = []
  for (const attempt of encounter.attempts) {
    for (const e of attempt.events) {
      if (!isHit(e) || !encounter.roster.isPlayer(e.targetID) || !encounter.abilityMatches(e.abilityGameID, match)) continue
      out.push({
        ...attempt.moment(e.timestamp),
        player: e.targetID!,
        abilityId: e.abilityGameID!,
        damage: e.amount ?? 0,
        lethal: attempt.isLethal(e),
      })
    }
  }
  return out
}

/** A whole mechanic: requests, avoidable declaration and `analyze` = findAvoidableHits. */
export function avoidableHitsMechanic(id: string, config: AvoidableConfig): MechanicModule<AvoidableHit[]> {
  const requests: EventRequest[] = []
  if (config.ids?.length) requests.push({ stream: 'ability', ids: [...config.ids] })
  if (config.nameContains?.length) requests.push({ stream: 'abilityNamed', contains: [...config.nameContains] })
  const avoidable: { ids?: number[]; nameContains?: string[] } = {}
  if (config.ids?.length) avoidable.ids = [...config.ids]
  if (config.nameContains?.length) avoidable.nameContains = [...config.nameContains]
  return { id, requests, avoidable, analyze: (encounter) => findAvoidableHits(encounter, config) }
}

// ---------------------------------------------------------------- interrupts (2.2)

export interface InterruptSide {
  /** stable id of the side within the report, e.g. 'tank:113', 'instance:2', 'all' */
  key: string
  /** WCL instance number of the enemy; null when the side is not tied to one */
  instance: number | null
  /** the tank the side is named after; null = none */
  tank: number | null
}

export interface InterruptRecord extends Moment {
  /** a player interrupted the cast, or a cast went off */
  kind: 'kick' | 'wentOff'
  side: InterruptSide
  /** the kicker; null for a cast that went off */
  player: number | null
  /** the interrupt spell used (event ability id); null for a cast that went off */
  kickAbilityId: number | null
  /** the interrupted ability, or the ability that went off */
  castAbilityId: number
  /** went off: damage of the configured damage id on players in the 5 s after the cast; else 0 */
  damage: number
  /** kick: the side's other players; went off: all of the side's players */
  ready: KickerRef[]
  onCooldown: KickerRef[]
}

export interface InterruptConfig {
  cast: { id: number } | { nameContains: string }
  /** ability id of the damage the cast deals when it goes off */
  damageId?: number
  /** called once per attempt, before the walk; maps an enemy instance number to its side */
  sides(attempt: Attempt, encounter: Encounter): (instance: number) => { side: InterruptSide; players: readonly number[] }
}

export function interruptsMechanic(id: string, config: InterruptConfig): MechanicModule<InterruptRecord[]> {
  const requests: EventRequest[] = []
  if ('id' in config.cast) {
    requests.push({ stream: 'ability', ids: config.damageId !== undefined ? [config.cast.id, config.damageId] : [config.cast.id] })
  } else {
    requests.push({ stream: 'abilityNamed', contains: [config.cast.nameContains] })
    if (config.damageId !== undefined) requests.push({ stream: 'ability', ids: [config.damageId] })
  }
  return { id, requests, analyze: (encounter) => findInterrupts(encounter, config) }
}

/** Spec ulatek-rest.md 2.2. */
function findInterrupts(encounter: Encounter, config: InterruptConfig): InterruptRecord[] {
  const { roster } = encounter
  const match = 'id' in config.cast ? { ids: [config.cast.id] } : { nameContains: [config.cast.nameContains] }
  const isCast = (abilityId: number | null | undefined) => encounter.abilityMatches(abilityId, match)
  const out: InterruptRecord[] = []
  for (const attempt of encounter.attempts) {
    const tracker = attempt.cooldowns()
    const sideOf = config.sides(attempt, encounter)
    const lastCounted = new Map<string, number>()
    for (const e of attempt.events) {
      tracker.feed(e)
      if (e.type === 'interrupt' && roster.isPlayer(e.sourceID) && isCast(e.extraAbilityGameID)) {
        const { side, players } = sideOf(e.targetInstance ?? 1)
        const kicker = e.sourceID!
        const { ready, onCooldown } = tracker.kickers(
          players.filter((p) => p !== kicker),
          e.timestamp,
        )
        out.push({
          ...attempt.moment(e.timestamp),
          kind: 'kick',
          side,
          player: kicker,
          kickAbilityId: e.abilityGameID ?? null,
          castAbilityId: e.extraAbilityGameID!,
          damage: 0,
          ready,
          onCooldown,
        })
      } else if (e.type === 'cast' && !roster.isPlayer(e.sourceID) && isCast(e.abilityGameID)) {
        const { side, players } = sideOf(e.sourceInstance ?? 1)
        const last = lastCounted.get(side.key)
        if (last !== undefined && e.timestamp - last < 2500) continue
        lastCounted.set(side.key, e.timestamp)
        let damage = 0
        if (config.damageId !== undefined) {
          for (const h of attempt.events) {
            if (
              isHit(h) &&
              h.abilityGameID === config.damageId &&
              roster.isPlayer(h.targetID) &&
              h.timestamp >= e.timestamp &&
              h.timestamp <= e.timestamp + 5000
            ) {
              damage += h.amount ?? 0
            }
          }
        }
        const { ready, onCooldown } = tracker.kickers(players, e.timestamp)
        out.push({
          ...attempt.moment(e.timestamp),
          kind: 'wentOff',
          side,
          player: null,
          kickAbilityId: null,
          castAbilityId: e.abilityGameID!,
          damage,
          ready,
          onCooldown,
        })
      }
    }
  }
  return out
}

// ---------------------------------------------------------------- add damage (2.3)

export interface AddConfig {
  npcGameIds: number[]
  /** phase key the adds belong to */
  phase: string
  /** how many of the last to die in each wave are marked; default 0 */
  lastPerWave?: number
}

/** One add. Moment = its first hit. */
export interface AddRecord extends Moment {
  npcGameId: number
  /** report actor id and instance of the add (for the "damage done to this add" link) */
  actorId: number
  instance: number
  /** wave number, from 1 per pull and config */
  wave: number
  /** among the last `lastPerWave` of its wave to die */
  last: boolean
  /** last hit − first hit */
  aliveMs: number
  /** log times of the first and last hit */
  firstMs: number
  lastMs: number
  players: DamageByPlayer[]
}

/** The `damageToNpc` requests of a config. */
export function addDamageRequests(config: AddConfig): EventRequest[] {
  return config.npcGameIds.map((npcGameId) => ({ stream: 'damageToNpc', npcGameId, reachedPhase: config.phase }))
}

/** In wave order, then first-hit order. */
export function findAdds(encounter: Encounter, config: AddConfig): AddRecord[] {
  const { roster } = encounter
  const gameIds = new Set(config.npcGameIds)
  const lastN = config.lastPerWave ?? 0
  const out: AddRecord[] = []
  for (const attempt of encounter.attempts) {
    const window = attempt.phaseWindow(config.phase)
    if (!window) continue
    // 1-2: adds, times and credit
    const adds = new Map<string, { gameId: number; actorId: number; instance: number; first: number; last: number; credit: Map<number, number> }>()
    for (const e of attempt.events) {
      if (e.type !== 'damage' || e.targetID == null) continue
      const gameId = roster.gameIdOf(e.targetID)
      if (gameId === null || !gameIds.has(gameId)) continue
      const instance = e.targetInstance ?? 0
      const key = `${e.targetID}:${instance}`
      let add = adds.get(key)
      if (!add) {
        add = { gameId, actorId: e.targetID, instance, first: e.timestamp, last: e.timestamp, credit: new Map() }
        adds.set(key, add)
      }
      add.first = Math.min(add.first, e.timestamp)
      add.last = Math.max(add.last, e.timestamp)
      const value = (e.amount ?? 0) + (e.absorbed ?? 0)
      const owner = roster.ownerOf(e.sourceID)
      if (owner !== null) add.credit.set(owner, (add.credit.get(owner) ?? 0) + value)
      if (e.subtractsFromSupportedActor === true) {
        const supported = roster.ownerOf(e.supportID)
        if (supported !== null) add.credit.set(supported, (add.credit.get(supported) ?? 0) - value)
      }
    }
    // 3-4: phase filter, waves
    const kept = [...adds.values()].filter((a) => a.first >= window.start && a.first < window.end).sort((a, b) => a.first - b.first)
    const waves: (typeof kept)[] = []
    kept.forEach((add, i) => {
      if (i === 0 || add.first - kept[i - 1].first > 20_000) waves.push([add])
      else waves[waves.length - 1].push(add)
    })
    // 5-6
    waves.forEach((wave, w) => {
      const marked = new Set(
        lastN > 0
          ? wave
              .map((add, order) => ({ add, order }))
              .sort((a, b) => b.add.last - a.add.last || a.order - b.order)
              .slice(0, lastN)
              .map((x) => x.add)
          : [],
      )
      for (const add of wave) {
        const players = byDamage(
          roster,
          [...add.credit.entries()].filter(([, total]) => total > 0).map(([player, total]) => ({ player, damage: Math.round(total) })),
        )
        out.push({
          ...attempt.moment(add.first),
          npcGameId: add.gameId,
          actorId: add.actorId,
          instance: add.instance,
          wave: w + 1,
          last: marked.has(add),
          aliveMs: add.last - add.first,
          firstMs: add.first,
          lastMs: add.last,
          players,
        })
      }
    })
  }
  return out
}

// ---------------------------------------------------------------- phase damage (2.4)

export interface PhaseDamageConfig {
  npcGameId: number
  phase: string
}

/** Damage to one NPC from the phase start to the pull end, for one pull that reached the phase. */
export interface PhaseDamage {
  pull: number
  players: DamageByPlayer[]
  /** sum of `players` */
  total: number
}

/** Moment = the phase start. */
export interface PhaseDamageRecord extends Moment {
  players: DamageByPlayer[]
  total: number
}

/** One entry per pull that reached the phase, in pull order; all empty when the NPC is not in the log. */
export async function fetchPhaseDamage(
  encounter: Encounter,
  ask: AskReport,
  config: PhaseDamageConfig,
): Promise<PhaseDamage[]> {
  const { roster } = encounter
  const reached = encounter.attempts.filter((a) => a.phaseStart(config.phase) !== null)
  const npc = roster.npcByGameId(config.npcGameId)
  if (!npc) return reached.map((a) => ({ pull: a.n, players: [], total: 0 }))
  const answers = await ask.tables(
    reached.map((a) => ({
      fightId: a.fightId,
      startTime: a.phaseStart(config.phase)!,
      endTime: a.end,
      dataType: 'DamageDone' as const,
      targetActorId: npc.id,
    })),
  )
  return reached.map((a, i) => {
    const players = byDamage(
      roster,
      (answers[i] ?? []).filter((x) => roster.isPlayer(x.actorId) && x.total > 0).map((x) => ({ player: x.actorId, damage: x.total })),
    )
    return { pull: a.n, players, total: players.reduce((sum, p) => sum + p.damage, 0) }
  })
}

/** A whole mechanic: `fetchExtra` = fetchPhaseDamage, `analyze` adds the moment of the phase start. */
export function phaseDamageMechanic(
  id: string,
  config: PhaseDamageConfig,
): MechanicModule<PhaseDamageRecord[], PhaseDamage[]> {
  return {
    id,
    fetchExtra: (encounter, ask) => fetchPhaseDamage(encounter, ask, config),
    analyze(encounter, extra) {
      const out: PhaseDamageRecord[] = []
      for (const d of extra ?? []) {
        const attempt = encounter.attempt(d.pull)
        const start = attempt?.phaseStart(config.phase)
        if (!attempt || start == null) continue
        out.push({ ...attempt.moment(start), players: d.players, total: d.total })
      }
      return out
    },
  }
}

// ---------------------------------------------------------------- helpers

/** A hit: a `damage` event that is not a tick. */
function isHit(e: WclEvent): boolean {
  return e.type === 'damage' && e.tick !== true
}

/** Highest damage first, ties by name. */
function byDamage(roster: Roster, list: DamageByPlayer[]): DamageByPlayer[] {
  return list.sort((a, b) => b.damage - a.damage || roster.compareByName(a.player, b.player))
}
