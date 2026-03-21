import type { Plugin } from 'vite'

export interface ElectronPluginOptions {
  main?: {
    entry?: string
  }
  preload?: {
    entry?: string
  }
  renderer?: Record<string, unknown>
}

export default function electron(_options?: ElectronPluginOptions): Plugin[] {
  return []
}
