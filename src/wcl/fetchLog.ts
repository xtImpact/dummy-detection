/**
 * The log download (spec wcl.md 3): report fields, fights, healers, the seven streams of
 * `LogStreams` and the boss health at phase changes.
 */
import type { FetchPlan, LogBundle, LogFight, LogStreams } from '../contracts/wcl'
import type { WclClient } from './client'
import { parseReportInfo } from './info'
import { fetchPhaseHealth } from './phaseHealth'
import type { EventsQuery, ReportClient } from './report'
import { healerCastsQuery, planStreams, streamLists } from './streams'

/** Full-log streams are large: one stream page per request (aliasing is for small questions). */
const STREAM_BATCH = 1

type Healer = { id: number; name: string; specs: { spec: string; count: number }[] }

/** `playerDetails` answer → its healers (spec wcl.md 3.5). */
export function healersOf(answer: unknown): Healer[] {
  const list = (answer as { data?: { playerDetails?: { healers?: unknown } } } | null)?.data?.playerDetails?.healers
  if (!Array.isArray(list)) return []
  const healers: Healer[] = []
  for (const raw of list as Record<string, unknown>[]) {
    if (typeof raw?.id !== 'number') continue
    const specs = Array.isArray(raw.specs)
      ? (raw.specs as Record<string, unknown>[]).map((entry) => ({
          spec: typeof entry?.spec === 'string' ? entry.spec : '',
          count: typeof entry?.count === 'number' ? entry.count : 0,
        }))
      : []
    healers.push({ id: raw.id, name: typeof raw.name === 'string' ? raw.name : '', specs })
  }
  return healers
}

const withSpec = (healers: Healer[]) => healers.map((h) => ({ id: h.id, name: h.name, spec: h.specs[0]?.spec ?? '' }))

/** Healers per fight (spec wcl.md 3.5) and the sorted healer names for `healerCasts`. */
export async function fetchHealers(
  report: ReportClient,
  fights: LogFight[],
): Promise<{ healers: LogBundle['healers']; names: string[] }> {
  const [all] = await report.fields([{ kind: 'playerDetails', fightIds: fights.map((f) => f.id), combatantInfo: false }])
  const everyone = healersOf(all)
  if (everyone.length === 0) return { healers: [], names: [] }
  const names = [...new Set(everyone.map((h) => h.name).filter((name) => name !== ''))].sort()

  const inEveryFight = everyone.every((h) => h.specs.reduce((sum, s) => sum + s.count, 0) >= fights.length)
  if (inEveryFight) {
    const same = withSpec(everyone)
    return { healers: fights.map((fight) => ({ fightId: fight.id, healers: same.map((h) => ({ ...h })) })), names }
  }
  const answers = await report.fields(
    fights.map((fight) => ({ kind: 'playerDetails', fightIds: [fight.id], combatantInfo: false })),
  )
  return {
    healers: fights.map((fight, i) => ({ fightId: fight.id, healers: withSpec(healersOf(answers[i])) })),
    names,
  }
}

export async function fetchLog(client: WclClient, code: string, plan: FetchPlan): Promise<LogBundle> {
  const report = client.report(code)
  const [rawInfo] = await report.fields([{ kind: 'report', encounterId: plan.encounterId }])
  const info = parseReportInfo(code, rawInfo)
  if (info.fights.length === 0) {
    throw new Error(`Warcraft Logs report ${code} has no Mythic pulls of this boss`)
  }
  const { fights } = info
  const lists = streamLists(plan, info.abilities)
  const planned = planStreams(plan, lists, fights)

  const streamPart = async (): Promise<Omit<LogStreams, 'healerCasts'>> => {
    const queries: EventsQuery[] = [
      planned.deaths,
      planned.lowHealthHits,
      planned.bossRequested,
      ...(planned.hitsWithHealth ? [planned.hitsWithHealth] : []),
      ...planned.defensiveAuras,
      ...planned.damageToNpc.flatMap((entry) => (entry.query ? [entry.query] : [])),
    ]
    const answers = await report.eventsMany(queries, { batch: STREAM_BATCH })
    let next = 0
    const take = () => answers[next++]
    const deaths = take()
    const lowHealthHits = take()
    const bossRequested = take()
    const hitsWithHealth = planned.hitsWithHealth ? take() : []
    const defensiveAuras = planned.defensiveAuras.flatMap(() => take())
    const damageToNpc = planned.damageToNpc.map((entry) => ({
      npcGameId: entry.npcGameId,
      events: entry.query ? take() : [],
    }))
    return { deaths, hitsWithHealth, bossRequested, lowHealthHits, damageToNpc, defensiveAuras }
  }

  const healerPart = async () => {
    const { healers, names } = await fetchHealers(report, fights)
    const query = healerCastsQuery(fights, names, lists.healerSpellIds)
    const healerCasts = query ? await report.events(query, { batch: STREAM_BATCH }) : []
    return { healers, healerCasts }
  }

  const [streams, healerData, phaseHealth] = await Promise.all([
    streamPart(),
    healerPart(),
    fetchPhaseHealth(report, plan, fights),
  ])

  return {
    code,
    title: info.title,
    startTime: info.startTime,
    endTime: info.endTime,
    fights,
    actors: info.actors,
    abilities: info.abilities,
    healers: healerData.healers,
    streams: { ...streams, healerCasts: healerData.healerCasts },
    phaseHealth,
  }
}
