/**
 * Warcraft Logs side of the contracts: what a downloaded log looks like to the engine.
 * Types only. Behaviour: docs/spec/wcl.md.
 *
 * Times: `LogBundle.startTime` is epoch ms. Every other time (fights, phase transitions,
 * events) is "log time": ms since the start of the report.
 */

// ---------------------------------------------------------------- raw events

/**
 * One Warcraft Logs event, kept whole (every field WCL sent). The named fields are the ones
 * the engine reads; WCL's own spelling is kept on events.
 * `type` is WCL's event type: 'damage', 'cast', 'begincast', 'interrupt', 'death',
 * 'applybuff', 'removebuff', 'refreshbuff', 'applybuffstack', 'applydebuff',
 * 'applydebuffstack', 'removedebuff', 'empowerstart', 'heal', 'combatantinfo', ...
 */
export interface WclEvent {
  timestamp: number
  type: string
  /** fight id; the fetcher drops events without one */
  fight: number
  sourceID?: number
  sourceInstance?: number
  targetID?: number
  targetInstance?: number
  abilityGameID?: number
  /** on `interrupt`: the interrupted ability */
  extraAbilityGameID?: number
  killerID?: number
  killingAbilityGameID?: number
  amount?: number
  absorbed?: number
  overkill?: number
  tick?: boolean
  supportID?: number
  subtractsFromSupportedActor?: boolean
  stack?: number
  /** only on streams fetched with resources: health of the actor that was hit */
  hitPoints?: number
  maxHitPoints?: number
  /** 1 = source, 2 = target (rulings wcl 2) */
  resourceActor?: number
  [other: string]: unknown
}

// ---------------------------------------------------------------- master data

export interface LogActor {
  /** report actor id (what events carry in sourceID / targetID) */
  id: number
  /** game id (NPC id); null when WCL gives none */
  gameId: number | null
  name: string
  /** 'Player', 'NPC', 'Pet', ... */
  type: string
  /** class of a player in WCL spelling ('DeathKnight'); '' otherwise */
  subType: string
  /** report actor id of the owner, for pets */
  petOwner: number | null
}

export interface LogAbility {
  gameId: number
  name: string
  /** damage school bit mask (1 = physical); null when WCL gives none */
  school: number | null
}

export interface LogFight {
  id: number
  name: string
  /** log time */
  startTime: number
  endTime: number
  kill: boolean
  /** percentages as WCL gives them (71.4), null when missing */
  bossPercentage: number | null
  fightPercentage: number | null
  /** report actor ids; null when WCL sent no list */
  friendlyPlayers: number[] | null
  /** WCL phase id and log time, sorted by startTime then id */
  phaseTransitions: { id: number; startTime: number }[]
  /** log time; null when no wipe was called */
  wipeCalledTime: number | null
}

// ---------------------------------------------------------------- requests

/**
 * What a mechanic needs in the attempt timeline. The fetch planner merges the requests of
 * all mechanics into the streams of `LogStreams` (spec wcl.md 3.4).
 *
 * - `ability`: every event type of these ability ids. With `withTargetHealth` the DAMAGE of
 *   these ids is fetched with resources (stream `hitsWithHealth`) instead of plain.
 * - `abilityNamed`: the same for every ability whose lower-cased name contains one of the parts.
 * - `meleeFrom`: melee hits (ability 1) from NPCs with these names.
 * - `npcDeaths`: death events of NPCs with these names.
 * - `damageToNpc`: all damage done to that NPC, only in pulls that reached the phase (phase key).
 *
 * Always fetched, without a request: player deaths, low-health hits, every `interrupt`
 * event, defensive auras, consumable and interrupt casts, healer casts.
 */
export type EventRequest =
  | { stream: 'ability'; ids: number[]; withTargetHealth?: boolean }
  | { stream: 'abilityNamed'; contains: string[] }
  | { stream: 'meleeFrom'; npcNames: string[] }
  | { stream: 'npcDeaths'; npcNames: string[] }
  | { stream: 'damageToNpc'; npcGameId: number; reachedPhase: string }

/**
 * Everything the fetcher needs to know to download a log. Built by the engine
 * (`planFetch(boss)`, src/engine/analyze.ts) so that `src/wcl` imports contracts only.
 */
export interface FetchPlan {
  encounterId: number
  /** whose health is "boss %" at a phase change */
  bossNpcGameIds: number[]
  phases: { key: string; wclId: number }[]
  /** union of the mechanics' requests, in mechanic order (the order of `damageToNpc` matters) */
  requests: EventRequest[]
  /** unavoidable raid damage ids (survival triggers) */
  raidDamageIds: number[]
  /**
   * Class catalog. The fetcher keeps only ids that occur in the log's ability table, and adds
   * abilities matched by a name part (spec encounter.md 2.4).
   */
  catalog: {
    defensiveAuraIds: number[]
    interruptIds: number[]
    consumableIds: number[]
    consumableNameParts: string[]
    healerSpellIds: number[]
  }
}

