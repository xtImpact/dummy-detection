import { describe, expect, it } from 'vitest'
import { abilityCondition } from '../logic/simc/condition'
import { createBuild } from '../logic/simc/expr'
import { loadClassRules, mitigationIds, ruleClasses, SIMC_COMMIT } from './index'

describe('generated rule data', () => {
  it('has a file per class, all from the pinned commit', async () => {
    const classes = ruleClasses()
    expect(classes).toHaveLength(13)
    for (const name of classes) {
      const rules = await loadClassRules(name)
      expect(rules?.class).toBe(name)
      expect(rules?.simcCommit).toBe(SIMC_COMMIT)
      expect(rules?.gameVersion).toMatch(/^\d+\.\d+\.\d+\.\d+$/)
      for (const spec of Object.values(rules!.specs)) expect(Object.keys(spec.actions).length).toBeGreaterThan(0)
    }
  })

  it('answers null for a class without a file', async () => {
    expect(await loadClassRules('Nobody')).toBeNull()
  })

  it('loads the mitigation ids', async () => {
    const ids = await mitigationIds()
    expect(ids.length).toBeGreaterThan(10)
    expect([...ids].sort((a, b) => a - b)).toEqual(ids)
  })

  it('yields rules for abilities of the real lists', async () => {
    let withRule = 0
    for (const name of ruleClasses()) {
      const rules = (await loadClassRules(name))!
      for (const spec of Object.values(rules.specs)) {
        const knownAuras = new Set<string>()
        const talentPoints = new Map<string, number>()
        for (const lines of Object.values(spec.actions)) {
          for (const line of lines) {
            for (const m of line.matchAll(/\b(buff|debuff)\.([a-z0-9_]+)\./g)) knownAuras.add(`${m[1]}:${m[2]}`)
            for (const m of line.matchAll(/\btalent\.([a-z0-9_]+)/g)) talentPoints.set(m[1], 0)
          }
        }
        const build = createBuild({ talentPoints, heroTree: 'none', variables: spec.variables, knownAuras })
        for (const spell of Object.keys(spec.actions)) if (abilityCondition(spell.replace(/_/g, ' '), spec, build)) withRule++
      }
    }
    expect(withRule).toBeGreaterThan(20)
  })
})
