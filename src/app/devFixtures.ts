/**
 * The dev fixture log (architecture 13.1): with `import.meta.env.DEV` the log code `fixture`
 * shows `fixtureReport` without the server. Not part of a production build.
 */
import type { Report } from '../contracts/report'
import { FIXTURE_LOG } from './route'

export async function loadDevFixtures(): Promise<Record<string, Report>> {
  if (!import.meta.env.DEV) return {}
  try {
    const { fixtureReport } = await import('../../fixtures/index')
    return { [FIXTURE_LOG]: fixtureReport }
  } catch (error) {
    console.warn('The fixture log could not be loaded', error)
    return {}
  }
}
