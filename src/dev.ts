import { spawn, type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'
import type { Plugin, ViteDevServer } from 'vite'
import { createBuilder } from 'vite'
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

async function buildMainAndPreload(
  server: ViteDevServer,
  electronProcess: ElectronProcess,
  devUrl: string,
): Promise<void> {
  const mainOutDir = server.config.environments.main?.build.outDir ?? 'dist/main'

  // Use createBuilder to access Environment API for per-environment builds.
  // Standalone build() always builds client env — only builder supports env selection.
  const builder = await createBuilder({
    root: server.config.root,
    configFile: server.config.configFile,
    mode: 'development',
    build: {
      watch: {},
      sourcemap: true,
      minify: false,
    },
    plugins: [
      {
        name: 'electron-vite:dev-watcher',
        writeBundle(_options, bundle) {
          const envName = this.environment?.name as string
          if (envName !== 'main' && envName !== 'preload') return

          if (envName === 'main') {
            const entryFile = getEntryFilename(bundle)
            if (!entryFile) {
              createLogger(envName).error('No entry chunk found in main bundle')
              return
            }
            electronProcess.start({
              entry: `${mainOutDir}/${entryFile}`,
              env: { VITE_DEV_SERVER_URL: devUrl },
            }).catch((err) => {
              createLogger(envName).error(`Failed to start Electron: ${err}`)
            })
          } else if (envName === 'preload') {
            server.environments.client.hot.send({ type: 'full-reload' })
          }
        },
      },
    ],
  })

  const log = createLogger('electron-vite')

  for (const envName of ['main', 'preload'] as const) {
    const env = builder.environments[envName]
    if (!env) continue

    // Do NOT await — watch-mode build stays active indefinitely.
    // builder.build() resolves immediately with the watcher, not when build completes.
    builder.build(env).catch((err) => {
      log.error(`Failed to build ${envName}: ${err}`)
    })
  }
}
