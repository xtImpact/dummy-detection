/**
 * Phase 3 damage to Ula'tek. The sample pulls do not list a P3 transition; these records only
 * exercise the panels (pull 2's lies after its called wipe).
 */
import type { PhaseDamageRecord } from '../../src/engine/kit'

const records: PhaseDamageRecord[] = [
  {
    pull: 2, t: 258_000, deathsBefore: 3,
    players: [
      { player: 5, damage: 8_200_000 },
      { player: 6, damage: 7_400_000 },
      { player: 1, damage: 2_100_000 },
    ],
    total: 17_700_000,
  },
  {
    pull: 3, t: 280_000, deathsBefore: 2,
    players: [
      { player: 6, damage: 9_900_000 },
      { player: 5, damage: 9_100_000 },
      { player: 7, damage: 7_700_000 },
      { player: 2, damage: 2_600_000 },
      { player: 1, damage: 2_300_000 },
      { player: 3, damage: 400_000 },
    ],
    total: 32_000_000,
  },
]

export default records