// ---------------------------------------------------------------- the bundle

/**
 * Named event streams of a log. Each holds the events of all pulls in WCL's order; the
 * engine splits them by `fight` and merges them into the attempt timeline in THIS order
 * (spec encounter.md 1.3). `lowHealthHits` and `healerCasts` are also read on their own.
 * Duplicates across streams are kept.
 */
export interface LogStreams {
  /** WCL Deaths data type */
  deaths: WclEvent[]
  /** damage of `withTargetHealth` abilities, with hitPoints / maxHitPoints */
  hitsWithHealth: WclEvent[]
  /** the merged boss stream (spec wcl.md 3.4, clauses 1-7) */
  bossRequested: WclEvent[]
  /** every hit that left a friendly below 35 %, with health; unfiltered */
  lowHealthHits: WclEvent[]
  /** one entry per `damageToNpc` request, in request order */
  damageToNpc: { npcGameId: number; events: WclEvent[] }[]
  /** aura events of the defensive catalog (chunks concatenated in chunk order) */
  defensiveAuras: WclEvent[]
  /** `cast` and `begincast` of the healers' catalog spells; not part of the timeline */
  healerCasts: WclEvent[]
}

export interface LogBundle {
  code: string
  /** falls back to the code */
  title: string
  /** epoch ms of the report start; 0 when unknown */
  startTime: number
  /** epoch ms */
  endTime: number
  /** Mythic fights of the boss, sorted by startTime (stable); pull number = index + 1 */
  fights: LogFight[]
  /** in WCL's master-data order */
  actors: LogActor[]
  abilities: LogAbility[]
  /** healers of each fight with their spec for that fight (spec wcl.md 3.5); empty = no healers */
  healers: { fightId: number; healers: { id: number; name: string; spec: string }[] }[]
  streams: LogStreams
  /**
   * Boss health when each phase after the first began (spec wcl.md 4, rulings wcl 5).
   * One entry per fight and phase transition that was asked; `bossPct` null = no sample found.
   */
  phaseHealth: { fightId: number; wclPhaseId: number; startTime: number; bossPct: number | null }[]
}

// ---------------------------------------------------------------- questions asked after the download

/** A structured filter; the client writes the WCL filter expression. All parts are AND-ed. */
export interface EventFilter {
  abilityIds?: number[]
  /** `ability.id > n` */
  abilityIdAbove?: number
  /** WCL event types */
  types?: string[]
  /** `isTick = false` */
  noTicks?: boolean
  /** NPC game ids of the target (`target.id in (...)`) */
  targetGameIds?: number[]
}

export type WclDataType =
  | 'All'
  | 'Casts'
  | 'DamageDone'
  | 'DamageTaken'
  | 'Healing'
  | 'Buffs'
  | 'Debuffs'
  | 'Deaths'
  | 'CombatantInfo'

/** One `table(...)` question: damage (or healing) per actor in a window of one fight. */
export interface TableRequest {
  fightId: number
  /** log time */
  startTime: number
  endTime: number
  dataType: 'DamageDone' | 'Healing'
  /** report actor id of the target (argument `targetID`) */
  targetActorId?: number
  /** report actor id of the source (argument `sourceID`) */
  sourceActorId?: number
}

/** Entries with an id and total > 0; totals rounded to whole numbers (half up). */
export type TableAnswer = { actorId: number; total: number }[]

/** One windowed `events(...)` question on one fight, friendlies. Always paged to the end. */
export interface WindowEventsRequest {
  fightId: number
  startTime: number
  endTime: number
  dataType: WclDataType
  targetActorId?: number
  sourceActorId?: number
  includeResources?: boolean
  filter?: EventFilter
}

/**
 * How a mechanic's `fetchExtra` asks Warcraft Logs. Both calls batch their questions into
 * aliased fields (32 per request), go through the answer store, and return one answer per
 * question in the same order. A question with no answer gives an empty list.
 */
export interface AskReport {
  tables(requests: TableRequest[]): Promise<TableAnswer[]>
  events(requests: WindowEventsRequest[]): Promise<WclEvent[][]>
}

/**
 * The lowest level of the client: send GraphQL text, get `data` back. Handles the token,
 * the 401 retry, the concurrency limit and 429 back-off. Never uses the answer store.
 * Throws an Error with a readable message on failure. Compare's server code uses this.
 */
export interface WclTransport {
  graphql<T = unknown>(query: string): Promise<T>
}
