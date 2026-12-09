/**
 * Soul Constrictor soaks (spec ulatek-p1.md 5.1 to 5.6): the alternating two-group soaks of
 * phase 1 and the three-group rotation of the Shattering, the groups found from the log, and
 * every soak judged against them. The phase 2 Warden groups (5.7) belong to `wardens`.
 */
import type { MechanicModule } from '../../../contracts/boss'
import type { Attempt, Encounter } from '../../../contracts/encounter'
import type { Moment } from '../../../contracts/report'
import { MECHANIC, NPC_NAME, PHASE, SPELL } from '../definition'
import { fromUlatek, isMeleeFrom } from './p1Common'

// ---------------------------------------------------------------- result types

export type SoakPhase = typeof PHASE.p1 | typeof PHASE.intermission
export type ShatteringConfidence = 'none' | 'provisional' | 'high'

export interface WrongSoaker {
  player: number
  /** soaked again too soon (phase 1: the previous soak within 35 s; Shattering: one of the two previous soaks) */
  double: boolean
}

/** One soak (moment = its first Soul Constrictor). Player lists are ordered by name. */
export interface SoakRecord extends Moment {
  phase: SoakPhase
  /** from 1, per pull and phase */
  soak: number
  round: number
  /** 1 or 2 in phase 1, 1 to 3 in the Shattering */
  expectedGroup: number
  /** Shattering only (the log's confidence); null in phase 1 */
  confidence: ShatteringConfidence | null
  soakers: number[]
  correct: number[]
  /** expected (or never soaked in the round) and alive */
  missed: number[]
  wrong: WrongSoaker[]
  deadExpected: number[]
  /** phase 1: the boss tank, left out of an expected group they did not soak with */
  exemptTank: number | null
  /** Shattering only: present players not in this soak, alive and dead at its start */
  absentAlive: number[]
  absentDead: number[]
  clean: boolean
}

export interface ShatteringGroups {
  /** members of groups 1, 2, 3, by name */
  groups: [number[], number[], number[]]
  confidence: ShatteringConfidence
  /** complete rounds of three soaks seen in the log */
  roundsObserved: number
}

export interface SoaksResult {
  /** pull order, then soak start */
  soaks: SoakRecord[]
  /** members of the two phase 1 groups, by name */
  p1Groups: [number[], number[]]
  shattering: ShatteringGroups
}

// ---------------------------------------------------------------- finding soaks (5.1)

interface Soak {
  start: number
  end: number
  /** distinct players in order of their first debuff */
  players: number[]
}

const CHAIN_MS = 1200

function findSoaks(encounter: Encounter, attempt: Attempt): { p1: Soak[]; shattering: Soak[] } {
  const all: Soak[] = []
  for (const event of attempt.events) {
    if (event.abilityGameID !== SPELL.soulConstrictor) continue
    if (event.type !== 'applydebuff' && event.type !== 'applydebuffstack') continue
    const player = event.targetID
    if (player === undefined || !encounter.roster.isPlayer(player)) continue
    const current = all[all.length - 1]
    if (current && event.timestamp - current.end <= CHAIN_MS) {
      current.end = event.timestamp
      if (!current.players.includes(player)) current.players.push(player)
    } else {
      all.push({ start: event.timestamp, end: event.timestamp, players: [player] })
    }
  }
  const soaks = all.filter((soak) => soak.players.length >= 2)
  const never = Infinity
  const p2 = attempt.phaseStart(PHASE.p2) ?? never
  const intermission = attempt.phaseStart(PHASE.intermission) ?? never
  const p3 = attempt.phaseStart(PHASE.p3) ?? never
  const p1End = Math.min(p2, intermission)
  return {
    p1: soaks.filter((soak) => soak.start < p1End),
    shattering: soaks.filter((soak) => soak.start >= intermission && soak.start < p3),
  }
}

// ---------------------------------------------------------------- common judging (5.6)

interface Judged {
  soakers: number[]
  wrong: WrongSoaker[]
  expected: number[]
  extraMisses: number[]
  start: number
}

function judge(encounter: Encounter, attempt: Attempt, input: Judged) {
  const { roster } = encounter
  const wrongIds = new Set(input.wrong.map((w) => w.player))
  const inSoak = new Set(input.soakers)
  const correct = input.soakers.filter((p) => !wrongIds.has(p))
  const missing = input.expected.filter((p) => !inSoak.has(p))
  const deadExpected = missing.filter((p) => attempt.isDeadAt(p, input.start))
  const missed = [...new Set([...missing.filter((p) => !attempt.isDeadAt(p, input.start)), ...input.extraMisses])]
  const byName = (a: WrongSoaker, b: WrongSoaker) => roster.compareByName(a.player, b.player)
  return {
    soakers: roster.sortedByName(input.soakers),
    correct: roster.sortedByName(correct),
    missed: roster.sortedByName(missed),
    wrong: [...input.wrong].sort(byName),
    deadExpected: roster.sortedByName(deadExpected),
    clean: input.wrong.length === 0 && missed.length === 0,
  }
}

