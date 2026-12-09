/**
 * Builds the rule data from SimulationCraft files (spec compare.md 9.3). Pure apart from
 * the injected file reader.
 */
import type { ClassRules, MitigationData, SpecRules } from '../../src/compare/rules/types.ts'
import { parseApl, walkApl } from './apl.ts'
import { aplPath, dumpPath } from './classes.ts'
import { dumpFacts } from './spelldump.ts'

export interface GeneratedRules {
  classes: ClassRules[]
  mitigation: MitigationData
}

/** `read(path)` gets a file by its path in the SimulationCraft repository. */
export async function generateRules(
  commit: string,
  classes: { class: string; specs: string[] }[],
  read: (path: string) => Promise<string>,
): Promise<GeneratedRules> {
  const out: ClassRules[] = []
  const mitigation = new Set<number>()
  let version = ''
  for (const entry of classes) {
    const facts = dumpFacts(await read(dumpPath(entry.class)))
    if (!version) version = facts.version
    for (const id of facts.mitigation) mitigation.add(id)
    const specs: Record<string, SpecRules> = {}
    for (const spec of entry.specs) {
      const walked = walkApl(parseApl(await read(aplPath(entry.class, spec))), facts.fillers)
      if (Object.keys(walked.actions).length === 0) {
        throw new Error(`${entry.class} ${spec}: the priority list has no actions`)
      }
      specs[spec] = walked
    }
    out.push({ class: entry.class, gameVersion: facts.version, simcCommit: commit, affected: facts.affected, specs })
  }
  return {
    classes: out,
    mitigation: { simcCommit: commit, gameVersion: version, ids: [...mitigation].sort((a, b) => a - b) },
  }
}
