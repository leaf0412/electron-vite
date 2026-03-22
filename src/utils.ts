import { builtinModules } from 'node:module'
import type { Rolldown } from 'vite'

const nodeBuiltins = new Set([
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
])

export function isNodeBuiltin(id: string): boolean {
  return nodeBuiltins.has(id)
}

export function isElectronModule(id: string): boolean {
  return id === 'electron' || id.startsWith('electron/')
}

export function getExternals(): (id: string) => boolean {
  return (id: string) => isNodeBuiltin(id) || isElectronModule(id)
}

export function resolveEntry(
  entry: string | undefined,
  defaultEntry: string,
): string {
  return entry ?? defaultEntry
}

export function getEntryFilename(bundle: Rolldown.OutputBundle): string | undefined {
  for (const chunk of Object.values(bundle)) {
    if (chunk.type === 'chunk' && chunk.isEntry) {
      return chunk.fileName
    }
  }
  return undefined
}

export const DEFAULT_MAIN_ENTRY = 'src/main/index.ts'
export const DEFAULT_PRELOAD_ENTRY = 'src/preload/index.ts'
export const DEFAULT_OUTDIR = {
  main: 'dist/main',
  preload: 'dist/preload',
  renderer: 'dist/renderer',
} as const
