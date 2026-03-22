import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { setupPlayground, type PlaygroundContext } from './helpers'

let ctx: PlaygroundContext

describe('e2e: build mode', { timeout: 30_000 }, () => {
  beforeAll(() => {
    ctx = setupPlayground()
    // Run vite build --app in the temp playground
    execFileSync('npx', ['vite', 'build', '--app'], {
      cwd: ctx.dir,
      stdio: 'pipe',
      env: { ...process.env, NODE_ENV: 'production' },
    })
  })

  afterAll(() => {
    ctx?.cleanup()
  })

  it('produces expected output files', () => {
    expect(existsSync(join(ctx.dir, 'dist/main/index.js'))).toBe(true)
    expect(existsSync(join(ctx.dir, 'dist/preload/index.cjs'))).toBe(true)
    expect(existsSync(join(ctx.dir, 'dist/renderer/index.html'))).toBe(true)
  })

  it('main output is ESM format', () => {
    const content = readFileSync(join(ctx.dir, 'dist/main/index.js'), 'utf-8')
    expect(content).toMatch(/import\s.*from\s/)
  })

  it('preload output is CJS format', () => {
    const content = readFileSync(join(ctx.dir, 'dist/preload/index.cjs'), 'utf-8')
    expect(content).toMatch(/require\(|Object\.defineProperty\(exports/)
  })

  it('electron is externalized in main output', () => {
    const content = readFileSync(join(ctx.dir, 'dist/main/index.js'), 'utf-8')
    expect(content).toMatch(/['"]electron['"]/)
  })

  it('node builtins are externalized in main output', () => {
    const content = readFileSync(join(ctx.dir, 'dist/main/index.js'), 'utf-8')
    expect(content).toMatch(/['"]node:path['"]/)
  })

  it('renderer uses relative base path', () => {
    const html = readFileSync(join(ctx.dir, 'dist/renderer/index.html'), 'utf-8')
    const srcMatches = html.match(/(?:src|href)="([^"]+)"/g) || []
    for (const match of srcMatches) {
      const value = match.match(/"([^"]+)"/)?.[1]
      if (value && !value.startsWith('http')) {
        expect(value).toMatch(/^\.\//)
      }
    }
  })

  it('does not produce sourcemap files', () => {
    function findMapFiles(dir: string): string[] {
      const results: string[] = []
      if (!existsSync(dir)) return results
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry)
        if (statSync(full).isDirectory()) {
          results.push(...findMapFiles(full))
        } else if (entry.endsWith('.map')) {
          results.push(full)
        }
      }
      return results
    }
    const maps = findMapFiles(join(ctx.dir, 'dist'))
    expect(maps).toEqual([])
  })
})
