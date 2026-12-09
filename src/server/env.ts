/**
 * Warcraft Logs keys from `<repo>/.env`, read again on every call (spec wcl.md 1.1), else from
 * the process environment (hosting, docs/hosting.md). The values are never logged and never
 * sent to the browser.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ApiFailure } from './module'

export const KEY_NAMES = ['WCL_CLIENT_ID', 'WCL_CLIENT_SECRET'] as const

/** `KEY=value` lines; `#` comments and blank lines skipped, surrounding whitespace and quotes removed. */
export function parseEnv(text: string): Record<string, string> {
  const values: Record<string, string> = {}
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq <= 0) continue
    const key = trimmed.slice(0, eq).replace(/^export\s+/, '').trim()
    let value = trimmed.slice(eq + 1).trim()
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.at(-1) === value[0]) {
      value = value.slice(1, -1).trim()
    }
    values[key] = value
  }
  return values
}

/** The two keys, or `ApiFailure(503)` naming both when either is missing or empty. */
export function readWclCredentials(
  root: string,
  env: Record<string, string | undefined> = process.env,
): { clientId: string; clientSecret: string } {
  let values: Record<string, string> = {}
  try {
    values = parseEnv(readFileSync(join(root, '.env'), 'utf8'))
  } catch {
    // no .env: same answer as empty keys
  }
  const pick = (name: (typeof KEY_NAMES)[number]) => values[name]?.trim() || env[name]?.trim() || ''
  const clientId = pick('WCL_CLIENT_ID')
  const clientSecret = pick('WCL_CLIENT_SECRET')
  if (clientId === '' || clientSecret === '') {
    throw new ApiFailure(
      503,
      'Warcraft Logs keys are missing: fill in WCL_CLIENT_ID and WCL_CLIENT_SECRET in the .env file at the project root.',
    )
  }
  return { clientId, clientSecret }
}
