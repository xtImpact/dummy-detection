/**
 * Eggs on the sample report: P1 Spawn in pulls 1 and 2 (last 3 of a wave marked), P2 Spawn and
 * Clutch in pulls 2 and 3, one P3 Clutch. One egg is first hit after pull 2's called wipe.
 */
import type { EggRecord } from '../../src/bosses/ulatek/engine/eggDamage'

const START = { 1: 60_000, 2: 200_000, 3: 600_000 } as const

function egg(
  pull: 1 | 2 | 3,
  t: number,
  aliveMs: number,
  fields: Pick<EggRecord, 'npcGameId' | 'actorId' | 'instance' | 'wave' | 'last' | 'phase' | 'deathsBefore' | 'players'>,
): EggRecord {
  const firstMs = START[pull] + t
  return { pull, t, aliveMs, firstMs, lastMs: firstMs + aliveMs, ...fields }
}

const P1 = 265644
const P2_SPAWN = 268121
const P2_CLUTCH = 263535
const P3_CLUTCH = 271194

const eggs: EggRecord[] = [
  egg(1, 30_000, 6_200, {
    npcGameId: P1, actorId: 101, instance: 1, wave: 1, last: false, phase: 'p1', deathsBefore: 0,
    players: [{ player: 5, damage: 1_900_000 }, { player: 6, damage: 1_400_000 }],
  }),
  egg(1, 31_000, 7_400, {
    npcGameId: P1, actorId: 101, instance: 2, wave: 1, last: true, phase: 'p1', deathsBefore: 0,
    players: [{ player: 7, damage: 2_200_000 }, { player: 5, damage: 900_000 }],
  }),
  egg(1, 31_500, 8_100, {
    npcGameId: P1, actorId: 101, instance: 3, wave: 1, last: true, phase: 'p1', deathsBefore: 0,
    players: [{ player: 8, damage: 2_600_000 }],
  }),
  egg(2, 34_000, 5_600, {
    npcGameId: P1, actorId: 101, instance: 4, wave: 1, last: true, phase: 'p1', deathsBefore: 0,
    players: [{ player: 6, damage: 2_000_000 }, { player: 7, damage: 1_100_000 }, { player: 1, damage: 300_000 }],
  }),
  egg(2, 228_000, 9_800, {
    npcGameId: P2_SPAWN, actorId: 102, instance: 1, wave: 1, last: false, phase: 'p2', deathsBefore: 1,
    players: [{ player: 5, damage: 3_100_000 }, { player: 8, damage: 2_400_000 }],
  }),
  egg(2, 229_200, 11_300, {
    npcGameId: P2_CLUTCH, actorId: 103, instance: 1, wave: 1, last: false, phase: 'p2', deathsBefore: 1,
    players: [{ player: 6, damage: 4_000_000 }, { player: 7, damage: 1_500_000 }],
  }),
  egg(2, 253_000, 7_000, {
    npcGameId: P2_SPAWN, actorId: 102, instance: 2, wave: 2, last: false, phase: 'p2', deathsBefore: 3,
    players: [{ player: 5, damage: 2_800_000 }],
  }),
  egg(3, 225_500, 8_700, {
    npcGameId: P2_CLUTCH, actorId: 103, instance: 2, wave: 1, last: false, phase: 'p2', deathsBefore: 0,
    players: [{ player: 6, damage: 3_600_000 }, { player: 5, damage: 3_300_000 }, { player: 2, damage: 500_000 }],
  }),
  egg(3, 288_000, 4_900, {
    npcGameId: P3_CLUTCH, actorId: 104, instance: 1, wave: 1, last: false, phase: 'p3', deathsBefore: 3,
    players: [{ player: 7, damage: 2_900_000 }],
  }),
]

export default eggs