// ---------------------------------------------------------------- phase 1 (5.2, 5.3)

function p1GroupsOf(soaksByPull: Soak[][]): Map<number, 1 | 2> {
  const votes = new Map<number, [number, number]>()
  for (const soaks of soaksByPull) {
    soaks.forEach((soak, index) => {
      for (const player of soak.players) {
        const v = votes.get(player) ?? [0, 0]
        v[index % 2]++
        votes.set(player, v)
      }
    })
  }
  const groups = new Map<number, 1 | 2>()
  for (const [player, [one, two]] of votes) groups.set(player, one >= two ? 1 : 2)
  return groups
}

/** The tank on the boss at a soak start (5.3 step 4). */
export function bossTankAt(encounter: Encounter, attempt: Attempt, start: number): number | null {
  const nearest = (from: number, to: number) => {
    let best: { time: number; tank: number } | null = null
    for (const event of attempt.events) {
      if (event.timestamp < from) continue
      if (event.timestamp > to) break
      if (!isMeleeFrom(encounter, event, fromUlatek)) continue
      const target = event.targetID
      if (target === undefined || !attempt.isTank(target)) continue
      const distance = Math.abs(event.timestamp - start)
      // on equal distance the later hit wins; events are in time order
      if (!best || distance <= Math.abs(best.time - start)) best = { time: event.timestamp, tank: target }
    }
    return best?.tank ?? null
  }
  const byMelee = nearest(start - 12_000, start + 5000) ?? nearest(start - 25_000, start + 10_000)
  if (byMelee !== null) return byMelee
  let byVenom: number | null = null
  for (const event of attempt.events) {
    if (event.timestamp < start - 10_000) continue
    if (event.timestamp > start) break
    if (event.abilityGameID !== SPELL.stoneVenom) continue
    if (event.type !== 'applydebuff' && event.type !== 'applydebuffstack') continue
    if (event.targetID !== undefined && attempt.isTank(event.targetID)) byVenom = event.targetID
  }
  return byVenom
}

function judgeP1(encounter: Encounter, attempt: Attempt, soaks: Soak[], groups: Map<number, 1 | 2>): SoakRecord[] {
  if (soaks.length === 0) return []
  const first = soaks[0].players
  const inOne = first.filter((p) => groups.get(p) === 1).length
  const inTwo = first.filter((p) => groups.get(p) === 2).length
  const starting: 1 | 2 = inOne >= inTwo ? 1 : 2
  const other: 1 | 2 = starting === 1 ? 2 : 1

  return soaks.map((soak, i) => {
    const expectedGroup = i % 2 === 0 ? starting : other
    const members = attempt.players.filter((p) => groups.get(p) === expectedGroup)
    const bossTank = bossTankAt(encounter, attempt, soak.start)
    const exemptTank =
      bossTank !== null && members.includes(bossTank) && !soak.players.includes(bossTank) ? bossTank : null
    const expected = members.filter((p) => p !== exemptTank)
    const previous = i > 0 ? soaks[i - 1] : undefined
    const wrong: WrongSoaker[] = soak.players
      .filter((p) => groups.has(p) && groups.get(p) !== expectedGroup)
      .map((player) => ({
        player,
        double: previous !== undefined && previous.players.includes(player) && soak.start - previous.start <= 35_000,
      }))
    const judged = judge(encounter, attempt, { soakers: soak.players, wrong, expected, extraMisses: [], start: soak.start })
    return {
      ...attempt.moment(soak.start),
      phase: PHASE.p1,
      soak: i + 1,
      round: Math.floor(i / 2) + 1,
      expectedGroup,
      confidence: null,
      ...judged,
      exemptTank,
      absentAlive: [],
      absentDead: [],
    }
  })
}

// ---------------------------------------------------------------- Shattering (5.4, 5.5)

/** The six orders of the three groups, in the order they are tried. */
export const GROUP_ORDERS: readonly (readonly [number, number, number])[] = [
  [1, 2, 3],
  [1, 3, 2],
  [2, 1, 3],
  [2, 3, 1],
  [3, 1, 2],
  [3, 2, 1],
]

/** The first of the six orders with the highest score. */
export function bestOrder(score: (order: readonly [number, number, number]) => number): readonly [number, number, number] {
  let best = GROUP_ORDERS[0]
  let bestScore = -Infinity
  for (const order of GROUP_ORDERS) {
    const value = score(order)
    if (value > bestScore) {
      best = order
      bestScore = value
    }
  }
  return best
}

