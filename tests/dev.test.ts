import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ElectronProcess, createDevPlugin } from '../src/dev'
import { type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'

vi.mock('node:child_process', () => ({
  spawn: vi.fn(),
}))

vi.mock('node:module', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:module')>()
  return {
    ...actual,
    createRequire: vi.fn(() => {
      const req = ((id: string) => {
        if (id === 'electron') return '/mock/electron'
        throw new Error(`Unexpected require: ${id}`)
      }) as any
      req.resolve = actual.createRequire(import.meta.url).resolve
      return req
    }),
  }
})

import { spawn } from 'node:child_process'
const mockSpawn = vi.mocked(spawn)

function createMockProcess(): ChildProcess {
  const proc = new EventEmitter() as ChildProcess
  proc.pid = 12345
  proc.kill = vi.fn(() => {
    process.nextTick(() => proc.emit('exit', 0, null))
    return true
  })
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
      ['dist/main/index.js'],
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
