# vite-plugin-electron Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Vite 8 plugin that uses Environment API to handle Electron's main/preload/renderer builds in a single Vite instance.

**Architecture:** Plugin registers `main` and `preload` as custom node-targeted environments via `config` hook, reuses built-in `client` for renderer. Dev mode uses programmatic `build()` in watch mode for main/preload + `child_process.spawn` for Electron process management. Production uses `builder.buildApp()` for parallel multi-environment builds.

**Tech Stack:** TypeScript, Vite 8 (Environment API), tsup, vitest

**Spec:** `_docs/specs/2026-03-22-vite-plugin-electron-design.md`

---

## File Structure

```
src/
├── index.ts              # Plugin entry — exports electron() factory, composes sub-plugins
├── config.ts             # config hook — register environments, set defaults
├── externals.ts          # resolveId hook — externalize electron/node builtins
├── dev.ts                # configureServer hook — watch builds + Electron process manager
├── build.ts              # builder.buildApp hook — parallel multi-env production build
└── utils.ts              # Shared helpers: default entries, node builtins list, logger

tests/
├── config.test.ts        # Environment registration, defaults, user overrides
├── externals.test.ts     # External resolution for electron/node/native modules
├── build.test.ts         # buildApp orchestration
├── dev.test.ts           # Process manager lifecycle
└── utils.test.ts         # Helper functions

playground/
├── src/
│   ├── main/index.ts
│   ├── preload/index.ts
│   └── renderer/
│       ├── main.ts
│       └── App.vue        # or plain HTML, TBD
├── index.html
├── vite.config.ts
├── package.json
└── tsconfig.json
```

---

### Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `tsup.config.ts`
- Create: `vitest.config.ts`
- Create: `src/index.ts` (stub)

- [ ] **Step 1: Create package.json**

```json
{
  "name": "vite-plugin-electron",
  "version": "0.0.1",
  "type": "module",
  "main": "dist/index.cjs",
  "module": "dist/index.js",
  "types": "dist/index.d.ts",
  "exports": {
    ".": {
      "import": "./dist/index.js",
      "require": "./dist/index.cjs",
      "types": "./dist/index.d.ts"
    }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsup",
    "dev": "tsup --watch",
    "test": "vitest",
    "test:run": "vitest run"
  },
  "peerDependencies": {
    "vite": "^8.0.0",
    "electron": ">=28.0.0"
  },
  "devDependencies": {
    "typescript": "^5.7.0",
    "tsup": "^8.0.0",
    "vite": "^8.0.0",
    "vitest": "^3.0.0"
  }
}
```

- [ ] **Step 2: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "declaration": true,
    "outDir": "dist",
    "rootDir": "src",
    "types": ["node"]
  },
  "include": ["src"],
  "exclude": ["node_modules", "dist", "playground", "tests"]
}
```

- [ ] **Step 3: Create tsup.config.ts**

```ts
import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  external: ['vite'],
})
```

- [ ] **Step 4: Create vitest.config.ts**

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
  },
})
```

- [ ] **Step 5: Create stub src/index.ts**

```ts
import type { Plugin } from 'vite'

export interface ElectronPluginOptions {
  main?: {
    entry?: string
  }
  preload?: {
    entry?: string
  }
  renderer?: Record<string, unknown>
}

export default function electron(_options?: ElectronPluginOptions): Plugin[] {
  return []
}
```

- [ ] **Step 6: Install dependencies**

Run: `pnpm install`

- [ ] **Step 7: Verify setup**

Run: `pnpm test:run`
Expected: vitest runs with 0 tests, exits cleanly

- [ ] **Step 8: Commit**

```bash
git add package.json tsconfig.json tsup.config.ts vitest.config.ts src/index.ts pnpm-lock.yaml
git commit -m "feat: scaffold project with tsup, vitest, stub plugin entry"
```

---

### Task 2: Utils — Node Builtins & Externals List

