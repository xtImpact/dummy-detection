/**
 * The Warcraft Logs client (architecture 5.2): a `WclTransport` plus questions per report.
 */
import type { WclTransport } from '../contracts/wcl'
import { type AnswerStore, createReportClient, type ReportClient } from './report'
import { createTransport, type Credentials } from './transport'

export interface WclClient extends WclTransport {
  report(code: string): ReportClient
}

export interface WclClientOptions {
  credentials: Credentials
  store?: AnswerStore
  fetch?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

export function createWclClient(options: WclClientOptions): WclClient {
  const transport = createTransport({ credentials: options.credentials, fetch: options.fetch, sleep: options.sleep })
  return clientOver(transport, options.store)
}

/** A client over an existing transport (the server's shared one), with its own answer store. */
export function clientOver(transport: WclTransport, store?: AnswerStore): WclClient {
  return {
    graphql: <T>(query: string) => transport.graphql<T>(query),
    report: (code) => createReportClient(transport, code, store),
  }
}
