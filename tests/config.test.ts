import { describe, it, expect, vi } from 'vitest'
import { createConfigPlugin } from '../src/config'
import type { ElectronPluginOptions } from '../src/index'
import { existsSync } from 'node:fs'

vi.mock('node:fs', () => ({
  existsSync: vi.fn(() => true),
}))

const mockExistsSync = vi.mocked(existsSync)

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

  it('sets main environment as node/ESM with node target', () => {
    const config = invokeConfigHook()
    const main = config.environments.main
    expect(main.consumer).toBe('server')
    expect(main.resolve.conditions).toContain('node')
    expect(main.build.rollupOptions.output.format).toBe('es')
    expect(main.build.target).toMatch(/^node/)
  })

  it('sets preload environment as node/CJS with .cjs extension and node target', () => {
    const config = invokeConfigHook()
    const preload = config.environments.preload
    expect(preload.consumer).toBe('server')
    expect(preload.build.rollupOptions.output.format).toBe('cjs')
    expect(preload.build.rollupOptions.output.entryFileNames).toBe('[name].cjs')
    expect(preload.build.target).toMatch(/^node/)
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

  it('merges renderer options into client environment', () => {
    const config = invokeConfigHook({
      renderer: { build: { outDir: 'dist/custom-renderer' } },
    })
    expect(config.environments.client.build.outDir).toBe('dist/custom-renderer')
  })

  it('uses default renderer outDir when renderer option is not specified', () => {
    const config = invokeConfigHook()
    expect(config.environments.client.build.outDir).toBe('dist/renderer')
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

  it('buildApp builds all three environments', async () => {
    const config = invokeConfigHook()
    const mockBuild = vi.fn().mockResolvedValue(undefined)
    const envMain = { name: 'main' }
    const envPreload = { name: 'preload' }
    const envClient = { name: 'client' }
    const builder = {
      build: mockBuild,
      environments: { main: envMain, preload: envPreload, client: envClient },
    }

    await config.builder.buildApp(builder)

    expect(mockBuild).toHaveBeenCalledTimes(3)
    expect(mockBuild).toHaveBeenCalledWith(envClient)
    expect(mockBuild).toHaveBeenCalledWith(envMain)
    expect(mockBuild).toHaveBeenCalledWith(envPreload)
  })

  it('buildApp throws descriptive error when environment is missing', async () => {
    const config = invokeConfigHook()
    const mockBuild = vi.fn().mockResolvedValue(undefined)
    const builder = {
      build: mockBuild,
      environments: { client: { name: 'client' } },
    }

    await expect(config.builder.buildApp(builder)).rejects.toThrow(/main/)
  })

  it('warns when main entry file does not exist', () => {
    mockExistsSync.mockReturnValue(false)
    const plugin = createConfigPlugin()
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    const configResolvedHook = plugin.configResolved as Function
    configResolvedHook({ root: '/project' })

    const output = spy.mock.calls.map(c => c[0]).join('')
    // Check for logger-formatted output (ANSI prefix + content)
    expect(output).toContain('[electron-vite]')
    expect(output).toContain('main')
    expect(output).toContain('entry not found')
    spy.mockRestore()
    mockExistsSync.mockReturnValue(true)
  })

  it('warns when preload entry file does not exist', () => {
    mockExistsSync.mockImplementation((p) =>
      String(p).includes('main'),
    )
    const plugin = createConfigPlugin()
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    const configResolvedHook = plugin.configResolved as Function
    configResolvedHook({ root: '/project' })

    const output = spy.mock.calls.map(c => c[0]).join('')
    expect(output).toContain('[electron-vite]')
    expect(output).toContain('preload')
    expect(output).toContain('entry not found')
    spy.mockRestore()
    mockExistsSync.mockReturnValue(true)
  })

  it('does not warn when entry files exist', () => {
    mockExistsSync.mockReturnValue(true)
    const plugin = createConfigPlugin()
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)

    const configResolvedHook = plugin.configResolved as Function
    configResolvedHook({ root: '/project' })

    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })
})
