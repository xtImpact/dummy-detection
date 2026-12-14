/** Words of Ula'tek's own scope limit, hatched Vipers (spec ulatek-p1.md 3.10, screens 1.1). */
import type { ScopeLimitText } from '../../../contracts/boss'

export const VIPER_LIMIT: ScopeLimitText = {
  label: 'Max hatched Vipers',
  hint: 'Leave out what happened after more Vipers hatched in the pull: one per egg fail (a wave through an egg or a collision)',
  one: 'hatched Viper',
  many: 'hatched Vipers',
}
