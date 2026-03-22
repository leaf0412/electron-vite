import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'
import type { ElectronPluginOptions } from './index'
import {
  resolveEntry,
  DEFAULT_MAIN_ENTRY,
  DEFAULT_PRELOAD_ENTRY,
  DEFAULT_OUTDIR,
} from './utils'
import { createLogger } from './logger'

export function createConfigPlugin(options?: ElectronPluginOptions): Plugin {
  const mainEntry = resolveEntry(options?.main?.entry, DEFAULT_MAIN_ENTRY)
  const preloadEntry = resolveEntry(options?.preload?.entry, DEFAULT_PRELOAD_ENTRY)

  return {
    name: 'electron-vite:config',

    configResolved(config) {
      const log = createLogger('electron-vite')
      const entries = { main: mainEntry, preload: preloadEntry }
      for (const [name, entry] of Object.entries(entries)) {
        const absPath = resolve(config.root, entry)
        if (!existsSync(absPath)) {
          log.warn(`${name} entry not found: ${entry}`)
        }
      }
    },

    config(_userConfig, { command }) {
      return {
        ...(command === 'build' ? { base: './' } : {}),

        environments: {
          main: {
            consumer: 'server',
            resolve: {
              conditions: ['node'],
            },

            build: {
              target: 'node18',
              outDir: DEFAULT_OUTDIR.main,
              rollupOptions: {
                input: mainEntry,
                output: {
                  format: 'es',
                  inlineDynamicImports: true,
                },
              },
            },
          },
          preload: {
            consumer: 'server',
            resolve: {
              conditions: ['node'],
            },

            build: {
              target: 'node18',
              outDir: DEFAULT_OUTDIR.preload,
              rollupOptions: {
                input: preloadEntry,
                output: {
                  format: 'cjs',
                  entryFileNames: '[name].cjs',
                  inlineDynamicImports: true,
                },
              },
            },
          },
          client: {
            ...options?.renderer,
            build: {
              outDir: DEFAULT_OUTDIR.renderer,
              ...(options?.renderer?.build as Record<string, unknown>),
            },
          },
        },

        builder: {
          buildApp: async (builder) => {
            for (const name of ['main', 'preload', 'client'] as const) {
              if (!builder.environments[name]) {
                throw new Error(`[electron-vite] Missing "${name}" environment. Ensure the electron plugin is configured correctly.`)
              }
            }
            await Promise.all([
              builder.build(builder.environments.client),
              builder.build(builder.environments.main),
              builder.build(builder.environments.preload),
            ])
          },
        },
      }
    },
  }
}
