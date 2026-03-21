import type { Plugin } from 'vite'
import type { ElectronPluginOptions } from './index'
import {
  resolveEntry,
  DEFAULT_MAIN_ENTRY,
  DEFAULT_PRELOAD_ENTRY,
  DEFAULT_OUTDIR,
} from './utils'

export function createConfigPlugin(options?: ElectronPluginOptions): Plugin {
  const mainEntry = resolveEntry(options?.main?.entry, DEFAULT_MAIN_ENTRY)
  const preloadEntry = resolveEntry(options?.preload?.entry, DEFAULT_PRELOAD_ENTRY)

  return {
    name: 'electron-vite:config',

    config(_userConfig, { command }) {
      return {
        ...(command === 'build' ? { base: './' } : {}),

        environments: {
          main: {
            consumer: 'server',
            resolve: {
              conditions: ['node'],
            },
            dev: {
              createEnvironment: undefined,
            },
            build: {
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
            dev: {
              createEnvironment: undefined,
            },
            build: {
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
            build: {
              outDir: DEFAULT_OUTDIR.renderer,
            },
          },
        },

        builder: {
          buildApp: async (builder) => {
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
