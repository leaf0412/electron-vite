import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createLogger, banner } from '../src/logger'

describe('createLogger', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('info() writes to stdout with scoped prefix', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const log = createLogger('main')
    log.info('ready')
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('[main]'))
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('ready'))
  })

  it('warn() writes to stderr with scoped prefix', () => {
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const log = createLogger('preload')
    log.warn('missing file')
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('[preload]'))
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('missing file'))
  })

  it('error() writes to stderr with scoped prefix', () => {
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const log = createLogger('electron-vite')
    log.error('crash')
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('[electron-vite]'))
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('crash'))
  })

  it('applies scope-specific color to prefix', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const log = createLogger('main')
    log.info('test')
    // main scope uses cyan (\x1b[36m)
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('\x1b[36m'))
  })

  it('applies yellow color to preload scope prefix', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const log = createLogger('preload')
    log.info('test')
    // preload scope uses yellow (\x1b[33m)
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('\x1b[33m'))
  })

  it('applies green color to electron-vite scope prefix', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const log = createLogger('electron-vite')
    log.info('test')
    // electron-vite scope uses green (\x1b[32m)
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('\x1b[32m'))
  })

  it('warn() body uses yellow color', () => {
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const log = createLogger('main')
    log.warn('something')
    const output = spy.mock.calls.map(c => c[0]).join('')
    // warn body uses yellow (\x1b[33m)
    expect(output).toContain('\x1b[33m')
  })

  it('error() body uses red color', () => {
    const spy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true)
    const log = createLogger('main')
    log.error('boom')
    const output = spy.mock.calls.map(c => c[0]).join('')
    // error body uses red (\x1b[31m)
    expect(output).toContain('\x1b[31m')
  })
})

describe('banner', () => {
  it('prints dev server URL', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    banner('http://localhost:5173')
    const output = spy.mock.calls.map(c => c[0]).join('')
    expect(output).toContain('http://localhost:5173')
    expect(output).toContain('Dev server ready')
    expect(output).toContain('Building main + preload...')
  })
})
