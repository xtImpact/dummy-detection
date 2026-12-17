/**
 * Typed calls to the local server's log endpoints (contracts/api.ts). Errors carry the
 * server's `ApiError` text.
 */
import {
  API,
  REPORT_CODE_PATTERN,
  type ApiError,
  type LogDeleteResponse,
  type LogPatch,
  type LogPatchResponse,
  type LogsResponse,
  type LogStatus,
} from '../contracts/api'
import type { Report } from '../contracts/report'

export class ApiRequestError extends Error {
  constructor(
    message: string,
    /** HTTP status; 0 when the server could not be reached */
    readonly status: number,
  ) {
    super(message)
    this.name = 'ApiRequestError'
  }
}

export type ReportMode = 'stored' | 'reanalyze' | 'refresh'

export interface LogApi {
  listLogs(): Promise<LogsResponse>
  /** stored: the stored copy (analysed when none); reanalyze: stored answers reused; refresh: everything downloaded */
  report(code: string, mode?: ReportMode): Promise<Report>
  status(code: string): Promise<LogStatus>
  patch(code: string, body: LogPatch): Promise<LogPatchResponse>
  remove(code: string): Promise<LogDeleteResponse>
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, { ...init, headers: { Accept: 'application/json', ...init?.headers } })
  } catch (error) {
    throw new ApiRequestError(`The local server did not answer (${messageOf(error)})`, 0)
  }
  const text = await response.text()
  let body: unknown = null
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = null
  }
  if (!response.ok) {
    const message =
      body && typeof body === 'object' && typeof (body as ApiError).error === 'string'
        ? (body as ApiError).error
        : `${response.status} ${response.statusText || 'error'}`.trim()
    throw new ApiRequestError(message, response.status)
  }
  if (body === null) throw new ApiRequestError('The server sent an empty or unreadable answer', response.status)
  return body as T
}

export function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  return typeof error === 'string' ? error : 'unknown error'
}

export const logApi: LogApi = {
  listLogs: () => call<LogsResponse>(API.logs),
  report: (code, mode = 'stored') => {
    const query = mode === 'reanalyze' ? '?reanalyze=1' : mode === 'refresh' ? '?refresh=1' : ''
    return call<Report>(API.log(code) + query)
  },
  status: (code) => call<LogStatus>(API.logStatus(code)),
  patch: (code, body) =>
    call<LogPatchResponse>(API.log(code), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  remove: (code) => call<LogDeleteResponse>(API.log(code), { method: 'DELETE' }),
}

/** A report code from a link or a bare code (spec wcl.md 1.4); null when invalid. */
export function parseReportCode(input: string): string | null {
  const text = input.trim()
  const inLink = /reports\/([A-Za-z0-9]{10,24})/.exec(text)
  const candidate = inLink ? inLink[1] : text
  return REPORT_CODE_PATTERN.test(candidate) ? candidate : null
}
