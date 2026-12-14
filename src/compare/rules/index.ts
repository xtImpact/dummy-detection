/**
 * Loader of the generated SimulationCraft rule data (spec compare.md 8.1). Each class file
 * loads on demand. The data is GPL-3.0 data from SimulationCraft at `SIMC_COMMIT`.
 */
import type { ClassRules, MitigationData } from './types'

export type { ClassRules, MitigationData, SpecRules } from './types'

/** The SimulationCraft commit the data was generated from (also in every data file). */
export const SIMC_COMMIT = '1b05a8134b08ca7ca6eb504fb2b7c8676ed0ce3c'

const files = import.meta.glob<unknown>('./data/*.json', { import: 'default' })

const classCache = new Map<string, Promise<ClassRules | null>>()

/** The rules of a class in WCL spelling ('DeathKnight'); null when there is no file. */
export function loadClassRules(className: string): Promise<ClassRules | null> {
  const key = className.replace(/\s+/g, '')
  let pending = classCache.get(key)
  if (!pending) {
    const load = files[`./data/${key}.json`]
    pending = load ? load().then((data) => data as ClassRules) : Promise.resolve(null)
    pending.catch(() => classCache.delete(key))
    classCache.set(key, pending)
  }
  return pending
}

let mitigation: Promise<number[]> | null = null

/** Aura ids that reduce damage taken (all classes). Empty when the file is missing. */
export function mitigationIds(): Promise<number[]> {
  if (!mitigation) {
    const load = files['./data/mitigation.json']
    mitigation = load ? load().then((data) => (data as MitigationData).ids) : Promise.resolve([])
  }
  return mitigation
}

/** Class names that have a rule file. */
export function ruleClasses(): string[] {
  return Object.keys(files)
    .map((path) => path.replace(/^\.\/data\/(.*)\.json$/, '$1'))
    .filter((name) => name !== 'mitigation')
    .sort()
}
