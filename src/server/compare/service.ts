/**
 * The seven Compare actions (spec compare.md 2.3-2.10, contracts/api.ts). Everything they
 * need from outside comes in through `CompareDeps`, so tests run on fakes.
 */
import type {
  BestPull,
  CastLog,
  CompareWindows,
  RaidDeaths,
  RosterPlayer,
  SimilarPlayers,
  SpecTopList,
  TalentTree,
} from '../../contracts/api'
import type { BossModule } from '../../contracts/boss'
import type { Role } from '../../contracts/report'
import type { WclEvent, WclTransport } from '../../contracts/wcl'
import { similarity } from '../../compare/logic/similarity'
import { metricOf } from '../../compare/logic/specs'
import { buildEntryFilter } from '../../compare/logic/talents'
import { ApiFailure } from '../module'
import { DAY, type CompareCache } from './cache'
import { castLogFields, fightOf, isFinal, playerIn, reduceCastLog, type LogMeta, type Stream } from './castlog'
import { longestAlive, pickByOutput, playedPulls, raidDeaths, type DeathFight } from './deaths'
import { isAnonymous, parseRoster, parseTalentTrees, parseTopList } from './parse'
import { META_FIELDS, filterExpression, pageEvents, reportQuery, rosterQuery, topListQuery } from './queries'

export const TALENTS_URL = 'https://www.raidbots.com/static/data/live/talents.json'
const MONTH = 30 * DAY
const TOP_LIST_AGE = 3 * DAY

export interface CompareDeps {
  wcl: WclTransport
  /** plain fetch, for the Raidbots talent data */
  fetch: typeof fetch
  now(): number
  cache: CompareCache
  /** catalog ids of trackable personal defensives (rulings compare 2) */
  personalDefensiveIds(): number[]
}

type ReportAnswer = { reportData?: { report?: Record<string, unknown> | null } | null }

async function reportOf(deps: CompareDeps, code: string, fields: string[]): Promise<Record<string, unknown>> {
  const data = await deps.wcl.graphql<ReportAnswer>(reportQuery(code, fields))
  const report = data?.reportData?.report
  if (!report) throw new Error('no access to this log')
  return report
}

/** A short stable hash for cache keys. */
export function shortHash(text: string): string {
  let hash = 5381
  for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0
  return hash.toString(36)
}

// ---------------------------------------------------------------- roster, talents, top list

export async function roster(deps: CompareDeps, code: string, fight: number): Promise<RosterPlayer[]> {
  const entry = await deps.cache.load(`roster-${code}-${fight}`, MONTH, async () => {
    const data = await deps.wcl.graphql<{ reportData?: { report?: { playerDetails?: unknown } | null } }>(rosterQuery(code, fight))
    const report = data?.reportData?.report
    if (!report) throw new Error('no access to this log')
    return parseRoster(report.playerDetails)
  })
  return entry.data
}

/** All talent trees; null when the download or parsing failed (not cached then). */
export async function talentTrees(deps: CompareDeps): Promise<Record<string, TalentTree> | null> {
  try {
    const entry = await deps.cache.load('talent-trees', TOP_LIST_AGE, async () => {
      const response = await deps.fetch(TALENTS_URL)
      if (!response.ok) throw new Error(`Raidbots answered ${response.status}`)
      return parseTalentTrees(await response.json())
    })
    return entry.data
  } catch (error) {
    console.warn(`compare: no talent data (${error instanceof Error ? error.message : String(error)})`)
    return null
  }
}

export async function topList(
  deps: CompareDeps,
  boss: BossModule,
  className: string,
  specName: string,
  refresh = false,
): Promise<SpecTopList> {
  const metric = metricOf(className, specName)
  const [entry, trees] = await Promise.all([
    deps.cache.load(
      `toplist-${boss.encounterId}-${className}-${specName}`,
      TOP_LIST_AGE,
      async () => {
        const data = await deps.wcl.graphql<{ worldData?: { encounter?: { characterRankings?: unknown } | null } }>(
          topListQuery(boss.encounterId, className, specName, metric),
        )
        const encounter = data?.worldData?.encounter
        if (!encounter) throw new Error('Warcraft Logs does not know this boss')
        return parseTopList(encounter.characterRankings)
      },
      refresh,
    ),
    talentTrees(deps),
  ])
  return {
    class: className,
    spec: specName,
    metric,
    fetchedAt: entry.fetchedAt,
    expiresAt: entry.fetchedAt + TOP_LIST_AGE,
    entries: entry.data,
    tree: trees?.[`${className}-${specName}`] ?? null,
  }
}

