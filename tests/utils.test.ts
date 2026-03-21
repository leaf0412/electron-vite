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
