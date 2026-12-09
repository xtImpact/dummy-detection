/**
 * The local server's HTTP API: every endpoint with its request and response.
 * Types and path constants only. Behaviour: docs/spec/wcl.md 5 and 6, docs/spec/compare.md 2.
 *
 * All answers are JSON with `Cache-Control: no-store`. A failure answers `ApiError` with:
 * 400 invalid parameter or code · 403 changing request from a non-local host · 404 unknown
 * log, action or player · 405 method · 502 Warcraft Logs or analysis failed · 503 keys
 * missing from `.env`.
 */
import type { Report, Role } from './report'

export interface ApiError {
  error: string
}

/** A report code: 10-24 ASCII letters and digits. */
export const REPORT_CODE_PATTERN = /^[A-Za-z0-9]{10,24}$/

export const API = {
  logs: '/api/logs',
  log: (code: string) => `/api/logs/${code}`,
  logStatus: (code: string) => `/api/logs/${code}/status`,
  compare: (action: CompareAction) => `/api/compare/${action}`,
} as const

// ---------------------------------------------------------------- logs

/** One stored log, for the home screen and the sidebar. */
export interface StoredLog {
  code: string
  title: string
  /** BossModule.id */
  bossId: string
  /** epoch ms of the report start */
  startedAt: number
  /** epoch ms */
  lastPullEndedAt: number
  pulls: number
  kills: number
  /** lowest end-of-pull boss % of all pulls; null without pulls */
  bestPct: number | null
  /** ISO */
  analyzedAt: string
  pinned: boolean
  /** epoch ms; null when never opened */
  lastOpenedAt: number | null
  /** epoch ms; null when pinned or never opened */
  expiresAt: number | null
  /** analysed by another engine fingerprint (or none) */
  outdated: boolean
}

/** `GET /api/logs` — newest report start first. Deletes expired logs first. */
export interface LogsResponse {
  logs: StoredLog[]
}

/**
 * `GET /api/logs/<code>` → `Report`.
 * - no query: the stored report; if none is stored, download and analyse.
 * - `reanalyze=1`: analyse again, using stored answers where they exist.
 * - `refresh=1`: analyse again, asking Warcraft Logs for everything.
 */
export interface LogQuery {
  reanalyze?: '1'
  refresh?: '1'
}
export type LogResponse = Report

/** `GET /api/logs/<code>/status` — cheap live check, never from the answer store. */
export interface LogStatus {
  code: string
  title: string
  /** epoch ms of the report start */
  startedAt: number
  pulls: number
  lastPull: { fightId: number; n: number; bossPct: number; kill: boolean } | null
  /** epoch ms (spec wcl.md 5.1) */
  lastPullEndedAt: number
  /** "pulls:lastFightId:lastFightEnd"; equal versions mean nothing new */
  version: string
  /** ISO, whole seconds, UTC */
  checkedAt: string
  /** from today and the last pull ended at most 45 min ago */
  live: boolean
  /** one decimal; 9999 without a reference time */
  minutesSince: number
}

/** `PATCH /api/logs/<code>` — body; also marks the log opened. `{}` = just "opened". */
export interface LogPatch {
  pinned?: boolean
}
export type LogPatchResponse = StoredLog

/** `DELETE /api/logs/<code>` */
export interface LogDeleteResponse {
  deleted: true
}

// ---------------------------------------------------------------- compare

export type CompareAction = 'roster' | 'toplist' | 'similar' | 'castlog' | 'windows' | 'deaths' | 'bestpull'

/** Query parameters of each `GET /api/compare/<action>`. All values are strings in the URL. */
export interface CompareQueries {
  roster: { code: string; fight: number }
  toplist: { boss: string; class: string; spec: string; refresh?: '1' }
  similar: { boss: string; code: string; fight: number; name: string }
  castlog: { code: string; fight: number; name: string; server?: string; role: Role }
  /** `fights`: comma-separated fight ids */
  windows: { boss: string; code: string; fights: string }
  /** `fights`: every pull of the log in report order; `until`: epoch ms the last pull ended (0 unknown) */
  deaths: { code: string; fights: string; until: number }
  bestpull: { code: string; fights: string; until: number; player: number; spec: number; role: Role }
}

export interface CompareResponses {
  roster: RosterPlayer[]
  toplist: SpecTopList
  similar: SimilarPlayers
  castlog: CastLog
  windows: CompareWindows
  deaths: RaidDeaths
  bestpull: BestPull | null
}

