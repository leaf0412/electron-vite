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
