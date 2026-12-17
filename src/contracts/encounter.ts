/**
 * The encounter model that mechanics code against. Types only; `src/engine/encounter`
 * implements it (`buildEncounter(bundle, boss)`). Behaviour: docs/spec/encounter.md 3 and 4.
 *
 * Every time passed to or returned by these interfaces is LOG TIME (ms since the report
 * start, what events carry in `timestamp`) unless it is called `t`. Use `attempt.moment(time)`
 * to turn a log time into the `{ pull, t, deathsBefore }` of a record.
 */
import type { BossModule } from './boss'
import type { Moment } from './report'
import type { LogActor, WclEvent } from './wcl'

export type School = 'physical' | 'magic' | 'any'

/** Name, class and ownership questions. One per log. */
export interface Roster {
  /** every Player actor of the log (present in a pull or not), ascending id */
  readonly playerIds: readonly number[]
  /** true when the actor exists and its type is Player. Pets and NPCs are never players */
  isPlayer(actorId: number | null | undefined): boolean
  actor(actorId: number | null | undefined): LogActor | undefined
  /** actor name; '' when unknown */
  name(actorId: number | null | undefined): string
  /** class of a player in WCL spelling; '' when unknown or not a player */
  classOf(actorId: number | null | undefined): string
  /** pet credit: a player → itself; an actor whose petOwner is a player → that owner; else null */
  ownerOf(actorId: number | null | undefined): number | null
  /** the first actor in ascending report-id order with that game id */
  npcByGameId(gameId: number): LogActor | undefined
  gameIdOf(actorId: number | null | undefined): number | null
  /** the actor's name is exactly one of these */
  isNamed(actorId: number | null | undefined, names: readonly string[]): boolean
  /** locale-aware order of two actors' names (spec encounter.md 6.4) */
  compareByName(a: number, b: number): number
  /** a copy sorted with `compareByName` (stable) */
  sortedByName(ids: Iterable<number>): number[]
}

/** A player death of an attempt, one per (player, time). */
export interface Death {
  player: number
  time: number
  killerId: number | null
  killingAbilityId: number | null
}

export interface AttemptPhase {
  /** PhaseDef.key */
  key: string
  wclId: number
  /** log time */
  start: number
}

/** A player who could interrupt, with the catalog name of the interrupt in their kit. */
export interface KickerRef {
  player: number
  spell: string
}

export interface ReadyState {
  /** catalog names of ready kit defensives that help against the school, sorted */
  defensives: string[]
  potion: boolean
  healthstone: boolean
}

/**
 * Walks one attempt's timeline (spec encounter.md 3.2). Each user makes its own with
 * `attempt.cooldowns()` and feeds it EVERY timeline event, in order, before asking about
 * that event's moment.
 */
export interface CooldownTracker {
  feed(event: WclEvent): void
  /**
   * Catalog names of the defensives up on the player that help against the school, sorted.
   * `vsTankHit` leaves out the auras marked "not vs tank hits" (Bear Form, Ignore Pain, Blood Shield).
   */
  activeDefensives(player: number, school: School, options?: { vsTankHit?: boolean }): string[]
  ready(player: number, time: number, school: School): ReadyState
  /**
   * Of these players, by name: those with an interrupt in their kit who are alive at `time`,
   * split into ready and on cooldown.
   */
  kickers(players: Iterable<number>, time: number): { ready: KickerRef[]; onCooldown: KickerRef[] }
  /** counts so far in this attempt */
  counts(player: number): { potions: number; healthstones: number; defensives: number }
}

/** One pull. */
export interface Attempt {
  /** pull number, from 1 */
  readonly n: number
  readonly fightId: number
  readonly kill: boolean
  /** at the end, one decimal */
  readonly bossPct: number
  readonly start: number
  readonly end: number
  /** ms since pull start; null when no wipe was called inside the pull, and on kills */
  readonly wipeCalledT: number | null

