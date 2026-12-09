import { describe, expect, it } from 'vitest'
import { parseGear } from './parse'
describe('gear extras for Wowhead tooltips', () => {
  it('keeps bonus ids, the enchant and gem ids when present', () => {
    const [item] = parseGear([
      { slot: 0, id: 212401, name: 'Helm', icon: 'inv_helm', itemLevel: 678, bonusIDs: [10390, 6652], permanentEnchant: 7364, gems: [{ id: 213743, itemLevel: 1 }] },
    ])
    expect(item).toMatchObject({ id: 212401, itemLevel: 678, bonusIds: [10390, 6652], enchant: 7364, gems: [213743] })
  })

  it('adds nothing when the log has none', () => {
    const [item] = parseGear([{ slot: 1, id: 5, name: 'Neck', icon: 'x', itemLevel: 600 }])
    expect(item).toEqual({ slot: 1, id: 5, name: 'Neck', icon: 'x', itemLevel: 600 })
  })
})
