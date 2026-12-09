import { describe, expect, it } from 'vitest'
import { itemLink, itemTooltipData, spellLink } from './format'

describe('Wowhead links', () => {
  it('describes a worn item with level, bonuses, enchant and gems', () => {
    expect(itemTooltipData({ id: 212401, itemLevel: 678, bonusIds: [10390, 6652], enchant: 7364, gems: [213743, 213746] })).toBe(
      'item=212401&ilvl=678&bonus=10390:6652&ench=7364&gems=213743:213746',
    )
  })

  it('leaves out what the item does not have', () => {
    expect(itemTooltipData({ id: 5, itemLevel: 0 })).toBe('item=5')
  })

  it('gives no link without an id', () => {
    expect(itemLink(0)).toBeNull()
    expect(spellLink(null)).toBeNull()
    expect(spellLink(1)).toBeNull()
    expect(spellLink(12345)).toBe('https://www.wowhead.com/spell=12345')
  })
})
