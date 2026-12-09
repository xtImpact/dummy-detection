/**
 * Answer-store keys: a hash of the structured request (architecture 5.2), never of the query text.
 * Uses the Web Crypto API that both Node and browsers provide as a global.
 */

/** JSON with object keys sorted at every level and `undefined` fields left out. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null'
  if (Array.isArray(value)) return `[${value.map((item) => (item === undefined ? 'null' : stableStringify(item))).join(',')}]`
  const record = value as Record<string, unknown>
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`
}

/** Hex SHA-256 of the stable JSON of `request`. */
export async function requestKey(request: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(stableStringify(request))
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
