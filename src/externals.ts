import type { Plugin } from 'vite'
import { getExternals } from './utils'

const NODE_ENVS = new Set(['main', 'preload'])

export function createExternalsPlugin(): Plugin {
  const isExternal = getExternals()

  return {
    name: 'electron-vite:externals',

    resolveId(id) {
      if (!NODE_ENVS.has(this.environment.name)) return
      if (isExternal(id)) {
        return { id, external: true }
      }
    },
  }
}
