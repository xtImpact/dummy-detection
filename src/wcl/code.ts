/**
 * Report codes (spec wcl.md 1.4): bare, or inside a link such as
 * `https://www.warcraftlogs.com/reports/AbCd1234EfGh#fight=3`.
 */
import { REPORT_CODE_PATTERN } from '../contracts/api'

const IN_LINK = /reports\/([A-Za-z0-9]{10,24})/

/** The report code in `input`, or null when there is none. */
export function parseReportCode(input: string): string | null {
  const text = String(input ?? '').trim()
  const linked = IN_LINK.exec(text)
  const candidate = linked ? linked[1] : text
  return REPORT_CODE_PATTERN.test(candidate) ? candidate : null
}
