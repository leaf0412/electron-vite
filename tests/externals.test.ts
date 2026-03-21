import { describe, it, expect } from 'vitest'
import { createExternalsPlugin } from '../src/externals'

function callResolveId(plugin: any, id: string, envName: string) {
  const hook = plugin.resolveId as Function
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
