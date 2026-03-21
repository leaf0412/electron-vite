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
