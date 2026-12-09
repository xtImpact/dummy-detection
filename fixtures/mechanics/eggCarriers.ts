/** Hand-made `eggCarriers` result on the sample report's players and pulls. Not real data. */
import type { CarryRecord, EggCarriersResult, EggFail } from '../../src/bosses/ulatek/engine/eggCarriers'

const fail = (over: Partial<EggFail> & Pick<EggFail, 'pull' | 't' | 'player' | 'kind'>): EggFail => ({
  deathsBefore: 0,
  damage: 412_000,
  overkill: 0,
  lethal: false,
  gapToRemovalMs: 12,
  hadPutridMembrane: false,
  hadRancidYolk: false,
  partners: [],
  collisionGapMs: null,
  regular: true,
  allRegularsAlive: null,
  deadRegulars: [],
  ...over,
})

const carry = (over: Partial<CarryRecord> & Pick<CarryRecord, 'pull' | 't' | 'player' | 'round' | 'status'>): CarryRecord => {
  const pickupT = over.pickupT ?? over.t
  const endT = over.endT ?? pickupT + 9000
  return {
    deathsBefore: 0,
    regular: true,
    allRegularsAlive: null,
    deadRegulars: [],
    reason: 'spectralCoils',
    pickupT,
    endT,
    breakT: endT,
    durationMs: endT - pickupT,
    heldBeforeBreakMs: endT - pickupT,
    afterBreakMs: 0,
    shellDamage: 540_000,
    perSecondDamage: [60_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000, 60_000],
    damageAfterBreak: 0,
    endedWithPull: false,
    wasDead: false,
    ...over,
  }
}

const result: EggCarriersResult = {
  fails: [
    fail({ pull: 1, t: 41_210, player: 5, kind: 'wave' }),
    fail({ pull: 1, t: 58_400, player: 7, kind: 'collision', partners: [6], collisionGapMs: 40, lethal: true, overkill: 30_000 }),
    fail({ pull: 1, t: 58_440, player: 6, kind: 'collision', partners: [7], collisionGapMs: 40, regular: false, allRegularsAlive: true }),
    fail({ pull: 2, t: 96_000, player: 8, kind: 'bump', gapToRemovalMs: 0 }),
    fail({ pull: 2, t: 128_500, player: 7, kind: 'wave', deathsBefore: 4, regular: false, allRegularsAlive: false, deadRegulars: [5] }),
    fail({ pull: 2, t: 255_000, player: 5, kind: 'wave' }),
    fail({ pull: 3, t: 150_100, player: 5, kind: 'wave', hadRancidYolk: true }),
  ],
  carries: [
    carry({ pull: 1, t: 30_000, player: 5, round: 1, status: 'clean' }),
    carry({ pull: 1, t: 31_000, player: 7, round: 1, status: 'hit', reason: 'wave', endT: 41_200, heldBeforeBreakMs: 3000 }),
    carry({ pull: 1, t: 40_000, player: 8, round: 1, status: 'missedAlive', reason: null, endT: 40_000, durationMs: 0, heldBeforeBreakMs: 0, shellDamage: 0, perSecondDamage: [] }),
    carry({
      pull: 2, t: 100_000, player: 5, round: 1, status: 'missedBreak', reason: 'missedBreak', endT: 126_000, breakT: 118_000,
      heldBeforeBreakMs: 18_000, afterBreakMs: 6500, damageAfterBreak: 390_000, shellDamage: 1_560_000,
      perSecondDamage: Array.from({ length: 18 }, () => 65_000),
    }),
    carry({ pull: 2, t: 118_000, player: 7, round: 1, status: 'missedDead', reason: null, deathsBefore: 4, endT: 118_000, durationMs: 0, heldBeforeBreakMs: 0, shellDamage: 0, perSecondDamage: [], wasDead: true }),
    carry({ pull: 2, t: 252_000, player: 8, round: 2, status: 'pullEndedFirst', reason: 'pullEndedFirst', endedWithPull: true, regular: false, allRegularsAlive: true }),
    carry({ pull: 3, t: 140_000, player: 7, round: 2, status: 'clean', reason: 'other', regular: false, allRegularsAlive: false, deadRegulars: [5] }),
    carry({ pull: 3, t: 142_000, player: 5, round: 2, status: 'playerDeath', reason: 'playerDeath' }),
  ],
  regulars: [5, 7],
  breakCauses: { spectralCoils: 9, causticWaves: 4, collision: 2, bump: 1, playerDeath: 1, other: 2 },
}

export default result