**Files:**
- Create: `src/utils.ts`
- Create: `tests/utils.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/utils.test.ts
import { describe, it, expect } from 'vitest'
import { isNodeBuiltin, isElectronModule, getExternals, resolveEntry } from '../src/utils'

describe('isNodeBuiltin', () => {
  it('recognizes bare node builtins', () => {
    expect(isNodeBuiltin('fs')).toBe(true)
    expect(isNodeBuiltin('path')).toBe(true)
    expect(isNodeBuiltin('child_process')).toBe(true)
  })

  it('recognizes node: prefixed builtins', () => {
    expect(isNodeBuiltin('node:fs')).toBe(true)
    expect(isNodeBuiltin('node:path')).toBe(true)
  })

  it('rejects non-builtins', () => {
    expect(isNodeBuiltin('express')).toBe(false)
    expect(isNodeBuiltin('vite')).toBe(false)
  })
})

describe('isElectronModule', () => {
  it('recognizes electron', () => {
    expect(isElectronModule('electron')).toBe(true)
  })

  it('recognizes electron subpaths', () => {
    expect(isElectronModule('electron/main')).toBe(true)
    expect(isElectronModule('electron/renderer')).toBe(true)
    expect(isElectronModule('electron/common')).toBe(true)
  })

  it('rejects non-electron modules', () => {
    expect(isElectronModule('electron-builder')).toBe(false)
  })
})

describe('getExternals', () => {
  it('returns a function that externalizes node builtins and electron', () => {
    const external = getExternals()
    expect(external('fs')).toBe(true)
    expect(external('node:fs')).toBe(true)
    expect(external('electron')).toBe(true)
    expect(external('electron/main')).toBe(true)
    expect(external('lodash')).toBe(false)
  })
})

describe('resolveEntry', () => {
  it('returns provided entry as-is', () => {
    expect(resolveEntry('src/main/entry.ts', 'src/main/index.ts')).toBe('src/main/entry.ts')
  })

  it('returns default when entry is undefined', () => {
    expect(resolveEntry(undefined, 'src/main/index.ts')).toBe('src/main/index.ts')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:run tests/utils.test.ts`
Expected: FAIL — cannot find module `../src/utils`

- [ ] **Step 3: Implement utils.ts**

```ts
// src/utils.ts
import { builtinModules } from 'node:module'

const nodeBuiltins = new Set([
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
])

export function isNodeBuiltin(id: string): boolean {
  return nodeBuiltins.has(id)
}

export function isElectronModule(id: string): boolean {
  return id === 'electron' || id.startsWith('electron/')
}

export function getExternals(): (id: string) => boolean {
  return (id: string) => isNodeBuiltin(id) || isElectronModule(id)
}

export function resolveEntry(
  entry: string | undefined,
  defaultEntry: string,
): string {
  return entry ?? defaultEntry
}

export const DEFAULT_MAIN_ENTRY = 'src/main/index.ts'
export const DEFAULT_PRELOAD_ENTRY = 'src/preload/index.ts'
export const DEFAULT_OUTDIR = {
  main: 'dist/main',
  preload: 'dist/preload',
  renderer: 'dist/renderer',
} as const
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:run tests/utils.test.ts`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add src/utils.ts tests/utils.test.ts
git commit -m "feat: add utils for node builtins, electron externals, entry resolution"
```

---

### Task 3: Config — Environment Registration

**Files:**
- Create: `src/config.ts`
- Create: `tests/config.test.ts`
- Modify: `src/index.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/config.test.ts
import { describe, it, expect } from 'vitest'
import { createConfigPlugin } from '../src/config'
import type { ElectronPluginOptions } from '../src/index'

// Helper to invoke the config hook and extract the returned config
function invokeConfigHook(options?: ElectronPluginOptions) {
  const plugin = createConfigPlugin(options)
  const hook = plugin.config as Function
  return hook({}, { command: 'serve' })
}

