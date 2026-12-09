import { describe, expect, it } from 'vitest'
import { bosses } from './registry'
import { bossScreens } from './screens'
import { MECHANIC, P1_MECHANIC_ORDER, REST_MECHANIC_ORDER } from './ulatek/definition'
import { p1Mechanics } from './ulatek/engine/p1'
import { restMechanics } from './ulatek/engine/rest'

describe('boss registry', () => {
  it('lists the same bosses in both halves', () => {
    expect(bossScreens.map((s) => s.bossId).sort()).toEqual(bosses.map((b) => b.id).sort())
  })

  it('has unique boss ids, phase keys and mechanic ids', () => {
    expect(new Set(bosses.map((b) => b.id)).size).toBe(bosses.length)
    for (const boss of bosses) {
      const phaseKeys = boss.phases.map((p) => p.key)
      expect(new Set(phaseKeys).size).toBe(phaseKeys.length)
      const ids = boss.mechanics.map((m) => m.id)
      expect(new Set(ids).size).toBe(ids.length)
      if (boss.tankHits !== null && ids.length > 0 && ids.includes(boss.tankHits)) {
        const supplier = boss.mechanics.find((m) => m.id === boss.tankHits)
        expect(typeof supplier?.tankHits).toBe('function')
      }
    }
  })

  it('uses the same phases in both halves and only known phases for panels', () => {
    for (const screens of bossScreens) {
      const boss = bosses.find((b) => b.id === screens.bossId)!
      expect(screens.phases).toEqual(boss.phases)
      const keys = new Set(boss.phases.map((p) => p.key))
      for (const group of screens.mechanics) expect(keys.has(group.phase)).toBe(true)
    }
  })

  it('has unique panel slugs per phase and in Overview', () => {
    for (const screens of bossScreens) {
      const lists = [screens.overview.panels, ...screens.mechanics.map((group) => group.panels)]
      for (const panels of lists) {
        const slugs = panels.map((panel) => panel.slug)
        expect(new Set(slugs).size).toBe(slugs.length)
      }
    }
  })

  it('points every pull-column link at an existing panel', () => {
    for (const screens of bossScreens) {
      for (const column of screens.overview.pullColumns) {
        if (!column.linkTo) continue
        const group = screens.mechanics.find((g) => g.phase === column.linkTo!.phase)
        expect(group?.panels.some((panel) => panel.slug === column.linkTo!.panel)).toBe(true)
      }
    }
  })
})

describe("Ula'tek mechanics", () => {
  const known = new Set<string>(Object.values(MECHANIC))

  it('uses only ids of the definition', () => {
    for (const mechanic of [...p1Mechanics, ...restMechanics]) expect(known.has(mechanic.id)).toBe(true)
  })

  // The lists are empty until T3 and T4 fill them; once complete they must be in the fixed order,
  // because the order of the damage-to-NPC streams and of the report keys depends on it.
  it('keeps the fixed order once a slice is complete', () => {
    if (p1Mechanics.length >= P1_MECHANIC_ORDER.length) {
      expect(p1Mechanics.map((m) => m.id)).toEqual(P1_MECHANIC_ORDER)
    }
    if (restMechanics.length >= REST_MECHANIC_ORDER.length) {
      expect(restMechanics.map((m) => m.id)).toEqual(REST_MECHANIC_ORDER)
    }
  })
})
