import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { createServer, type ViteDevServer } from 'vite'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setupPlayground, waitForFile, waitForFileChange, type PlaygroundContext } from './helpers'

let ctx: PlaygroundContext
let server: ViteDevServer
let exitSpy: ReturnType<typeof vi.spyOn>

describe('e2e: dev mode', { timeout: 60_000 }, () => {
  beforeAll(async () => {
    ctx = setupPlayground()

    // Mock process.exit — the dev plugin calls process.exit(0) when Electron exits cleanly
    exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)

    // setupPlayground() already created the fake electron binary in ctx.dir.
    // ELECTRON_OVERRIDE_DIST_PATH makes electron/index.js resolve to ctx.dir + exe name.
    process.env.ELECTRON_OVERRIDE_DIST_PATH = ctx.dir

    server = await createServer({
      root: ctx.dir,
      configFile: join(ctx.dir, 'vite.config.ts'),
      logLevel: 'silent',
    })
    await server.listen()
  })

  afterAll(async () => {
    exitSpy?.mockRestore()
    delete process.env.ELECTRON_OVERRIDE_DIST_PATH
    await server?.close()
    // Wait for build watchers to flush and release file handles
    await new Promise((r) => setTimeout(r, 1000))
    ctx?.cleanup()
  })

  it('server is listening', () => {
    const address = server.httpServer?.address()
    expect(address).toBeTruthy()
    expect(typeof address === 'object' ? address?.port : 0).toBeGreaterThan(0)
  })

  it('produces main output on first build', async () => {
    const content = await waitForFile(join(ctx.dir, 'dist/main/index.js'))
    expect(content).toBeTruthy()
    expect(content.length).toBeGreaterThan(0)
  })

  it('produces preload output on first build', async () => {
    const content = await waitForFile(join(ctx.dir, 'dist/preload/index.cjs'))
    expect(content).toBeTruthy()
    expect(content.length).toBeGreaterThan(0)
  })

  it('rebuilds main on source change', async () => {
    const mainOut = join(ctx.dir, 'dist/main/index.js')
    const originalContent = readFileSync(mainOut, 'utf-8')

    // Modify source file — append real code (comments are stripped by rolldown)
    const mainSrc = join(ctx.dir, 'src/main/index.ts')
    const src = readFileSync(mainSrc, 'utf-8')
    writeFileSync(mainSrc, src + '\nconsole.log("E2E_MAIN_REBUILD");\n')

    const newContent = await waitForFileChange(mainOut, originalContent)
    expect(newContent).not.toBe(originalContent)
    expect(newContent).toContain('E2E_MAIN_REBUILD')
  })

  it('rebuilds preload on source change', async () => {
    const preloadOut = join(ctx.dir, 'dist/preload/index.cjs')
    const originalContent = readFileSync(preloadOut, 'utf-8')

    // Modify source file — append real code (comments are stripped by rolldown)
    const preloadSrc = join(ctx.dir, 'src/preload/index.ts')
    const src = readFileSync(preloadSrc, 'utf-8')
    writeFileSync(preloadSrc, src + '\nconsole.log("E2E_PRELOAD_REBUILD");\n')

    const newContent = await waitForFileChange(preloadOut, originalContent)
    expect(newContent).not.toBe(originalContent)
    expect(newContent).toContain('E2E_PRELOAD_REBUILD')
  })
})
