import type { IncomingMessage } from 'node:http'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const MAX_BODY_BYTES = 1_000_000

function readBody(request: IncomingMessage): Promise<string> {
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

/**
 * The local API: every path under /api goes to `handle` in src/server/handle.ts, loaded through
 * Vite so that edits apply without a restart. This file only adapts Node requests.
 */
function localApi(): Plugin {
  return {
    name: 'dummy-detector-api',
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const url = request.url ?? ''
        if (!/^\/api(\/|\?|$)/.test(url)) return next()
        let status = 500
        let body: unknown
        try {
          const method = (request.method ?? 'GET').toUpperCase()
          const text = method === 'GET' || method === 'HEAD' ? undefined : await readBody(request)
          const { handle } = (await server.ssrLoadModule('/src/server/handle.ts')) as typeof import('./src/server/handle')
          const result = await handle({ method, url, host: request.headers.host ?? '', body: text })
          status = result.status
          body = result.body
        } catch (error) {
          body = { error: error instanceof Error ? error.message : String(error) }
        }
        response.statusCode = status
        response.setHeader('Content-Type', 'application/json; charset=utf-8')
        response.setHeader('Cache-Control', 'no-store')
        response.end(JSON.stringify(body ?? null))
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localApi()],
  server: {
    port: 5190,
    strictPort: true,
    // stored logs and baselines change while the app runs; they are not source
    watch: { ignored: ['**/data/**', '**/parity/**'] },
  },
  preview: {
    port: 5190,
    strictPort: true,
  },
})
