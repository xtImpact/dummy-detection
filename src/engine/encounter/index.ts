/**
 * The encounter model of one log (spec encounter.md 1.3, 3, 4; rulings wcl 3 and 4).
 * Pure: everything is computed from the bundle and the boss.
 */
import type { BossModule } from '../../contracts/boss'
import type { Attempt, AttemptPhase, Death, Encounter, Roster, School } from '../../contracts/encounter'
import type { Moment } from '../../contracts/report'
import type { LogAbility, LogBundle, LogFight, WclEvent } from '../../contracts/wcl'
import { buildKits, createTracker, type Kits } from '../core/cooldowns'
import { buildRoster } from './roster'

const MELEE = 1

/** The bundle each encounter was built from (facts the Encounter interface does not carry). */
const sources = new WeakMap<Encounter, LogBundle>()

/** The bundle `buildEncounter` built this encounter from: boss health at phase changes, fight names. */
export function sourceBundle(encounter: Encounter): LogBundle | undefined {
  return sources.get(encounter)
}

/** Builds the encounter model of one log (spec encounter.md 1.3, 3, 4). Pure. */
export function buildEncounter(bundle: LogBundle, boss: BossModule): Encounter {
  const encounter = build(bundle, boss)
  sources.set(encounter, bundle)
  return encounter
}

function build(bundle: LogBundle, boss: BossModule): Encounter {
  const roster = buildRoster(bundle.actors)
  const abilities = new Map<number, LogAbility>()
  for (const a of bundle.abilities) if (!abilities.has(a.gameId)) abilities.set(a.gameId, a)
  const abilityName = (id: number | null | undefined): string | undefined => {
    if (id == null) return undefined
    const name = abilities.get(id)?.name
    return name ? name : undefined
  }

  const fights = [...bundle.fights].sort((a, b) => a.startTime - b.startTime)
  const s = bundle.streams
  const meleeNames = boss.tankSignals.meleeFrom
  const raidIds = new Set(boss.unavoidableRaidDamage)
  const isBossHit = (e: WclEvent) =>
    e.type === 'damage' &&
    e.abilityGameID != null &&
    (raidIds.has(e.abilityGameID) || (e.abilityGameID === MELEE && roster.isNamed(e.sourceID, meleeNames)))

  const deathsBy = byFight(s.deaths)
  const healthBy = byFight(s.hitsWithHealth)
  const bossBy = byFight(s.bossRequested)
  const lowBy = byFight(s.lowHealthHits)
  const npcBy = s.damageToNpc.map((d) => byFight(d.events))
  const aurasBy = byFight(s.defensiveAuras)
  const healerBy = byFight(s.healerCasts)

  // ---- per-pull raw parts
  const parts = fights.map((fight, i) => {
    const id = fight.id
    const low = stableByTime(lowBy.get(id) ?? [])
    const timeline = stableByTime([
      ...(deathsBy.get(id) ?? []),
      ...(healthBy.get(id) ?? []),
      ...(bossBy.get(id) ?? []),
      ...low.filter(isBossHit),
      ...npcBy.flatMap((m) => m.get(id) ?? []),
      ...(aurasBy.get(id) ?? []),
    ])
    return { n: i + 1, fight, timeline, low, healerCasts: stableByTime(healerBy.get(id) ?? []) }
  })

  // ---- presence
  const presence = parts.map(({ fight, timeline }) => {
    const set = new Set<number>()
    for (const p of fight.friendlyPlayers ?? []) if (roster.isPlayer(p)) set.add(p)
    for (const e of timeline) {
      if (roster.isPlayer(e.sourceID)) set.add(e.sourceID!)
      if (roster.isPlayer(e.targetID)) set.add(e.targetID!)
    }
    return [...set].sort((a, b) => a - b)
  })

  // ---- tanks (spec 4.8)
  const tankOnly = new Set(boss.tankSignals.tankOnlyAbilities)
  const score = new Map<number, number>()
  for (const part of [...parts].sort((a, b) => a.fight.id - b.fight.id)) {
    for (const e of part.timeline) {
      if (!roster.isPlayer(e.targetID) || e.abilityGameID == null) continue
      let add = 0
      if (tankOnly.has(e.abilityGameID)) add = 10
      else if (e.type === 'damage' && e.abilityGameID === MELEE && roster.isNamed(e.sourceID, meleeNames)) add = 1
      if (add > 0) score.set(e.targetID!, (score.get(e.targetID!) ?? 0) + add)
    }
  }
  // Map keeps first-scored order; the sort is stable, so ties keep it
  const ranking = [...score.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id)
  const logTanks = ranking.slice(0, 2)
  const pullTanks = presence.map((present) => {
    const set = new Set(present)
    return ranking.filter((id) => set.has(id)).slice(0, 2)
  })
  const allTanks: number[] = []
  for (const id of [...logTanks, ...pullTanks.flat()]) if (!allTanks.includes(id)) allTanks.push(id)

  // ---- kits (spec 3.1)
  const kits = buildKits(
    roster,
    parts.map((p) => p.timeline),
    allTanks,
  )

  const attempts: Attempt[] = parts.map((part, i) =>
    buildAttempt({
      ...part,
      boss,
      roster,
      players: presence[i],
      tanks: pullTanks[i],
      healers: healersOf(bundle, part.fight.id, roster),
      kits,
      abilityName,
    }),
  )

  const schoolOf = (id: number | null | undefined): School => {
    if (id == null) return 'any'
    const mask = abilities.get(id)?.school
    if (mask != null && mask > 0) {
      if (mask === 1) return 'physical'
      return mask & 1 ? 'any' : 'magic'
    }
    return id === MELEE ? 'physical' : 'any'
  }

  const nameMatches = (id: number, parts: readonly string[]) => {
    const name = abilityName(id)?.toLowerCase()
    return name !== undefined && parts.some((p) => name.includes(p.toLowerCase()))
  }

  return {
    code: bundle.code,
    title: bundle.title || bundle.code,
    startedAt: bundle.startTime,
    boss,
    roster,
    attempts,
    attempt: (n) => attempts[n - 1],
    logTanks,
    allTanks,
    abilityName,
    abilityIdsNamed: (nameParts) =>
      nameParts.length === 0 ? [] : [...abilities.keys()].filter((id) => nameMatches(id, nameParts)),
    abilityMatches(id, match) {
      if (id == null) return false
      if (match.ids?.includes(id)) return true
      return match.nameContains !== undefined && match.nameContains.length > 0 && nameMatches(id, match.nameContains)
    },
    schoolOf,
    interruptOf(player) {
      const kick = kits.interrupt.get(player)
      return kick ? { spell: kick.name, cooldownMs: kick.cooldownSec * 1000 } : null
    },
  }
}

