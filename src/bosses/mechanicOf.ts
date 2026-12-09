import type { MechanicModule } from '../contracts/boss'
import type { Report } from '../contracts/report'

/**
 * Typed read of one mechanic's result: `mechanicOf(report, eggCarriers)`.
 * Undefined when the report has no such key (another boss, or an older engine).
 */
export function mechanicOf<Result>(report: Report, module: MechanicModule<Result, any>): Result | undefined {
  return report.mechanics[module.id] as Result | undefined
}
