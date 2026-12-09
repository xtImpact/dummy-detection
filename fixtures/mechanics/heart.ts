/**
 * Heart windows on the sample report: two in pull 2 (one after the called wipe at
 * t = 250 000), two in pull 3 (one after four deaths). All in P2.
 */
import type { HeartPlayer, HeartResult, HeartWindow } from '../../src/bosses/ulatek/engine/heart'

type Row = Omit<HeartPlayer, 'effective' | 'heartShare'>

function row(r: Row): HeartPlayer {
  const effective = r.heart + r.boss
  return { ...r, effective, heartShare: effective > 0 ? Math.round((r.heart / effective) * 1000) / 10 : 0 }
}

function window(w: Omit<HeartWindow, 'totals' | 'players'> & { players: Row[] }): HeartWindow {
  const players = w.players.map(row).sort((a, b) => b.effective - a.effective)
  const totals = { heart: 0, boss: 0, effective: 0, other: 0, debrisHits: 0 }
  for (const p of players) {
    totals.heart += p.heart
    totals.boss += p.boss
    totals.effective += p.effective
    totals.other += p.other
    totals.debrisHits += p.debrisHits
  }
  return { ...w, totals, players }
}

const none = { switch: null, deadAtStart: false, diedAfterMs: null }
const sw = (t: number, delayMs: number, abilityId: number, kind: 'direct' | 'aoe' = 'direct') => ({
  switch: { t, delayMs, abilityId, kind },
  deadAtStart: false,
  diedAfterMs: null,
})

const result: HeartResult = {
  windows: [
    window({
      pull: 2, t: 230_000, deathsBefore: 1, window: 1, phase: 'p2', durationMs: 18_000,
      firstSwitch: { player: 5, abilityId: 116, t: 230_400 },
      players: [
        { player: 5, heart: 9_800_000, boss: 1_200_000, other: 300_000, debrisHits: 0, ...sw(230_400, 0, 116) },
        { player: 6, heart: 7_100_000, boss: 2_900_000, other: 1_400_000, debrisHits: 1, ...sw(231_250, 850, 1752) },
        { player: 7, heart: 6_400_000, boss: 600_000, other: 0, debrisHits: 0, ...sw(232_900, 2500, 2643, 'aoe') },
        { player: 8, heart: 0, boss: 4_300_000, other: 900_000, debrisHits: 2, ...none },
        { player: 1, heart: 1_100_000, boss: 1_500_000, other: 0, debrisHits: 0, ...sw(234_100, 3700, 23922) },
        { player: 3, heart: 0, boss: 0, other: 0, debrisHits: 0, switch: null, deadAtStart: true, diedAfterMs: null },
      ],
    }),
    window({
      pull: 2, t: 255_000, deathsBefore: 3, window: 2, phase: 'p2', durationMs: 21_000,
      firstSwitch: { player: 6, abilityId: 1752, t: 255_100 },
      players: [
        { player: 6, heart: 5_500_000, boss: 500_000, other: 0, debrisHits: 0, ...sw(255_100, 0, 1752) },
        { player: 5, heart: 4_000_000, boss: 1_000_000, other: 200_000, debrisHits: 1, ...sw(255_900, 800, 116) },
      ],
    }),
    window({
      pull: 3, t: 232_000, deathsBefore: 0, window: 1, phase: 'p2', durationMs: 19_500,
      firstSwitch: { player: 7, abilityId: 2643, t: 232_300 },
      players: [
        { player: 7, heart: 10_200_000, boss: 800_000, other: 0, debrisHits: 0, ...sw(232_300, 0, 2643, 'aoe') },
        { player: 5, heart: 9_000_000, boss: 1_100_000, other: 500_000, debrisHits: 0, ...sw(232_700, 400, 116) },
        { player: 6, heart: 3_000_000, boss: 3_000_000, other: 2_000_000, debrisHits: 1, ...none },
        { player: 4, heart: 0, boss: 0, other: 0, debrisHits: 0, switch: null, deadAtStart: false, diedAfterMs: 1200 },
      ],
    }),
    window({
      pull: 3, t: 270_000, deathsBefore: 4, window: 2, phase: 'p2', durationMs: 20_000,
      firstSwitch: null,
      players: [{ player: 5, heart: 0, boss: 2_000_000, other: 0, debrisHits: 0, ...none }],
    }),
  ],
  debrisHits: [
    { pull: 2, t: 236_400, deathsBefore: 1, player: 6, abilityId: 1286885, damage: 412_000, lethal: false },
    { pull: 2, t: 240_100, deathsBefore: 1, player: 8, abilityId: 1286885, damage: 398_000, lethal: false },
    { pull: 2, t: 243_700, deathsBefore: 1, player: 8, abilityId: 1286885, damage: 405_000, lethal: false },
    { pull: 2, t: 262_000, deathsBefore: 3, player: 5, abilityId: 1286885, damage: 420_000, lethal: true },
    { pull: 3, t: 240_800, deathsBefore: 0, player: 6, abilityId: 1286885, damage: 390_000, lethal: false },
  ],
}

export default result
