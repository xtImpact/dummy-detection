/**
 * Which Doomscale Warden each player worked on in a pull (spec ulatek-rest.md 4.1), and the
 * log's two Warden groups built from those sides (spec ulatek-p1.md 5.7).
 * Pets do not count (rulings ulatek-rest 6).
 */
import type { Attempt, Encounter, Roster } from '../../../contracts/encounter'
import { NPC_NAME } from '../definition'

const INTERRUPT_SCORE = 1000

export interface WardenSide {
  /** WCL instance number of the Warden */
  instance: number
  /** the first of the pull's tanks (in the pull's tank order) on this side; null = none */
  tank: number | null
  /** by name */
  players: number[]
}

export interface WardenSides {
  /** sides in the order they first became some player's side (players in the order first seen) */
  sides: WardenSide[]
  /** player → Warden instance */
  instanceOf: ReadonlyMap<number, number>
  /** the side of an instance; an empty side when nobody scored on it */
  side(instance: number): WardenSide
}

/** Sides of one pull, from damage (max(1, amount)) and interrupts (1000) on Wardens. */
export function wardenSides(attempt: Attempt, encounter: Encounter): WardenSides {
  const { roster } = encounter
  // player → instance → score; both maps keep first-seen order
  const scores = new Map<number, Map<number, number>>()
  for (const event of attempt.events) {
    if (event.type !== 'damage' && event.type !== 'interrupt') continue
    const source = event.sourceID
    if (source === undefined || !roster.isPlayer(source)) continue
    if (!roster.isNamed(event.targetID, [NPC_NAME.doomscaleWarden])) continue
    const instance = event.targetInstance ?? 1
    const add = event.type === 'interrupt' ? INTERRUPT_SCORE : Math.max(1, event.amount ?? 0)
    let byInstance = scores.get(source)
    if (!byInstance) {
      byInstance = new Map()
      scores.set(source, byInstance)
    }
    byInstance.set(instance, (byInstance.get(instance) ?? 0) + add)
  }

  const instanceOf = new Map<number, number>()
  const order: number[] = []
  const members = new Map<number, number[]>()
  for (const [player, byInstance] of scores) {
    let best: number | null = null
    let bestScore = -Infinity
    for (const [instance, score] of byInstance) {
      if (score > bestScore) {
        best = instance
        bestScore = score
      }
    }
    if (best === null) continue
    instanceOf.set(player, best)
    if (!members.has(best)) {
      members.set(best, [])
      order.push(best)
    }
    members.get(best)!.push(player)
  }

  const build = (instance: number): WardenSide => {
    const players = roster.sortedByName(members.get(instance) ?? [])
    const tank = attempt.tanks.find((id) => players.includes(id)) ?? null
    return { instance, tank, players }
  }
  const sides = order.map(build)
  const byInstance = new Map(sides.map((side) => [side.instance, side]))
  return {
    sides,
    instanceOf,
    side: (instance) => byInstance.get(instance) ?? { instance, tank: null, players: [] },
  }
}

// ---------------------------------------------------------------- Warden groups (ulatek-p1 5.7)

export interface WardenGroup {
  /** 'A' (the side of the log's first tank by name) or 'B' */
  key: 'A' | 'B'
  /** the tank the group is named after; null = the log has no such tank */
  tank: number | null
  /** by name */
  members: number[]
}

/**
 * The log's two Warden groups from each pull's sides. `pullSides` are the side lists of the
 * pulls in pull order, each in the order the sides first became a player's side.
 */
export function wardenGroups(
  pullSides: readonly (readonly { players: readonly number[] }[])[],
  logTanks: readonly number[],
  roster: Pick<Roster, 'sortedByName'>,
): WardenGroup[] {
  const [tankA, tankB] = roster.sortedByName(logTanks)
  const votes = new Map<number, { A: number; B: number }>()

  for (const sides of pullSides) {
    const groups: ('A' | 'B' | null)[] = sides.map((side) => {
      if (tankA !== undefined && side.players.includes(tankA)) return 'A'
      if (tankB !== undefined && side.players.includes(tankB)) return 'B'
      return null
    })
    for (let i = 0; i < sides.length; i++) {
      if (groups[i] !== null) continue
      groups[i] = groups.includes('A') ? 'B' : 'A'
    }
    sides.forEach((side, i) => {
      for (const player of side.players) {
        const count = votes.get(player) ?? { A: 0, B: 0 }
        count[groups[i]!] += 1
        votes.set(player, count)
      }
    })
  }

  const groupOf = new Map<number, 'A' | 'B'>()
  for (const [player, count] of votes) groupOf.set(player, count.A >= count.B ? 'A' : 'B')
  // OPEN: with no Warden activity at all the tanks are not forced in (groups stay empty), so
  // a log without P2 shows no groups. Confirm this matches the old behaviour.
  if (votes.size > 0) {
    if (tankA !== undefined) groupOf.set(tankA, 'A')
    if (tankB !== undefined) groupOf.set(tankB, 'B')
  }

  const membersOf = (key: 'A' | 'B') =>
    roster.sortedByName([...groupOf].filter(([, group]) => group === key).map(([player]) => player))
  return [
    { key: 'A', tank: tankA ?? null, members: membersOf('A') },
    { key: 'B', tank: tankB ?? null, members: membersOf('B') },
  ]
}
