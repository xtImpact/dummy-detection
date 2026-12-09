/** The Warcraft Logs layer (architecture 5.2, spec wcl.md). Imports contracts only; no `node:*`. */
export { parseReportCode } from './code'
export { clientOver, createWclClient, type WclClient, type WclClientOptions } from './client'
export { fetchLog } from './fetchLog'
export { fetchStatus } from './status'
export type { AnswerStore, EventsQuery, FieldRequest, ReportClient, StoredRequest } from './report'
export { requestKey } from './hash'
export { createTransport, type Credentials } from './transport'