describe('createConfigPlugin', () => {
  it('registers main and preload environments', () => {
    const config = invokeConfigHook()
    expect(config.environments).toHaveProperty('main')
    expect(config.environments).toHaveProperty('preload')
  })

  it('does not register a renderer environment', () => {
    const config = invokeConfigHook()
    expect(config.environments).not.toHaveProperty('renderer')
  })

  it('sets main environment as node/ESM', () => {
    const config = invokeConfigHook()
    const main = config.environments.main
    expect(main.consumer).toBe('server')
    expect(main.resolve.conditions).toContain('node')
    expect(main.build.rollupOptions.output.format).toBe('es')
  })

  it('sets preload environment as node/CJS', () => {
    const config = invokeConfigHook()
    const preload = config.environments.preload
    expect(preload.consumer).toBe('server')
    expect(preload.build.rollupOptions.output.format).toBe('cjs')
  })

  it('uses default entries when not specified', () => {
    const config = invokeConfigHook()
    expect(config.environments.main.build.rollupOptions.input).toBe('src/main/index.ts')
    expect(config.environments.preload.build.rollupOptions.input).toBe('src/preload/index.ts')
  })

  it('uses custom entries when specified', () => {
    const config = invokeConfigHook({
      main: { entry: 'src/electron/main.ts' },
      preload: { entry: 'src/electron/preload.ts' },
    })
    expect(config.environments.main.build.rollupOptions.input).toBe('src/electron/main.ts')
    expect(config.environments.preload.build.rollupOptions.input).toBe('src/electron/preload.ts')
  })

  it('sets outDir for main and preload', () => {
    const config = invokeConfigHook()
    expect(config.environments.main.build.outDir).toBe('dist/main')
    expect(config.environments.preload.build.outDir).toBe('dist/preload')
  })

  it('enables inlineDynamicImports for single-file bundles', () => {
    const config = invokeConfigHook()
    expect(config.environments.main.build.rollupOptions.output.inlineDynamicImports).toBe(true)
    expect(config.environments.preload.build.rollupOptions.output.inlineDynamicImports).toBe(true)
  })

  it('sets renderer base to ./ for build command', () => {
    const plugin = createConfigPlugin()
    const hook = plugin.config as Function
    const config = hook({}, { command: 'build' })
    expect(config.base).toBe('./')
  })

  it('does not override base for serve command', () => {
    const config = invokeConfigHook()
    expect(config.base).toBeUndefined()
  })

  it('configures builder.buildApp for parallel builds', () => {
    const config = invokeConfigHook()
    expect(config.builder).toBeDefined()
    expect(typeof config.builder.buildApp).toBe('function')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:run tests/config.test.ts`
Expected: FAIL — cannot find module `../src/config`

- [ ] **Step 3: Implement config.ts**

```ts
// src/config.ts
import type { Plugin } from 'vite'
import type { ElectronPluginOptions } from './index'
import {
  resolveEntry,
  DEFAULT_MAIN_ENTRY,
  DEFAULT_PRELOAD_ENTRY,
  DEFAULT_OUTDIR,
} from './utils'

export function createConfigPlugin(options?: ElectronPluginOptions): Plugin {
  const mainEntry = resolveEntry(options?.main?.entry, DEFAULT_MAIN_ENTRY)
  const preloadEntry = resolveEntry(options?.preload?.entry, DEFAULT_PRELOAD_ENTRY)

  return {
    name: 'electron-vite:config',

    config(_userConfig, { command }) {
      return {
        ...(command === 'build' ? { base: './' } : {}),

        environments: {
          main: {
            consumer: 'server',
            resolve: {
              conditions: ['node'],
            },
            dev: {
              createEnvironment: undefined, // use default DevEnvironment
            },
            build: {
              outDir: DEFAULT_OUTDIR.main,
              rollupOptions: {
                input: mainEntry,
                output: {
                  format: 'es',
                  inlineDynamicImports: true,
                },
              },
            },
          },
          preload: {
            consumer: 'server',
            resolve: {
              conditions: ['node'],
            },
            dev: {
              createEnvironment: undefined,
            },
            build: {
              outDir: DEFAULT_OUTDIR.preload,
              rollupOptions: {
                input: preloadEntry,
                output: {
                  format: 'cjs',
                  inlineDynamicImports: true,
                },
              },
            },
          },
          client: {
            build: {
              outDir: DEFAULT_OUTDIR.renderer,
            },
          },
        },

        builder: {
          buildApp: async (builder) => {
            await Promise.all([
              builder.build(builder.environments.client),
              builder.build(builder.environments.main),
              builder.build(builder.environments.preload),
            ])
          },
        },
      }
    },
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:run tests/config.test.ts`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add src/config.ts tests/config.test.ts
git commit -m "feat: config plugin — register main/preload environments via Environment API"
```

---

### Task 4: Externals — resolveId Hook

**Files:**
- Create: `src/externals.ts`
- Create: `tests/externals.test.ts`
- Modify: `src/index.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/externals.test.ts
import { describe, it, expect } from 'vitest'
import { createExternalsPlugin } from '../src/externals'

// Simulate Vite's resolveId by calling the hook directly
function callResolveId(plugin: any, id: string, envName: string) {
  const hook = plugin.resolveId as Function
  // Simulate `this.environment.name`
  return hook.call({ environment: { name: envName } }, id)
}

describe('createExternalsPlugin', () => {
  const plugin = createExternalsPlugin()

  it('externalizes electron in main env', () => {
    const result = callResolveId(plugin, 'electron', 'main')
    expect(result).toEqual({ id: 'electron', external: true })
  })

  it('externalizes electron subpaths in preload env', () => {
    const result = callResolveId(plugin, 'electron/main', 'preload')
    expect(result).toEqual({ id: 'electron/main', external: true })
  })

  it('externalizes node builtins in main env', () => {
    const result = callResolveId(plugin, 'fs', 'main')
    expect(result).toEqual({ id: 'fs', external: true })
  })

  it('externalizes node: prefixed builtins', () => {
    const result = callResolveId(plugin, 'node:path', 'main')
    expect(result).toEqual({ id: 'node:path', external: true })
  })

  it('does not externalize in client env', () => {
    const result = callResolveId(plugin, 'electron', 'client')
    expect(result).toBeUndefined()
  })

  it('does not externalize regular npm packages', () => {
    const result = callResolveId(plugin, 'lodash', 'main')
    expect(result).toBeUndefined()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:run tests/externals.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement externals.ts**

```ts
// src/externals.ts
import type { Plugin } from 'vite'
import { getExternals } from './utils'

const NODE_ENVS = new Set(['main', 'preload'])

export function createExternalsPlugin(): Plugin {
  const isExternal = getExternals()

  return {
    name: 'electron-vite:externals',

    resolveId(id) {
      if (!NODE_ENVS.has(this.environment.name)) return
      if (isExternal(id)) {
        return { id, external: true }
      }
    },
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:run tests/externals.test.ts`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add src/externals.ts tests/externals.test.ts
git commit -m "feat: externals plugin — auto-externalize electron and node builtins"
```

---

### Task 5: Dev — Electron Process Manager

**Files:**
- Create: `src/dev.ts`
- Create: `tests/dev.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/dev.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ElectronProcess, createDevPlugin } from '../src/dev'
import { type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'

// Mock child_process.spawn
vi.mock('node:child_process', () => ({
  spawn: vi.fn(),
}))

// Mock electron path resolution
vi.mock('electron', () => ({ default: '/mock/electron' }), { virtual: true })

import { spawn } from 'node:child_process'
const mockSpawn = vi.mocked(spawn)

function createMockProcess(): ChildProcess {
  const proc = new EventEmitter() as ChildProcess
  proc.pid = 12345
  proc.kill = vi.fn().mockReturnValue(true)
  proc.stdout = new EventEmitter() as any
  proc.stderr = new EventEmitter() as any
  return proc
}

describe('createDevPlugin', () => {
  it('returns a plugin with correct name and apply', () => {
    const manager = new ElectronProcess()
    const plugin = createDevPlugin(manager)
    expect(plugin.name).toBe('electron-vite:dev')
    expect(plugin.apply).toBe('serve')
  })

  it('has a configureServer hook', () => {
    const manager = new ElectronProcess()
    const plugin = createDevPlugin(manager)
    expect(typeof plugin.configureServer).toBe('function')
  })
})

describe('ElectronProcess', () => {
  let manager: ElectronProcess

  beforeEach(() => {
    manager = new ElectronProcess()
    vi.clearAllMocks()
  })

  afterEach(async () => {
    await manager.stop()
  })

  it('starts an Electron process with correct args', async () => {
    const mockProc = createMockProcess()
    mockSpawn.mockReturnValue(mockProc as any)

    await manager.start({
      entry: 'dist/main/index.js',
      env: { VITE_DEV_SERVER_URL: 'http://localhost:5173' },
    })

    expect(mockSpawn).toHaveBeenCalledWith(
      '/mock/electron',
      ['.'],
      expect.objectContaining({
        env: expect.objectContaining({
          VITE_DEV_SERVER_URL: 'http://localhost:5173',
        }),
      }),
    )
  })

  it('kills existing process before starting a new one', async () => {
    const proc1 = createMockProcess()
    const proc2 = createMockProcess()
    mockSpawn.mockReturnValueOnce(proc1 as any).mockReturnValueOnce(proc2 as any)

    await manager.start({ entry: 'dist/main/index.js' })

    // Simulate process exit when killed
    proc1.kill = vi.fn(() => {
      process.nextTick(() => proc1.emit('exit', 0, null))
      return true
    })

    await manager.start({ entry: 'dist/main/index.js' })
    expect(proc1.kill).toHaveBeenCalled()
    expect(mockSpawn).toHaveBeenCalledTimes(2)
  })

  it('stop resolves when process exits', async () => {
    const mockProc = createMockProcess()
    mockSpawn.mockReturnValue(mockProc as any)

    await manager.start({ entry: 'dist/main/index.js' })

    mockProc.kill = vi.fn(() => {
      process.nextTick(() => mockProc.emit('exit', 0, null))
      return true
    })

    await manager.stop()
    expect(mockProc.kill).toHaveBeenCalled()
  })

  it('reports running state', async () => {
    const mockProc = createMockProcess()
    mockSpawn.mockReturnValue(mockProc as any)

    expect(manager.isRunning).toBe(false)
    await manager.start({ entry: 'dist/main/index.js' })
    expect(manager.isRunning).toBe(true)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:run tests/dev.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement dev.ts**

```ts
// src/dev.ts
import { spawn, type ChildProcess } from 'node:child_process'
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

    const electronPath = await this.resolveElectronPath()

    this.process = spawn(electronPath, ['.'], {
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
      proc.on('exit', () => {
        this.process = null
        resolve()
      })

      proc.kill('SIGTERM')

      // Fallback to SIGKILL after 3s
      setTimeout(() => {
        if (this.process === proc) {
          proc.kill('SIGKILL')
        }
      }, 3000)
    })
  }

  private async resolveElectronPath(): Promise<string> {
    const electron = await import('electron')
    return (electron.default || electron) as unknown as string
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

        // Kick off watch-mode builds for main and preload
        // These use the full project vite.config.ts (not configFile: false)
        // so all registered plugins (including externals) apply correctly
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

    // Use build() with the project's config file so environment-aware
    // plugins (externals, etc.) are included in the build pipeline.
    // Pass environment option to target the specific environment.
    await build({
      // Inherit the project's vite.config.ts
      configFile: server.config.configFile || undefined,
      mode: 'development',
      // Target this specific environment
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
              // Restart Electron on main rebuild
              electronProcess.start({
                entry: `${mainOutDir}/index.js`,
                env: { VITE_DEV_SERVER_URL: devUrl },
              })
            } else if (envName === 'preload') {
              // Trigger renderer reload on preload rebuild
              server.environments.client.hot.send({ type: 'full-reload' })
            }
          },
        },
      ],
    })
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:run tests/dev.test.ts`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add src/dev.ts tests/dev.test.ts
git commit -m "feat: dev plugin — Electron process manager with restart and cleanup"
```

---

### Task 6: Build — Production buildApp

**Files:**
- Create: `src/build.ts`
- Create: `tests/build.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/build.test.ts
import { describe, it, expect, vi } from 'vitest'
import { createBuildPlugin } from '../src/build'

describe('createBuildPlugin', () => {
  it('has name electron-vite:build', () => {
    const plugin = createBuildPlugin()
    expect(plugin.name).toBe('electron-vite:build')
  })

  it('only applies to build command', () => {
    const plugin = createBuildPlugin()
    expect(plugin.apply).toBe('build')
  })

  it('disables sourcemap by default in build', () => {
    const plugin = createBuildPlugin()
    const hook = plugin.config as Function
    const config = hook({}, { command: 'build' })
    expect(config.build.sourcemap).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:run tests/build.test.ts`
Expected: FAIL

- [ ] **Step 3: Implement build.ts**

```ts
// src/build.ts
import type { Plugin } from 'vite'
import { DEFAULT_OUTDIR } from './utils'

export function createBuildPlugin(): Plugin {
  return {
    name: 'electron-vite:build',
    apply: 'build',

    config() {
      return {
        build: {
          sourcemap: false,
        },
      }
    },
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:run tests/build.test.ts`
Expected: all PASS

- [ ] **Step 5: Commit**

```bash
git add src/build.ts tests/build.test.ts
git commit -m "feat: build plugin — set renderer outDir for production builds"
```

---

### Task 7: Compose — Wire All Plugins Together

**Files:**
- Modify: `src/index.ts`
- Create: `tests/index.test.ts`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/index.test.ts
import { describe, it, expect } from 'vitest'
import electron from '../src/index'

describe('electron()', () => {
  it('returns an array of plugins', () => {
    const plugins = electron()
    expect(Array.isArray(plugins)).toBe(true)
  })

  it('returns 4 plugins: config, externals, dev, build', () => {
    const plugins = electron()
    const names = plugins.map((p) => p.name)
    expect(names).toContain('electron-vite:config')
    expect(names).toContain('electron-vite:externals')
    expect(names).toContain('electron-vite:dev')
    expect(names).toContain('electron-vite:build')
  })

  it('accepts empty options', () => {
    expect(() => electron()).not.toThrow()
    expect(() => electron({})).not.toThrow()
  })

  it('passes main entry to config plugin', () => {
    const plugins = electron({ main: { entry: 'custom/main.ts' } })
    const configPlugin = plugins.find((p) => p.name === 'electron-vite:config')!
    const hook = configPlugin.config as Function
    const config = hook({}, { command: 'serve' })
    expect(config.environments.main.build.rollupOptions.input).toBe('custom/main.ts')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm test:run tests/index.test.ts`
Expected: FAIL

- [ ] **Step 3: Update src/index.ts to compose all plugins**

```ts
// src/index.ts
import type { Plugin } from 'vite'
import { createConfigPlugin } from './config'
import { createExternalsPlugin } from './externals'
import { createDevPlugin, ElectronProcess } from './dev'
import { createBuildPlugin } from './build'

export interface ElectronPluginOptions {
  main?: {
    entry?: string
  }
  preload?: {
    entry?: string
  }
  renderer?: Record<string, unknown>
}

export default function electron(options?: ElectronPluginOptions): Plugin[] {
  const electronProcess = new ElectronProcess()

  return [
    createConfigPlugin(options),
    createExternalsPlugin(),
    createDevPlugin(electronProcess),
    createBuildPlugin(),
  ]
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pnpm test:run tests/index.test.ts`
Expected: all PASS

- [ ] **Step 5: Run all tests**

Run: `pnpm test:run`
Expected: all test suites PASS

- [ ] **Step 6: Commit**

```bash
git add src/index.ts tests/index.test.ts
git commit -m "feat: compose config, externals, dev, build plugins into electron()"
```

---

### Task 8: Playground — Integration Validation

**Files:**
- Create: `playground/package.json`
- Create: `playground/vite.config.ts`
- Create: `playground/tsconfig.json`
- Create: `playground/index.html`
- Create: `playground/src/main/index.ts`
- Create: `playground/src/preload/index.ts`
- Create: `playground/src/renderer/main.ts`

- [ ] **Step 1: Create playground/package.json**

```json
{
  "name": "electron-vite-playground",
  "private": true,
  "type": "module",
  "main": "dist/main/index.js",
  "scripts": {
    "dev": "vite",
    "build": "vite build --app"
  },
  "dependencies": {
    "vite-plugin-electron": "link:.."
  },
  "devDependencies": {
    "electron": "^35.0.0",
    "vite": "^8.0.0",
    "typescript": "^5.7.0"
  }
}
```

- [ ] **Step 2: Create playground/vite.config.ts**

```ts
import { defineConfig } from 'vite'
import electron from 'vite-plugin-electron'

export default defineConfig({
  plugins: [
    electron({
      main: { entry: 'src/main/index.ts' },
      preload: { entry: 'src/preload/index.ts' },
    }),
  ],
})
```

- [ ] **Step 3: Create playground/index.html**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Electron Vite Playground</title>
</head>
<body>
  <h1>Electron + Vite 8</h1>
  <p id="info">Loading...</p>
  <script type="module" src="/src/renderer/main.ts"></script>
</body>
</html>
```

- [ ] **Step 4: Create playground/src/main/index.ts**

```ts
import { app, BrowserWindow } from 'electron'
import path from 'node:path'

const __dirname = import.meta.dirname

function createWindow() {
  const win = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: true,
    },
  })

  if (process.env.VITE_DEV_SERVER_URL) {
    win.loadURL(process.env.VITE_DEV_SERVER_URL)
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(createWindow)

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
```

- [ ] **Step 5: Create playground/src/preload/index.ts**

```ts
import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
})
```

- [ ] **Step 6: Create playground/src/renderer/main.ts**

```ts
declare global {
  interface Window {
    electronAPI: { platform: string }
  }
}

const info = document.getElementById('info')
if (info) {
  info.textContent = `Platform: ${window.electronAPI?.platform ?? 'unknown (not in Electron)'}`
}
```

- [ ] **Step 7: Create playground/tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

- [ ] **Step 8: Install playground dependencies**

Run: `cd playground && pnpm install`

- [ ] **Step 9: Build the plugin first**

Run: `cd .. && pnpm build`

- [ ] **Step 10: Verify playground build works**

Run: `cd playground && pnpm build`
Expected: Outputs files to `dist/main/`, `dist/preload/`, `dist/renderer/`

- [ ] **Step 11: Commit**

```bash
git add playground/
git commit -m "feat: add playground for integration testing"
```

---

### Task 9: Dev Mode — Manual Smoke Test

- [ ] **Step 1: Run playground dev server**

Run: `cd playground && pnpm dev`
Expected: Vite dev server starts, Electron window opens showing "Electron + Vite 8"

- [ ] **Step 2: Test renderer HMR**

Edit `playground/src/renderer/main.ts` — change text content.
Expected: Browser updates without page reload.

- [ ] **Step 3: Test main process restart**

Edit `playground/src/main/index.ts` — change window title.
Expected: Electron restarts, new window shows updated title.

- [ ] **Step 4: Test preload reload**

Edit `playground/src/preload/index.ts` — add a new exposed value.
Expected: Renderer reloads (full page), new value accessible.

- [ ] **Step 5: Fix any issues found during smoke test**

If issues are found, write a failing test first, then fix.

- [ ] **Step 6: Commit any fixes**

```bash
git add -A && git commit -m "fix: address issues found during dev smoke test"
```