export const SUGGESTIONS = 15

export async function similarPlayers(
  deps: CompareDeps,
  boss: BossModule,
  code: string,
  fight: number,
  name: string,
): Promise<SimilarPlayers> {
  const players = await roster(deps, code, fight)
  const me = players.find((player) => player.name === name)
  if (!me) throw new ApiFailure(404, 'player not in this pull')
  const list = await topList(deps, boss, me.class, me.spec)
  const counts = buildEntryFilter(list.tree)
  const mine = { gear: me.gear, itemLevel: me.itemLevel, talents: me.talents, stats: me.stats }
  const candidates = list.entries
    .filter((entry) => !(entry.name === me.name && entry.server === me.server) && !isAnonymous(entry))
    .map((entry) => ({
      entry,
      score: similarity(mine, { gear: entry.gear, itemLevel: entry.itemLevel, talents: entry.talents, stats: null }, counts, false).score,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, SUGGESTIONS)
  const suggestions = await Promise.all(
    candidates.map(async ({ entry }) => {
      const theirs = await roster(deps, entry.code, entry.fightId).catch(() => [] as RosterPlayer[])
      const found = theirs.find((player) => player.name === entry.name && player.spec === me.spec)
      const stats = found && Object.keys(found.stats).length ? found.stats : null
      return {
        entry,
        stats,
        similarity: similarity(mine, { gear: entry.gear, itemLevel: entry.itemLevel, talents: entry.talents, stats }, counts),
      }
    }),
  )
  suggestions.sort((a, b) => b.similarity.score - a.similarity.score)
  return { me, suggestions }
}

// ---------------------------------------------------------------- log meta (2.5)

function normalizeMeta(raw: Record<string, unknown>): LogMeta {
  const master = (raw.masterData ?? {}) as Partial<LogMeta['masterData']>
  return {
    startTime: typeof raw.startTime === 'number' ? raw.startTime : 0,
    fights: Array.isArray(raw.fights) ? (raw.fights as LogMeta['fights']) : [],
    masterData: { actors: master.actors ?? [], abilities: master.abilities ?? [] },
  }
}

/**
 * The log meta, re-read when what we look for may be missing or still growing: a final answer
 * (found, and fetched 5 minutes after the pull ended) or a meta younger than 60 s is used as is.
 */
export async function settledMeta(
  deps: CompareDeps,
  code: string,
  final: (meta: LogMeta, fetchedAt: number) => boolean,
): Promise<LogMeta> {
  const key = `meta-${code}`
  const fetchMeta = async () => normalizeMeta(await reportOf(deps, code, [META_FIELDS]))
  const first = await deps.cache.load(key, MONTH, fetchMeta)
  if (final(first.data, first.fetchedAt) || deps.now() - first.fetchedAt < 60_000) return first.data
  return (await deps.cache.load(key, MONTH, fetchMeta, true)).data
}

// ---------------------------------------------------------------- cast log (2.6)

export async function castLog(
  deps: CompareDeps,
  code: string,
  fightId: number,
  name: string,
  server: string | undefined,
  role: Role,
): Promise<CastLog> {
  const find = (meta: LogMeta) => {
    const fight = fightOf(meta, fightId)
    const player = fight ? playerIn(meta, fight, name, server) : undefined
    return { fight, player }
  }
  const meta = await settledMeta(deps, code, (m, fetchedAt) => {
    const found = find(m)
    return found.player !== undefined && isFinal(m, fetchedAt, found.fight)
  })
  const { fight, player } = find(meta)
  if (!fight || player === undefined) throw new ApiFailure(404, 'player not in this pull')
  const entry = await deps.cache.load(`castlog-${role}-${code}-${fight.id}-${player}-${fight.endTime}`, MONTH, async () => {
    const { events } = await pageEvents(deps.wcl, code, castLogFields(fight, player, role), 12)
    return reduceCastLog({ code, meta, fight, player, playerName: name, role, streams: events as Record<Stream, WclEvent[]> })
  })
  const trackable = new Set(deps.personalDefensiveIds())
  const personalDefensiveIds = Object.keys(entry.data.abilities)
    .map(Number)
    .filter((id) => trackable.has(id))
  return { ...entry.data, personalDefensiveIds }
}

// ---------------------------------------------------------------- windows (2.7, rulings compare 1)

const ALIASES_PER_REQUEST = 32

export async function compareWindows(deps: CompareDeps, boss: BossModule, code: string, fights: number[]): Promise<CompareWindows> {
  const rule = boss.compareWindows
  if (!rule) return { label: null, byFight: {} }
  const meta = await settledMeta(deps, code, (m, fetchedAt) => fights.every((id) => isFinal(m, fetchedAt, fightOf(m, id))))
  const filter = filterExpression(rule.filter)
  const ruleKey = shortHash(filter)
  const byFight: CompareWindows['byFight'] = {}
  const missing: { fight: NonNullable<ReturnType<typeof fightOf>>; key: string }[] = []
  const eventsOf = new Map<number, WclEvent[]>()
  for (const id of fights) {
    const fight = fightOf(meta, id)
    if (!fight) {
      byFight[id] = []
      continue
    }
    const key = `windows-${boss.id}-${ruleKey}-${code}-${fight.id}-${fight.endTime}`
    const stored = await deps.cache.peek<WclEvent[]>(key, MONTH)
    if (stored) eventsOf.set(fight.id, stored.data)
    else missing.push({ fight, key })
  }
  for (let i = 0; i < missing.length; i += ALIASES_PER_REQUEST) {
    const group = missing.slice(i, i + ALIASES_PER_REQUEST)
    const { events } = await pageEvents(
      deps.wcl,
      code,
      group.map(({ fight }) => ({
        alias: `w${fight.id}`,
        fights: [fight.id],
        startTime: fight.startTime,
        endTime: fight.endTime,
        args: filter ? `filterExpression: ${JSON.stringify(filter)}` : '',
      })),
    )
    for (const { fight, key } of group) {
      const list = events[`w${fight.id}`] ?? []
      await deps.cache.write(key, list)
      eventsOf.set(fight.id, list)
    }
  }
  for (const id of fights) {
    const fight = fightOf(meta, id)
    if (!fight) continue
    byFight[id] = rule.find(eventsOf.get(fight.id) ?? [], { startTime: fight.startTime, endTime: fight.endTime })
  }
  return { label: rule.label, byFight }
}

// ---------------------------------------------------------------- raid deaths, best pull (2.8)

const fightsField = (fights: number[]) => `fights(fightIDs: [${fights.join(', ')}]) { id startTime endTime friendlyPlayers }`

export async function deaths(deps: CompareDeps, code: string, fights: number[], until: number): Promise<RaidDeaths> {
  const last = fights[fights.length - 1]
  const entry = await deps.cache.load(`deaths-${code}-${fights.length}-${last}-${until}`, MONTH, async () => {
    const { events, first } = await pageEvents(
      deps.wcl,
      code,
      [{ alias: 'deaths', fights, startTime: 0, endTime: 999_999_999, args: 'dataType: Deaths' }],
      Number.POSITIVE_INFINITY,
      fightsField(fights),
    )
    const found = Array.isArray(first.fights) ? (first.fights as DeathFight[]) : []
    return raidDeaths(found, events.deaths)
  })
  return entry.data
}

export async function bestPull(
  deps: CompareDeps,
  code: string,
  fights: number[],
  until: number,
  player: number,
  specId: number,
  role: Role,
): Promise<BestPull | null> {
  const last = fights[fights.length - 1]
  const key = `bestpull-${role}-${code}-${player}-${specId}-${fights.length}-${last}-${until}`
  const entry = await deps.cache.load(key, MONTH, async (): Promise<BestPull | null> => {
    const died = await deaths(deps, code, fights, until)
    const { events } = await pageEvents(deps.wcl, code, [
      { alias: 'info', fights, startTime: 0, endTime: 999_999_999, args: `dataType: CombatantInfo, sourceID: ${player}` },
    ])
    const tied = longestAlive(playedPulls(fights, died, events.info, player, specId))
    if (!tied.length) return null
    if (tied.length === 1) return { fightId: tied[0].fightId, aliveMs: tied[0].aliveMs }
    const dataType = role === 'healer' ? 'Healing' : 'DamageDone'
    const report = await reportOf(
      deps,
      code,
      tied.map((pull, index) => `t${index}: table(fightIDs: [${pull.fightId}], dataType: ${dataType}, sourceID: ${player})`),
    )
    const totals = tied.map((_, index) => {
      const table = report[`t${index}`] as { data?: { entries?: { total?: number }[] } } | undefined
      return (table?.data?.entries ?? []).reduce((sum, row) => sum + (typeof row.total === 'number' ? row.total : 0), 0)
    })
    const best = pickByOutput(tied, totals)
    return { fightId: best.fightId, aliveMs: best.aliveMs }
  })
  return entry.data
}