// ---------------------------------------------------------------- attempt

interface AttemptInput {
  n: number
  fight: LogFight
  timeline: WclEvent[]
  low: WclEvent[]
  healerCasts: WclEvent[]
  boss: BossModule
  roster: Roster
  players: number[]
  tanks: number[]
  healers: { id: number; spec: string }[]
  kits: Kits
  abilityName(id: number | null | undefined): string | undefined
}

function buildAttempt(input: AttemptInput): Attempt {
  const { n, fight, timeline, roster, boss } = input
  const start = fight.startTime
  const end = fight.endTime
  const present = new Set(input.players)

  // ---- deaths (4.3)
  const deaths: Death[] = []
  const seen = new Set<string>()
  for (const e of timeline) {
    if (e.type !== 'death' || !roster.isPlayer(e.targetID)) continue
    const key = `${e.targetID}:${e.timestamp}`
    if (seen.has(key)) continue
    seen.add(key)
    deaths.push({
      player: e.targetID!,
      time: e.timestamp,
      killerId: e.killerID ?? null,
      // WCL writes 0 for "no ability"
      killingAbilityId: e.killingAbilityGameID ? e.killingAbilityGameID : null,
    })
  }
  const deathTimes = deaths.map((d) => d.time) // timeline order = time order
  const deathsBefore = (time: number) => lowerBound(deathTimes, time)
  const deathsOf = new Map<number, Death[]>()
  for (const d of deaths) {
    const list = deathsOf.get(d.player)
    if (list) list.push(d)
    else deathsOf.set(d.player, [d])
  }
  const firstDeathBetween = (player: number, from: number, to: number) =>
    deathsOf.get(player)?.find((d) => d.time >= from && d.time <= to)

  // ---- signs of life (4.5)
  const signs = new Map<number, number[]>()
  const addSign = (player: number, time: number) => {
    const list = signs.get(player)
    if (list) list.push(time)
    else signs.set(player, [time])
  }
  for (const e of [...timeline, ...input.healerCasts]) {
    if ((e.type === 'cast' || e.type === 'begincast' || e.type === 'interrupt') && roster.isPlayer(e.sourceID)) {
      addSign(e.sourceID!, e.timestamp)
    }
    if ((e.type === 'damage' || e.type === 'applydebuff') && roster.isPlayer(e.targetID)) addSign(e.targetID!, e.timestamp)
  }
  for (const list of signs.values()) list.sort((a, b) => a - b)
  const isDeadAt = (player: number, time: number) => {
    const list = deathsOf.get(player)
    if (!list) return false
    let latest: number | null = null
    for (const d of list) if (d.time < time && (latest === null || d.time > latest)) latest = d.time
    if (latest === null) return false
    const from = latest + 1000
    const own = signs.get(player) ?? []
    // any sign with from < sign <= time
    const i = upperBound(own, from)
    return !(i < own.length && own[i] <= time)
  }
  /** the first sign of life after a death (4.5), or null */
  const aliveAgainAt = (player: number, deathTime: number) => {
    const own = signs.get(player) ?? []
    const i = upperBound(own, deathTime + 1000)
    return i < own.length ? own[i] : null
  }
  /** ms of [from, to] the player was not dead (4.5): each death lasts until the next sign of life */
  const aliveMs = (player: number, from: number, to: number) => {
    const span = Math.max(0, to - from)
    const list = deathsOf.get(player)
    if (!list || span === 0) return span
    let dead = 0
    let covered = from // dead time is counted from here on, so overlapping deaths count once
    for (const d of [...list].sort((a, b) => a.time - b.time)) {
      const back = aliveAgainAt(player, d.time) ?? Infinity
      const s = Math.max(d.time, covered)
      const e = Math.min(back, to)
      if (e > s) {
        dead += e - s
        covered = e
      }
    }
    return span - dead
  }

  // ---- phases (4.6, rulings wcl 3)
  const first = boss.phases[0]
  const keyOf = new Map(boss.phases.map((p) => [p.wclId, p.key]))
  const transitions = [...fight.phaseTransitions].sort((a, b) => a.startTime - b.startTime || a.id - b.id)
  const phases: AttemptPhase[] = first ? [{ key: first.key, wclId: first.wclId, start }] : []
  for (const tr of transitions) {
    const key = keyOf.get(tr.id)
    if (key === undefined) continue
    if (first && tr.id === first.wclId && tr.startTime <= start) continue // the pull start already holds it
    phases.push({ key, wclId: tr.id, start: tr.startTime })
  }
  const phaseAt = (time: number) => {
    let key = phases[0]?.key ?? ''
    for (const p of phases) if (p.start <= time) key = p.key
    return key
  }
  const phaseStart = (key: string) => phases.find((p) => p.key === key)?.start ?? null
  const phaseWindow = (key: string) => {
    const s0 = phaseStart(key)
    if (s0 === null) return null
    let e0 = end
    for (const p of phases) if (p.key !== key && p.start > s0 && p.start < e0) e0 = p.start
    return { start: s0, end: e0 }
  }

  // ---- misc
  const wipe = fight.wipeCalledTime
  const kill = fight.kill ?? false
  const wipeCalledT = !kill && wipe != null && wipe >= start && wipe <= end ? wipe - start : null
  const rawPct = fight.bossPercentage ?? fight.fightPercentage ?? 0
  const friendlyPlayers = fight.friendlyPlayers === null ? null : fight.friendlyPlayers.filter((p) => roster.isPlayer(p))
  const tankSet = new Set(input.tanks)

  const moment = (time: number): Moment => ({ pull: n, t: time - start, deathsBefore: deathsBefore(time) })

  return {
    n,
    fightId: fight.id,
    kill,
    bossPct: round1(rawPct),
    start,
    end,
    wipeCalledT,
    events: timeline,
    lowHealthHits: input.low,
    healerCasts: input.healerCasts,
    players: input.players,
    isPresent: (player) => present.has(player),
    friendlyPlayers,
    deaths,
    deathsBefore,
    firstDeathBetween,
    diedBetween: (player, from, to) => firstDeathBetween(player, from, to) !== undefined,
    isDeadAt,
    aliveMs,
    aliveAgainAt,
    isLethal(hit) {
      if ((hit.overkill ?? 0) > 0) return true
      return hit.targetID != null && firstDeathBetween(hit.targetID, hit.timestamp - 50, hit.timestamp + 50) !== undefined
    },
    healthPct(hit) {
      const hp = hit.hitPoints
      const max = hit.maxHitPoints
      if (hp == null || max == null || max === 0) return null
      return Math.round((1000 * hp) / max) / 10
    },
    phases,
    phaseAt,
    phaseStart,
    phaseWindow,
    tanks: input.tanks,
    isTank: (player) => tankSet.has(player),
    otherTank: (player) => input.tanks.find((t) => t !== player) ?? null,
    healers: input.healers,
    moment,
    cooldowns: () => createTracker({ roster, kits: input.kits, abilityName: input.abilityName, isDeadAt }),
  }
}

