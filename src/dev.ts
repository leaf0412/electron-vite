import { spawn, type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
import type { Plugin, ViteDevServer } from 'vite'
import { build } from 'vite'
import { getEntryFilename } from './utils'
import { createLogger, banner } from './logger'

export interface StartOptions {
  entry: string
  env?: Record<string, string>
}

export class ElectronProcess extends EventEmitter {
  private process: ChildProcess | null = null

  get isRunning(): boolean {
    return this.process !== null
  }

  async start(options: StartOptions): Promise<void> {
    const wasRunning = this.isRunning
    await this.stop()

    const electronPath = this.resolveElectronPath()

    this.process = spawn(electronPath, [options.entry], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        ...options.env,
      },
    })

    const log = createLogger('main')

    this.process.stdout?.on('data', (data) => {
      log.info(data.toString().trimEnd())
    })

    this.process.stderr?.on('data', (data) => {
      log.error(data.toString().trimEnd())
    })

    // Internal ChildProcess listener — cleaned up by stop().
    // Distinct from public EventEmitter events on ElectronProcess.
    this.process.once('exit', (code, signal) => {
      this.process = null
      this.emit('exit', { code, signal })
    })

    if (wasRunning) {
      this.emit('restart', { pid: this.process.pid, entry: options.entry })
    }
    this.emit('start', { pid: this.process.pid, entry: options.entry })
  }

  async stop(): Promise<void> {
    if (!this.process) return

    return new Promise<void>((resolve) => {
      const proc = this.process!

      // Remove the listener registered in start() — stop() manages cleanup
      proc.removeAllListeners('exit')

      const timer = setTimeout(() => {
        if (this.process === proc) {
          proc.kill('SIGKILL')
          this.process = null
          resolve()
        }
      }, 3000)

      proc.once('exit', () => {
        clearTimeout(timer)
        this.process = null
        resolve()
      })

      proc.kill('SIGTERM')
    })
  }

  private resolveElectronPath(): string {
    // Resolve electron from the user's project (cwd), not from the plugin's location
    const require = createRequire(
      new URL(`file://${process.cwd()}/package.json`),
    )
    return require('electron') as unknown as string
  }
}

export function createDevPlugin(
  electronProcess: ElectronProcess,
): Plugin {
  let server: ViteDevServer
  let devUrl: string
  const log = createLogger('electron-vite')

  electronProcess.on('start', ({ pid }: { pid: number }) => {
    log.info(`Electron started (pid: ${pid})`)
  })

  electronProcess.on('exit', ({ code, signal }: { code: number | null; signal: string | null }) => {
    if (code === 0) {
      log.info('Electron exited')
      server?.close()
      process.exit(0)
    } else if (signal) {
      log.warn(`Electron killed by ${signal}`)
    } else {
      log.error(`Electron exited (code: ${code})`)
    }
  })

  return {
    name: 'electron-vite:dev',
    apply: 'serve',

    configureServer(devServer) {
      server = devServer

      // Note: no async needed — no awaits in body
      server.httpServer?.on('listening', () => {
        const addressInfo = server.httpServer!.address()
        const protocol = server.config.server.https ? 'https' : 'http'
        const port = typeof addressInfo === 'object' ? addressInfo?.port : 5173
        devUrl = `${protocol}://localhost:${port}`

        banner(devUrl)
        buildMainAndPreload(server, electronProcess, devUrl)
      })
    },
  }
}

function buildMainAndPreload(
  server: ViteDevServer,
  electronProcess: ElectronProcess,
  devUrl: string,
): void {
  const mainOutDir = server.config.environments.main?.build.outDir ?? 'dist/main'

  for (const envName of ['main', 'preload'] as const) {
    const envConfig = server.config.environments[envName]
    if (!envConfig) continue

    const log = createLogger(envName)
    let firstBuild = true

    build({
      configFile: server.config.configFile,
      mode: 'development',
      build: {
        watch: {},
        sourcemap: true,
        minify: false,
      },
      // `environment` selects which env to build (Vite 8 Environment API, not yet in InlineConfig types)
      ...({ environment: envName } as Record<string, unknown>),
      plugins: [
        {
          name: `electron-vite:${envName}-watcher`,
          buildStart() {
            if (!firstBuild) {
              log.info(`Rebuilding ${envName}...`)
            }
          },
          writeBundle(_options, bundle) {
            if (firstBuild) {
              log.info(`${envName === 'main' ? 'Main' : 'Preload'} ready`)
              firstBuild = false
            } else {
              log.info(envName === 'main' ? 'Restarting Electron...' : 'Reloading renderer')
            }

            if (envName === 'main') {
              const entryFile = getEntryFilename(bundle)
              if (!entryFile) {
                log.error('No entry chunk found in main bundle')
                return
              }
              electronProcess.start({
                entry: `${mainOutDir}/${entryFile}`,
                env: { VITE_DEV_SERVER_URL: devUrl },
              }).catch((err) => {
                log.error(`Failed to start Electron: ${err}`)
              })
            } else if (envName === 'preload') {
              server.environments.client.hot.send({ type: 'full-reload' })
            }
          },
        },
      ],
    }).catch((err) => {
      log.error(`Failed to build: ${err}`)
    })
  }
}
