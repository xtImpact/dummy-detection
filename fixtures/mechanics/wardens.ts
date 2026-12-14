/** Warden pulls and the two Warden groups on the sample report (pulls 2 and 3 reach P2; 4 and 3 die in them). */
import type { WardensResult } from '../../src/bosses/ulatek/engine/wardens'

const result: WardensResult = {
  pulls: [
    {
      pull: 2, t: 215_000, deathsBefore: 0, kills: 1, killSyncMs: null, durationMs: 51_000,
      players: [
        { player: 5, damage: 21_400_000, aliveMs: 51_000 },
        { player: 6, damage: 19_800_000, aliveMs: 51_000 },
        { player: 7, damage: 17_250_000, aliveMs: 51_000 },
        { player: 8, damage: 15_100_000, aliveMs: 51_000 },
        { player: 1, damage: 6_300_000, aliveMs: 51_000 },
        { player: 2, damage: 5_900_000, aliveMs: 51_000 },
        { player: 3, damage: 1_200_000, aliveMs: 51_000 },
        { player: 4, damage: 900_000, aliveMs: 20_000 },
      ],
      total: 87_850_000,
      sides: [
        { instance: 1, players: [1, 3, 7, 5] },
        { instance: 2, players: [8, 6, 4, 2] },
      ],
    },
    {
      pull: 3, t: 212_000, deathsBefore: 0, kills: 2, killSyncMs: 3_400, durationMs: 88_000,
      players: [
        { player: 6, damage: 24_100_000, aliveMs: 88_000 },
        { player: 5, damage: 23_700_000, aliveMs: 88_000 },
        { player: 7, damage: 18_800_000, aliveMs: 88_000 },
        { player: 2, damage: 7_100_000, aliveMs: 88_000 },
        { player: 1, damage: 6_600_000, aliveMs: 88_000 },
        { player: 4, damage: 1_000_000, aliveMs: 88_000 },
        { player: 3, damage: 800_000, aliveMs: 30_000 },
      ],
      total: 82_100_000,
      // the sides formed the other way round, and Oduya (7) fought on Ysolde's side
      sides: [
        { instance: 2, players: [7, 6, 4, 2] },
        { instance: 1, players: [1, 3, 5] },
      ],
    },
  ],
  groups: [
    { key: 'A', tank: 1, members: [1, 3, 7, 5] },
    { key: 'B', tank: 2, members: [8, 6, 4, 2] },
  ],
}

export default result