  // ---- events
  /** the timeline: all streams merged, stable by time (spec encounter.md 1.3) */
  readonly events: readonly WclEvent[]
  /** this pull's unfiltered low-health hits, stable by time; not all of them are in `events` */
  readonly lowHealthHits: readonly WclEvent[]
  /** this pull's healer casts, stable by time; not in `events` */
  readonly healerCasts: readonly WclEvent[]

  // ---- presence
  /** present players, ascending id */
  readonly players: readonly number[]
  isPresent(player: number): boolean
  /** the fight's friendly-player list restricted to players; null when WCL sent none */
  readonly friendlyPlayers: readonly number[] | null

  // ---- life and death
  /** player deaths in timeline order, the first event per (player, time) */
  readonly deaths: readonly Death[]
  /** deaths strictly before `time` */
  deathsBefore(time: number): number
  /** the player's first death with from ≤ time ≤ to */
  firstDeathBetween(player: number, from: number, to: number): Death | undefined
  diedBetween(player: number, from: number, to: number): boolean
  /** dead at `time`: a death strictly before it and no sign of life since (death + 1000 ms) */
  isDeadAt(player: number, time: number): boolean
  /** ms of [from, to] the player was not dead: a death lasts until the first sign of life after death + 1000 ms */
  aliveMs(player: number, from: number, to: number): number
  /** after a death at `deathTime`: the first sign of life after deathTime + 1000 ms (a battle res), or null */
  aliveAgainAt(player: number, deathTime: number): number | null
  /** overkill > 0, or the target died within 50 ms either side */
  isLethal(hit: WclEvent): boolean
  /** health % of a hit with resources, one decimal; null when the event carries no health */
  healthPct(hit: WclEvent): number | null

  // ---- phases
  /** transitions of known phases by start; the first phase at the pull start is always first */
  readonly phases: readonly AttemptPhase[]
  /** phase key in effect at `time` (the last transition with start ≤ time) */
  phaseAt(time: number): string
  /** start of the first transition into that phase; null when the pull never got there */
  phaseStart(phaseKey: string): number | null
  /**
   * `[start, end)`: from the phase start to the earliest later transition into another
   * phase, or the pull end. Null when the pull never got there.
   */
  phaseWindow(phaseKey: string): { start: number; end: number } | null

  // ---- tanks and healers
  /** up to two, in rank order */
  readonly tanks: readonly number[]
  isTank(player: number): boolean
  /** the first pull tank who is not this player; null when there is none */
  otherTank(player: number): number | null
  /** this pull's healers with their spec, by name; empty = the pull has no healers */
  readonly healers: readonly { id: number; spec: string }[]

  // ---- records
  /** `{ pull, t, deathsBefore }` of a log time */
  moment(time: number): Moment
  /** a new cooldown tracker for this attempt */
  cooldowns(): CooldownTracker
}

/** One log of one boss. */
export interface Encounter {
  readonly code: string
  readonly title: string
  /** epoch ms of the report start */
  readonly startedAt: number
  readonly boss: BossModule
  readonly roster: Roster
  /** by pull number */
  readonly attempts: readonly Attempt[]
  attempt(n: number): Attempt | undefined

  /** the two highest-ranked tanks of the whole log */
  readonly logTanks: readonly number[]
  /** log tanks, then each pull's tanks in pull order, without repeats */
  readonly allTanks: readonly number[]

  // ---- abilities
  abilityName(abilityId: number | null | undefined): string | undefined
  /** ids of the log's abilities whose lower-cased name contains one of the lower-case parts */
  abilityIdsNamed(nameParts: readonly string[]): number[]
  /** the ability is one of `ids`, or its lower-cased name contains one of `nameContains` */
  abilityMatches(
    abilityId: number | null | undefined,
    match: { ids?: readonly number[]; nameContains?: readonly string[] },
  ): boolean
  /** damage school of an ability (spec encounter.md 2.2) */
  schoolOf(abilityId: number | null | undefined): School

  /** the interrupt in a player's kit (catalog name, cooldown); null when they have none */
  interruptOf(player: number): { spell: string; cooldownMs: number } | null
}
