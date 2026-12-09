import { describe, expect, it } from 'vitest'
import {
  CLASSES,
  baselineKit,
  defaultInterrupt,
  defensiveOfId,
  emergencyButtons,
  healerSpellOfId,
  isDemonicHealthstone,
  isHealthPotion,
  isHealthstone,
  trackablePersonalDefensiveIds,
} from './index'

describe('catalog', () => {
  it('every kit row has a cooldown; names are unique per table', () => {
    for (const c of CLASSES) {
      for (const d of c.defensives) if (d.kind === 'kit') expect(d.cooldownSec, d.name).toBeGreaterThan(0)
    }
    const names = CLASSES.flatMap((c) => c.defensives.map((d) => d.name))
    expect(new Set(names).size).toBe(names.length)
  })

  it('ids map to their rows', () => {
    expect(defensiveOfId(49088)?.name).toBe('Anti-Magic Shell')
    expect(defensiveOfId(200166)?.name).toBe('Metamorphosis')
    expect(defensiveOfId(97463)).toMatchObject({ name: 'Rallying Cry', kind: 'ext' })
    expect(defensiveOfId(77535)).toMatchObject({ notVsTankHit: true })
    expect(healerSpellOfId(155777)?.name).toBe('Rejuvenation (Germination)')
    expect(healerSpellOfId(102342)).toEqual({ name: 'Ironbark', heal: true, external: true })
    expect(healerSpellOfId(132158)).toEqual({ name: "Nature's Swiftness", heal: false, external: false })
  })

  it('kits and defaults', () => {
    expect(baselineKit('DeathKnight')).toEqual(['Icebound Fortitude', 'Anti-Magic Shell'])
    expect(baselineKit('Hunter')).toEqual(['Aspect of the Turtle', 'Exhilaration'])
    expect(baselineKit('Nope')).toEqual([])
    expect(defaultInterrupt('Monk', false)).toBeNull()
    expect(defaultInterrupt('Monk', true)?.name).toBe('Spear Hand Strike')
    expect(defaultInterrupt('Druid', true)?.name).toBe('Skull Bash')
    expect(defaultInterrupt('Priest', true)).toBeNull()
    expect(defaultInterrupt('Hunter', false)?.name).toBe('Counter Shot')
    expect(emergencyButtons('Monk', 'Mistweaver').map((b) => b.name)).toEqual(['Renewing Mist', 'Life Cocoon', 'Thunder Focus Tea'])
    expect(emergencyButtons('Monk', 'Brewmaster')).toEqual([])
  })

  it('consumables by id and by name part; potion first', () => {
    expect(isHealthPotion(1262857, undefined)).toBe(true)
    expect(isHealthPotion(1, "Cavedweller's Delight")).toBe(true)
    expect(isHealthPotion(1, 'Healthstone')).toBe(false)
    expect(isHealthstone(6201, undefined)).toBe(true)
    expect(isHealthstone(1, 'Some Healthstone')).toBe(true)
    expect(isDemonicHealthstone(452930, undefined)).toBe(true)
    expect(isDemonicHealthstone(6262, 'Healthstone')).toBe(false)
  })

  it('trackable personal defensives: every kit id, sorted, no actives or externals', () => {
    const ids = trackablePersonalDefensiveIds()
    expect(ids).toEqual([...ids].sort((a, b) => a - b))
    expect(ids).toEqual(expect.arrayContaining([48792, 48707, 444741, 186265, 128594, 633]))
    expect(ids).not.toContain(77535)
    expect(ids).not.toContain(102342)
  })
})
