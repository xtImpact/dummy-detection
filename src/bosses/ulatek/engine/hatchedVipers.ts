/**
 * Hatched Vipers, Ula'tek's scope limit (spec ulatek-p1.md 3.10): every egg fail that Egg Fails
 * counts (a wave through the egg or a collision; bumps are valid plays) hatches a Viper.
 */
import type { BossModule } from '../../../contracts/boss'
import { MECHANIC } from '../definition'
import type { EggCarriersResult } from './eggCarriers'

export const hatchedVipers: NonNullable<BossModule['scopeLimit']> = {
  times(mechanics, pull) {
    const result = mechanics[MECHANIC.eggCarriers] as EggCarriersResult | undefined
    return (result?.fails ?? []).filter((f) => f.pull === pull && f.kind !== 'bump').map((f) => f.t)
  },
}
