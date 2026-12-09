/** Blight Vein overlaps on the sample report (pulls 2 and 3; one after pull 2's called wipe). */
import type { BlightOverlap } from '../../src/bosses/ulatek/engine/blightVein'

const overlaps: BlightOverlap[] = [
  { pull: 2, t: 228_400, deathsBefore: 1, player: 6, previous: 5, gapMs: 1_350 },
  { pull: 2, t: 252_100, deathsBefore: 3, player: 7, previous: 8, gapMs: 600 },
  { pull: 3, t: 240_200, deathsBefore: 0, player: 6, previous: 4, gapMs: 2_100 },
  { pull: 3, t: 241_500, deathsBefore: 0, player: 1, previous: 6, gapMs: 1_300 },
  { pull: 3, t: 268_000, deathsBefore: 4, player: 5, previous: 7, gapMs: 900 },
]

export default overlaps
