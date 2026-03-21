import type { Plugin } from 'vite'
import { createConfigPlugin } from './config'
import { createExternalsPlugin } from './externals'
import { createDevPlugin, ElectronProcess } from './dev'
import { createBuildPlugin } from './build'

export interface ElectronPluginOptions {
  main?: {
    entry?: string
  }
  preload?: {
    entry?: string
  }
  renderer?: Record<string, unknown>
}

export default function electron(options?: ElectronPluginOptions): Plugin[] {
  const electronProcess = new ElectronProcess()

  return [
    createConfigPlugin(options),
    createExternalsPlugin(),
    createDevPlugin(electronProcess),
    createBuildPlugin(),
  ]
}