function shatteringGroupsOf(soaksByPull: Soak[][]): { groups: Map<number, number>; confidence: ShatteringConfidence; complete: number } {
  const rounds: Soak[][] = []
  const partial: Soak[][] = []
  for (const soaks of soaksByPull) {
    for (let i = 0; i < soaks.length; i += 3) {
      const round = soaks.slice(i, i + 3)
      ;(round.length === 3 ? rounds : partial).push(round)
    }
  }
  const votes = new Map<number, [number, number, number]>()
  const votesOf = (player: number) => votes.get(player) ?? [0, 0, 0]
  for (const round of [...rounds, ...partial]) {
    const order = bestOrder((o) =>
      round.reduce((sum, soak, j) => sum + soak.players.reduce((s, p) => s + votesOf(p)[o[j] - 1], 0), 0),
    )
    round.forEach((soak, j) => {
      for (const player of soak.players) {
        const v = votesOf(player)
        v[order[j] - 1]++
        votes.set(player, v)
      }
    })
  }
  const groups = new Map<number, number>()
  for (const [player, v] of votes) {
    let group = 0
    for (let g = 1; g < 3; g++) if (v[g] > v[group]) group = g
    groups.set(player, group + 1)
  }
  const any = rounds.length + partial.length > 0
  const confidence: ShatteringConfidence = !any ? 'none' : rounds.length >= 2 ? 'high' : 'provisional'
  return { groups, confidence, complete: rounds.length }
}

function judgeShattering(
  encounter: Encounter,
  attempt: Attempt,
  soaks: Soak[],
  groups: Map<number, number>,
  confidence: ShatteringConfidence,
): SoakRecord[] {
  if (soaks.length === 0) return []
  const order = bestOrder((o) =>
    soaks.slice(0, 3).reduce((sum, soak, j) => sum + soak.players.filter((p) => groups.get(p) === o[j]).length, 0),
  )
  return soaks.map((soak, i) => {
    const expectedGroup = order[i % 3]
    const recent = [soaks[i - 1], soaks[i - 2]].filter((s): s is Soak => s !== undefined)
    const isDouble = (p: number) => recent.some((s) => s.players.includes(p))
    let neverSoaked: number[] = []
    if (i % 3 === 2) {
      const round = soaks.slice(i - 2, i + 1)
      neverSoaked = attempt.players.filter(
        (p) => !attempt.isDeadAt(p, soak.start) && !round.some((s) => s.players.includes(p)),
      )
    }
    let expected: number[]
    let wrong: WrongSoaker[]
    let extraMisses: number[]
    if (confidence === 'high') {
      expected = attempt.players.filter((p) => groups.get(p) === expectedGroup)
      wrong = soak.players
        .filter((p) => isDouble(p) || (groups.has(p) && groups.get(p) !== expectedGroup))
        .map((player) => ({ player, double: isDouble(player) }))
      extraMisses = neverSoaked.filter((p) => !groups.has(p))
    } else {
      expected = []
      wrong = soak.players.filter(isDouble).map((player) => ({ player, double: true }))
      extraMisses = neverSoaked
    }
    const absent = attempt.players.filter((p) => !soak.players.includes(p))
    const judged = judge(encounter, attempt, { soakers: soak.players, wrong, expected, extraMisses, start: soak.start })
    return {
      ...attempt.moment(soak.start),
      phase: PHASE.intermission,
      soak: i + 1,
      round: Math.floor(i / 3) + 1,
      expectedGroup,
      confidence,
      ...judged,
      exemptTank: null,
      absentAlive: encounter.roster.sortedByName(absent.filter((p) => !attempt.isDeadAt(p, soak.start))),
      absentDead: encounter.roster.sortedByName(absent.filter((p) => attempt.isDeadAt(p, soak.start))),
    }
  })
}

// ---------------------------------------------------------------- the mechanic

function membersOf(encounter: Encounter, groups: Map<number, number>, group: number): number[] {
  return encounter.roster.sortedByName([...groups].filter(([, g]) => g === group).map(([p]) => p))
}

export function analyzeSoaks(encounter: Encounter): SoaksResult {
  const found = encounter.attempts.map((attempt) => findSoaks(encounter, attempt))
  const p1Groups = p1GroupsOf(found.map((f) => f.p1))
  const shattering = shatteringGroupsOf(found.map((f) => f.shattering))
  const soaks: SoakRecord[] = []
  encounter.attempts.forEach((attempt, index) => {
    const pull = [
      ...judgeP1(encounter, attempt, found[index].p1, p1Groups),
      ...judgeShattering(encounter, attempt, found[index].shattering, shattering.groups, shattering.confidence),
    ]
    soaks.push(...pull.sort((a, b) => a.t - b.t))
  })
  return {
    soaks,
    p1Groups: [membersOf(encounter, p1Groups, 1), membersOf(encounter, p1Groups, 2)],
    shattering: {
      groups: [1, 2, 3].map((g) => membersOf(encounter, shattering.groups, g)) as [number[], number[], number[]],
      confidence: shattering.confidence,
      roundsObserved: shattering.complete,
    },
  }
}

export const soaks: MechanicModule<SoaksResult> = {
  id: MECHANIC.soaks,
  requests: [
    { stream: 'ability', ids: [SPELL.soulConstrictor, SPELL.stoneVenom] },
    { stream: 'meleeFrom', npcNames: [NPC_NAME.ulatek] },
  ],
  analyze: (encounter) => analyzeSoaks(encounter),
}
