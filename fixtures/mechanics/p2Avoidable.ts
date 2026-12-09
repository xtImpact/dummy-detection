/** Phase 2 avoidable hits on the sample report (one lethal, one after pull 2's called wipe). */
import type { AvoidableHit } from '../../src/engine/kit'

const hits: AvoidableHit[] = [
  { pull: 2, t: 224_600, deathsBefore: 0, player: 7, abilityId: 1301800, damage: 512_000, lethal: false },
  { pull: 2, t: 239_900, deathsBefore: 1, player: 7, abilityId: 1303414, damage: 1_204_000, lethal: true },
  { pull: 2, t: 257_300, deathsBefore: 3, player: 5, abilityId: 1302982, damage: 388_000, lethal: false },
  { pull: 3, t: 226_000, deathsBefore: 0, player: 8, abilityId: 1313531, damage: 640_000, lethal: false },
  { pull: 3, t: 229_400, deathsBefore: 0, player: 6, abilityId: 1301800, damage: 497_000, lethal: false },
  { pull: 3, t: 276_200, deathsBefore: 4, player: 3, abilityId: 1302982, damage: 401_000, lethal: false },
]

export default hits
