import { describe, expect, it } from 'vitest'
import { MECHANIC } from '../definition'
import { hatchedVipers } from './hatchedVipers'

describe('hatched Vipers', () => {
  it('counts the egg fails of a pull that Egg Fails counts: waves and collisions, not bumps', () => {
    const fails = [
      { pull: 1, t: 5000, kind: 'wave' },
      { pull: 1, t: 9000, kind: 'bump' },
      { pull: 1, t: 12_000, kind: 'collision' },
      { pull: 1, t: 12_000, kind: 'collision' }, // the partner's egg hatches too
      { pull: 2, t: 1000, kind: 'wave' },
    ]
    expect(hatchedVipers.times({ [MECHANIC.eggCarriers]: { fails } }, 1)).toEqual([5000, 12_000, 12_000])
    expect(hatchedVipers.times({}, 1)).toEqual([])
  })
})
