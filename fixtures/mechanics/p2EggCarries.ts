/** Eggs carried in Phase 2 on the sample report (pulls 2 and 3 reach P2). */
import type { P2EggCarry } from '../../src/bosses/ulatek/engine/p2EggCarries'

const records: P2EggCarry[] = [
  { pull: 2, t: 250_000, deathsBefore: 0, player: 7, egg: 'small', heldMs: 6_000 },
  { pull: 2, t: 260_000, deathsBefore: 0, player: 5, egg: 'big', heldMs: 5_000 },
  { pull: 3, t: 245_000, deathsBefore: 0, player: 7, egg: 'small', heldMs: null },
  { pull: 3, t: 255_000, deathsBefore: 0, player: 4, egg: 'big', heldMs: 4_000 },
]

export default records
