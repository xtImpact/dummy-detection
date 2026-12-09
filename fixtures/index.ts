/**
 * `fixtureReport` = the sample report plus every `fixtures/mechanics/<mechanic id>.ts`
 * (default export = that mechanic's result). Slices add files; nobody edits this one.
 */
import type { Report } from '../src/contracts/report'
import { sampleReport } from './sampleReport'

const files = import.meta.glob<{ default: unknown }>('./mechanics/*.ts', { eager: true })

const mechanics: Record<string, unknown> = {}
for (const [path, module] of Object.entries(files)) {
  const id = path.slice(path.lastIndexOf('/') + 1).replace(/\.ts$/, '')
  if (!id.endsWith('.test')) mechanics[id] = module.default
}

export const fixtureReport: Report = { ...sampleReport, mechanics: { ...sampleReport.mechanics, ...mechanics } }

export { sampleReport, PLAYER } from './sampleReport'
