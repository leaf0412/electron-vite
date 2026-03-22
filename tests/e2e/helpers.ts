import { cpSync, mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync, symlinkSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'

const ROOT = join(import.meta.dirname, '../..')
const PLAYGROUND = join(ROOT, 'playground')

export interface PlaygroundContext {
  dir: string
  cleanup: () => void
}

let pluginBuilt = false

export function setupPlayground(): PlaygroundContext {
  // Build plugin once so dist/ is fresh (guard prevents duplicate builds across suites)
  if (!pluginBuilt) {
    execFileSync('npx', ['tsup'], { cwd: ROOT, stdio: 'pipe' })
    pluginBuilt = true
  }

  // Create temp dir
  const dir = mkdtempSync(join(tmpdir(), 'electron-vite-e2e-'))

  // Copy playground source files (not node_modules)
  for (const item of ['src', 'index.html', 'vite.config.ts', 'tsconfig.json', 'package.json']) {
    const src = join(PLAYGROUND, item)
    const dest = join(dir, item)
    cpSync(src, dest, { recursive: true })
  }

  // Symlink node_modules from playground
  symlinkSync(join(PLAYGROUND, 'node_modules'), join(dir, 'node_modules'))

  // Create fake electron binary to prevent GUI spawn in dev mode.
  // electron/index.js resolves: ELECTRON_OVERRIDE_DIST_PATH + (path.txt content || 'electron')
  // We create both the fallback name and the path.txt name (if it exists).
  const fakeScript = '#!/usr/bin/env node\nprocess.exit(0);\n'
  // Fallback: when path.txt is missing, electron uses 'electron' as the exe name
  writeFileSync(join(dir, 'electron'), fakeScript, { mode: 0o755 })
  // If path.txt exists (e.g. macOS: Electron.app/Contents/MacOS/Electron), create that too
  const electronPathTxt = join(PLAYGROUND, 'node_modules/electron/path.txt')
  if (existsSync(electronPathTxt)) {
    const electronExeName = readFileSync(electronPathTxt, 'utf-8').trim()
    const fakePath = join(dir, electronExeName)
    mkdirSync(dirname(fakePath), { recursive: true })
    writeFileSync(fakePath, fakeScript, { mode: 0o755 })
  }

  return {
    dir,
    cleanup: () => {
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

export async function waitForFile(filePath: string, timeout = 15000): Promise<string> {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (existsSync(filePath)) {
      return readFileSync(filePath, 'utf-8')
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`waitForFile timeout: ${filePath} not found after ${timeout}ms`)
}

export async function waitForFileChange(
  filePath: string,
  originalContent: string,
  timeout = 15000,
): Promise<string> {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (existsSync(filePath)) {
      const content = readFileSync(filePath, 'utf-8')
      if (content !== originalContent) return content
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`waitForFileChange timeout: ${filePath} content unchanged after ${timeout}ms`)
}
