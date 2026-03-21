import { describe, it, expect } from 'vitest'
import { createConfigPlugin } from '../src/config'
import type { ElectronPluginOptions } from '../src/index'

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

  it('sets preload environment as node/CJS with .cjs extension', () => {
    const config = invokeConfigHook()
    const preload = config.environments.preload
    expect(preload.consumer).toBe('server')
    expect(preload.build.rollupOptions.output.format).toBe('cjs')
    expect(preload.build.rollupOptions.output.entryFileNames).toBe('[name].cjs')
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
