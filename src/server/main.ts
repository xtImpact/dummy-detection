/** Entry of the hosting server (`npm start`, the Docker image). Settings: docs/hosting.md. */
import { createHandler } from './handle'
import { configFromEnv, createAppServer } from './serve'

let config
try {
  config = configFromEnv(process.env, process.cwd())
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}

const server = createAppServer(config, createHandler({ root: config.root, dataDir: config.dataDir }))
server.listen(config.port, config.host, () => {
  const shown = config.host.includes(':') ? `[${config.host}]` : config.host
  console.log(`Dummy Detector on http://${shown}:${config.port} (${config.password ? 'site password on' : 'no site password'}, data in ${config.dataDir})`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 5000).unref()
  })
}