export interface GearItem {
  /** WCL slot index */
  slot: number
  id: number
  name: string
  icon: string
  itemLevel: number
  /** item bonus ids (upgrade track, sockets, …), for the Wowhead tooltip */
  bonusIds?: number[]
  /** permanent enchant id */
  enchant?: number
  /** gem item ids */
  gems?: number[]
}

export interface TalentPick {
  /** talent entry id */
  entry: number
  points: number
}

/** A player of one pull with gear, stats and talents (spec compare.md 2.9). */
export interface RosterPlayer {
  actorId: number
  name: string
  server: string
  /** WCL spelling without spaces */
  class: string
  spec: string
  role: Role
  itemLevel: number
  /** stat name → value; empty when the log has no combatant info */
  stats: Record<string, number>
  gear: GearItem[]
  talents: TalentPick[]
}

export interface TopListEntry {
  rank: number
  name: string
  server: string
  region: string
  /** DPS or HPS, rounded */
  amount: number
  durationMs: number
  itemLevel: number
  /** the kill; a code starting with 'a:' is anonymous and cannot be opened */
  code: string
  fightId: number
  gear: GearItem[]
  talents: TalentPick[]
}

export interface TalentNode {
  id: number
  tree: 'class' | 'hero' | 'spec'
  heroTree: string | null
  x: number
  y: number
  maxPoints: number
  choice: boolean
  entries: { id: number; name: string; spellId: number | null; icon: string }[]
  next: number[]
}

export interface TalentTree {
  /** hero-tree choice entry id → hero tree name */
  heroEntries: Record<number, string>
  /** class nodes, hero nodes, spec nodes */
  nodes: TalentNode[]
}

export interface SpecTopList {
  class: string
  spec: string
  metric: 'dps' | 'hps'
  /** epoch ms */
  fetchedAt: number
  expiresAt: number
  entries: TopListEntry[]
  /** null when the talent data could not be loaded */
  tree: TalentTree | null
}

/** Similarity of another player to me, parts in 0..1 (spec compare.md 5). */
export interface Similarity {
  score: number
  gear: number
  itemLevel: number
  talents: number
  /** null when either side lacks Crit, Haste or Mastery */
  stats: number | null
  sharedItems: number
  comparableItems: number
  sharedTrinkets: number
  /** other − mine */
  itemLevelDiff: number
}

export interface SimilarPlayers {
  me: RosterPlayer
  /** up to 15, best score first */
  suggestions: { entry: TopListEntry; stats: Record<string, number> | null; similarity: Similarity }[]
}

export type AuraChange = 'apply' | 'stackUp' | 'stackDown' | 'remove' | 'refresh'

/**
 * Everything one player did in one pull (spec compare.md 2.6). `t` = ms since pull start.
 * A target string is "<actor id>.<instance or 0>".
 */
export interface CastLog {
  code: string
  fightId: number
  /** log time */
  fightStart: number
  playerId: number
  playerName: string
  role: Role
  durationMs: number
  kill: boolean
  phases: { id: number; t: number }[]
  specId: number
  /** `t` of the player's first death, else the pull duration */
  aliveUntil: number
  casts: { t: number; start: number | null; abilityId: number; target: string | null }[]
  /** own buffs, enemy debuffs and ally buffs, stable by `t` */
  auras: {
    t: number
    change: AuraChange
    auraId: number
    stacks: number
    source: number
    /** '' for own buffs */
    target: string
    kind: 'own' | 'enemy' | 'ally'
  }[]
  damage: { t: number; abilityId: number; amount: number; tick: boolean; pet: boolean }[]
  /** healers only */
  healing: { t: number; abilityId: number; amount: number; tick: boolean; pet: boolean; overheal: number; target: string }[]
  /** tanks only */
  hitsTaken: { t: number; abilityId: number; amount: number; tick: boolean; unmitigated: number; attacker: string }[]
  buffsAtPull: { auraId: number; stacks: number }[]
  /** only the ids that occur above */
  abilities: Record<number, { name: string; icon: string }>
  /** ids among `abilities` that the spell catalog marks as trackable personal defensives (rulings compare 2) */
  personalDefensiveIds: number[]
}

/** Windows of each asked fight, ms since that pull's start, in order (spec compare.md 2.7). */
export interface CompareWindows {
  /** BossModule.compareWindows.label; null when the boss has no such windows */
  label: string | null
  byFight: Record<number, { start: number; end: number }[]>
}

/** fight id → pull duration and player deaths by `t` (spec compare.md 2.8). */
export type RaidDeaths = Record<number, { durationMs: number; deaths: { player: number; t: number }[] }>

export interface BestPull {
  fightId: number
  aliveMs: number
}
