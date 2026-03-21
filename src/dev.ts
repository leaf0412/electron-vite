import { spawn, type ChildProcess } from 'node:child_process'
import { createRequire } from 'node:module'
import type { Plugin, ViteDevServer } from 'vite'
import { build } from 'vite'

export interface StartOptions {
  entry: string
  env?: Record<string, string>
}

export class ElectronProcess {
  private process: ChildProcess | null = null

  get isRunning(): boolean {
    return this.process !== null
  }

  async start(options: StartOptions): Promise<void> {
    await this.stop()

    const electronPath = this.resolveElectronPath()

    this.process = spawn(electronPath, [options.entry], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        ...process.env,
        ...options.env,
      },
    })

    this.process.stdout?.on('data', (data) => {
      console.log(`[main] ${data.toString().trimEnd()}`)
    })

    this.process.stderr?.on('data', (data) => {
      console.error(`[main] ${data.toString().trimEnd()}`)
    })

    this.process.on('exit', () => {
      this.process = null
    })
  }

  async stop(): Promise<void> {
    if (!this.process) return

    return new Promise<void>((resolve) => {
      const proc = this.process!
      const timer = setTimeout(() => {
        if (this.process === proc) {
          proc.kill('SIGKILL')
          this.process = null
          resolve()
        }
      }, 3000)

      proc.on('exit', () => {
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

  return {
    name: 'electron-vite:dev',
    apply: 'serve',

    configureServer(devServer) {
      server = devServer

      server.httpServer?.on('listening', async () => {
        const addressInfo = server.httpServer!.address()
        const protocol = server.config.server.https ? 'https' : 'http'
        const port = typeof addressInfo === 'object' ? addressInfo?.port : 5173
        devUrl = `${protocol}://localhost:${port}`

        await buildMainAndPreload(server, electronProcess, devUrl)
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

  for (const envName of ['main', 'preload'] as const) {
    const envConfig = server.config.environments[envName]
    if (!envConfig) continue

    await build({
      configFile: server.config.configFile || undefined,
      mode: 'development',
      environment: envName,
      build: {
        watch: {},
        sourcemap: true,
        minify: false,
      },
      plugins: [
        {
          name: `electron-vite:${envName}-watcher`,
          closeBundle() {
            if (envName === 'main') {
              electronProcess.start({
                entry: `${mainOutDir}/index.js`,
                env: { VITE_DEV_SERVER_URL: devUrl },
              })
            } else if (envName === 'preload') {
              server.environments.client.hot.send({ type: 'full-reload' })
            }
          },
        },
      ],
    })
  }
}
