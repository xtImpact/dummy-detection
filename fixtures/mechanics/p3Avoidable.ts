/** Phase 3 avoidable hits (Serpent's Bite 1400001, Volatile Purge 1400002 are made-up ids). */
import type { AvoidableHit } from '../../src/engine/kit'

const hits: AvoidableHit[] = [
  { pull: 2, t: 260_500, deathsBefore: 3, player: 8, abilityId: 1400001, damage: 702_000, lethal: false },
  { pull: 3, t: 284_100, deathsBefore: 2, player: 5, abilityId: 1400002, damage: 1_350_000, lethal: true },
  { pull: 3, t: 286_900, deathsBefore: 3, player: 6, abilityId: 1400001, damage: 655_000, lethal: false },
]

export default hits
