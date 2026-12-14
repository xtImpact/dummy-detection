/**
 * The analysed report: what the engine writes, the server stores and the UI reads.
 * Types only. Behaviour: docs/spec/encounter.md (sections 4-7), docs/architecture.md section 6.
 *
 * Rules:
 * - Players are referenced by id (report actor id); names and classes come from `roster`.
 * - Times are numbers in ms. `t` is ms since the pull start. Fields ending in `Ms` on a pull
 *   are log time (ms since the report start) unless the comment says otherwise.
 * - Boss and log abilities are referenced by id; `Report.abilities` has their names.
 *   Catalog spells (defensives, healer spells, interrupts) are stored by catalog NAME, because
 *   a catalog entry covers several ids.
 * - No links, no formatted strings, no derived flags the UI can compute.
 */

export const REPORT_SCHEMA = 1

export type Role = 'tank' | 'healer' | 'dps'

export interface Report {
  schema: typeof REPORT_SCHEMA
  /** engine fingerprint */
  engine: string
  log: {
    code: string
    /** log title, else the code */
    title: string
    /** epoch ms of the report start (0 when unknown) */
    startedAt: number
    /** epoch ms: report start + the largest pull end; 0 when the report start is 0 */
    lastPullEndedAt: number
    /** ISO time of the analysis */
    analyzedAt: string
  }
  boss: {
    /** BossModule.id */
    id: string
    /** name of the first fight, else the boss module's name */
    name: string
    encounterId: number
    difficulty: 5
  }
  /** players present in at least one pull, by name (locale-aware) */
  roster: Player[]
  /** all tanks: the log's two tanks, then each pull's tanks in pull order, without repeats */
  tanks: number[]
  /** healer list (spec encounter.md 5.1), by name */
  healers: { id: number; spec: string; pulls: number }[]
  /** by pull number */
  pulls: PullSummary[]
  survival: SurvivalData
  healing: HealingData
  /** one key per MechanicModule.id; read it with `mechanicOf(report, module)` */
  mechanics: Record<string, unknown>
  /** name of every ability id that a record of this report refers to, when the log names it */
  abilities: Record<number, string>
}

export interface Player {
  id: number
  name: string
  /** WCL spelling ('DeathKnight'); '' when unknown */
  class: string
  role: Role
  /** set for healers */
  healerSpec: string | null
  /** number of pulls the player was present in */
  pulls: number
}

export interface PullSummary {
  /** pull number, from 1 */
  n: number
  fightId: number
  kill: boolean
  /** at the end of the pull, one decimal */
  bossPct: number
  /** log time */
  startMs: number
  endMs: number
  /** player deaths in the pull */
  deaths: number
  /** ms since pull start when the wipe was called; null on kills, without a call, or outside the pull */
  wipeCalledT: number | null
  /** present players, ascending id */
  playerIds: number[]
  /** the pull's tanks (up to two), in rank order */
  tankIds: number[]
  /** ms since the pull start of the boss's scope-limit events (Ula'tek: hatched Vipers), ascending; absent without one */
  limitTs?: number[]
  /**
   * Phases the pull reached, in order of their start. Never empty: the first entry is the
   * boss's first phase at the pull start with `bossPct: null` (rulings wcl 3 and 5).
   * `bossPct` = boss health when the phase began, one decimal; null when unknown.
   */
  phases: { key: string; startMs: number; bossPct: number | null }[]
}

/** Every record that happened at a moment. */
export interface Moment {
  /** pull number */
  pull: number
  /** ms since the pull start */
  t: number
  /** player deaths in the pull strictly before the moment */
  deathsBefore: number
}

// ---------------------------------------------------------------- survival (core/survival)

export interface SurvivalData {
  /** pull order, then timeline order */
  checks: SurvivalCheck[]
  /** pull order, then player id; one row per present player */
  consumables: ConsumableUse[]
}

/**
 * A health drop below 35 % on unavoidable raid damage, or a death (spec encounter.md 6).
 * The UI derives: had a defensive = `activeDefensives.length > 0`;
 * used something = had a defensive || potionHere || healthstoneHere;
 * anything ready = `readyDefensives.length > 0` || potionReady || healthstoneReady;
 * missed = !usedSomething && anythingReady.
 */
export interface SurvivalCheck extends Moment {
  player: number
  kind: 'drop' | 'death'
  /** the hit's ability, or the killing ability; null when the event names none */
  abilityId: number | null
  /** one decimal; 0 for a death */
  healthPct: number
  /** catalog names of the defensives that were up and help against the hit's school, sorted */
  activeDefensives: string[]
  potionHere: boolean
  healthstoneHere: boolean
  /** catalog names of kit defensives that were ready, sorted */
  readyDefensives: string[]
  /** ready and not used here */
  potionReady: boolean
  healthstoneReady: boolean
  /** the player had used one earlier in this pull (up to and including this event) */
  potionUsedSoFar: boolean
  healthstoneUsedSoFar: boolean
}

export interface ConsumableUse {
  pull: number
  player: number
  potions: number
  healthstones: number
  /** how many times a defensive aura of any kind became active on the player */
  defensives: number
}

// ---------------------------------------------------------------- healing (core/healing)

export interface HealingData {
  /** pull order, then low-hit order; only pulls with healers */
  emergencies: Emergency[]
  /** pull order, then window opening order; empty when the boss has no tank hits */
  tankHits: TankHitRecord[]
}

/** An isolated drop below 35 % of a non-tank and how each living healer reacted (spec 5.5). */
export interface Emergency extends Moment {
  victim: number
  /** null when the hit has no ability id */
  abilityId: number | null
  healthPct: number
  /** distinct players with a low hit within 2 s either side, the victim included */
  concurrentLow: number
  /** died within 4500 ms */
  died: boolean
  /** ms from the hit to the victim's next death; null when they did not die later in the pull */
  timeToDeathMs: number | null
  fastestMs: number | null
  fastestHealer: number | null
  /** one per living healer other than the victim, in healer name order */
  reactions: EmergencyReaction[]
}

export interface EmergencyReaction {
  healer: number
  status: 'none' | 'cast' | 'instant'
  /** ms from the hit to the heal's start; null without a heal */
  reactionMs: number | null
  /** catalog name of the heal; null without a heal */
  spell: string | null
  external: boolean
  /** catalog names of the emergency buttons that were ready at the hit, in catalog order */
  readyButtons: string[]
  /** no heal, the victim lived, and another healer reacted within 1200 ms */
  coveredByOther: boolean
}

/** A tank-hit window and how each living healer reacted (spec encounter.md 5.6). Moment = window start. */
export interface TankHitRecord extends Moment {
  tank: number
  stacks: number
  /** ms from the window start to its end */
  durationMs: number
  /** lowest health % among the hits on the tank in the window; null without a sample */
  lowestHealthPct: number | null
  tankDied: boolean
  fastestMs: number | null
  fastestHealer: number | null
  /** one per living healer, in healer name order. Healed at all = any reaction with `healed` */
  reactions: TankHitReaction[]
}

export interface TankHitReaction {
  healer: number
  healed: boolean
  reactionMs: number | null
  /** heals on the tank in the window */
  heals: number
  external: boolean
  /** distinct catalog names in cast order, at most 4 */
  spells: string[]
}
