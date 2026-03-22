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

  it('cleans up state when process exits naturally', async () => {
    const mockProc = createMockProcess()
    // Don't auto-emit exit on kill for this test
    mockProc.kill = vi.fn(() => true)
    mockSpawn.mockReturnValue(mockProc as any)

    await manager.start({ entry: 'dist/main/index.js' })
    expect(manager.isRunning).toBe(true)

    // Simulate natural exit (process finishes on its own)
    mockProc.emit('exit', 0, null)
    await new Promise((r) => setTimeout(r, 10))

    expect(manager.isRunning).toBe(false)
  })

  it('emits start event with pid and entry after spawn', async () => {
    const mockProc = createMockProcess()
    mockSpawn.mockReturnValue(mockProc as any)

    const startHandler = vi.fn()
    manager.on('start', startHandler)

    await manager.start({ entry: 'dist/main/index.js' })

    expect(startHandler).toHaveBeenCalledWith({
      pid: 12345,
      entry: 'dist/main/index.js',
    })
  })

  it('emits exit event when process exits naturally', async () => {
    const mockProc = createMockProcess()
    mockProc.kill = vi.fn(() => true) // don't auto-emit exit
    mockSpawn.mockReturnValue(mockProc as any)

    const exitHandler = vi.fn()
    manager.on('exit', exitHandler)

    await manager.start({ entry: 'dist/main/index.js' })
    mockProc.emit('exit', 1, null)

    expect(exitHandler).toHaveBeenCalledWith({ code: 1, signal: null })
  })

  it('emits restart then start when start() kills a previous process', async () => {
    const proc1 = createMockProcess()
    const proc2 = createMockProcess()
    mockSpawn.mockReturnValueOnce(proc1 as any).mockReturnValueOnce(proc2 as any)

    await manager.start({ entry: 'dist/main/index.js' })

    const order: string[] = []
    manager.on('restart', () => order.push('restart'))
    manager.on('start', () => order.push('start'))

    proc1.kill = vi.fn(() => {
      process.nextTick(() => proc1.emit('exit', 0, null))
      return true
    })

    await manager.start({ entry: 'dist/main/index.js' })

    expect(order).toEqual(['restart', 'start'])
  })

  it('does not emit restart on first start', async () => {
    const mockProc = createMockProcess()
    mockSpawn.mockReturnValue(mockProc as any)

    const restartHandler = vi.fn()
    manager.on('restart', restartHandler)

    await manager.start({ entry: 'dist/main/index.js' })

    expect(restartHandler).not.toHaveBeenCalled()
  })

  it('does not emit exit during restart (stop clears internal listener)', async () => {
    const proc1 = createMockProcess()
    const proc2 = createMockProcess()
    mockSpawn.mockReturnValueOnce(proc1 as any).mockReturnValueOnce(proc2 as any)

    await manager.start({ entry: 'dist/main/index.js' })

    const exitHandler = vi.fn()
    manager.on('exit', exitHandler)

    proc1.kill = vi.fn(() => {
      process.nextTick(() => proc1.emit('exit', 0, null))
      return true
    })

    await manager.start({ entry: 'dist/main/index.js' })

    // exit should NOT have fired — stop() removed internal ChildProcess listener
    expect(exitHandler).not.toHaveBeenCalled()
  })
})

describe('createDevPlugin event wiring', () => {
  let electronProcess: ElectronProcess

  beforeEach(() => {
    electronProcess = new ElectronProcess()
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('logs pid on start event', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    createDevPlugin(electronProcess)

    electronProcess.emit('start', { pid: 9999, entry: 'dist/main/index.js' })

    const output = spy.mock.calls.map(c => c[0]).join('')
    expect(output).toContain('9999')
    spy.mockRestore()
  })

  it('calls process.exit(0) on exit with code 0', () => {
    const stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
    createDevPlugin(electronProcess)

    electronProcess.emit('exit', { code: 0, signal: null })

    expect(exitSpy).toHaveBeenCalledWith(0)
    exitSpy.mockRestore()
    stdoutSpy.mockRestore()
  })

  it('logs signal when process killed by signal', () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    createDevPlugin(electronProcess)

    electronProcess.emit('exit', { code: null, signal: 'SIGTERM' })

    expect(exitSpy).not.toHaveBeenCalled()
    const output = stderrSpy.mock.calls.map(c => c[0]).join('')
    expect(output).toContain('SIGTERM')
  })

  it('does not call process.exit on non-zero exit', () => {
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
    const stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    createDevPlugin(electronProcess)

    electronProcess.emit('exit', { code: 1, signal: null })

    expect(exitSpy).not.toHaveBeenCalled()
    const output = stderrSpy.mock.calls.map(c => c[0]).join('')
    expect(output).toContain('1')
    exitSpy.mockRestore()
    stderrSpy.mockRestore()
  })
})