// ---------------------------------------------------------------- helpers

function byFight(events: readonly WclEvent[]): Map<number, WclEvent[]> {
  const map = new Map<number, WclEvent[]>()
  for (const e of events) {
    const list = map.get(e.fight)
    if (list) list.push(e)
    else map.set(e.fight, [e])
  }
  return map
}

/** Stable sort by timestamp (Array.prototype.sort is stable). */
function stableByTime(events: WclEvent[]): WclEvent[] {
  return [...events].sort((a, b) => a.timestamp - b.timestamp)
}

function healersOf(bundle: LogBundle, fightId: number, roster: Roster): { id: number; spec: string }[] {
  const entry = bundle.healers.find((h) => h.fightId === fightId)
  if (!entry) return []
  const list = entry.healers.filter((h) => roster.isPlayer(h.id)).map((h) => ({ id: h.id, spec: h.spec ?? '' }))
  return list.sort((a, b) => roster.compareByName(a.id, b.id))
}

/** Round half up to one decimal. */
export function round1(v: number): number {
  return Math.round(v * 10) / 10
}

/** Index of the first element ≥ x (= count of elements < x) in an ascending array. */
function lowerBound(sorted: readonly number[], x: number): number {
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sorted[mid] < x) lo = mid + 1
    else hi = mid
  }
  return lo
}

/** Index of the first element > x in an ascending array. */
function upperBound(sorted: readonly number[], x: number): number {
  let lo = 0
  let hi = sorted.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (sorted[mid] <= x) lo = mid + 1
    else hi = mid
  }
  return lo
}
