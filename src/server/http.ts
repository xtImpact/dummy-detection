/** Node request helpers shared by the dev server plugin (vite.config.ts) and the hosting server. */
import type { IncomingMessage } from 'node:http'

export const MAX_BODY_BYTES = 1_000_000

/** The request body as text; rejects beyond `MAX_BODY_BYTES`. */
export function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = []
    let size = 0
    request.on('data', (part: Buffer) => {
      size += part.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('request body too large'))
        request.destroy()
        return
      }
      parts.push(part)
    })
    request.on('end', () => resolve(Buffer.concat(parts).toString('utf8')))
    request.on('error', reject)
  })
}
