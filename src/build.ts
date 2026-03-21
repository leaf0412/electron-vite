import type { Plugin } from 'vite'

export function createBuildPlugin(): Plugin {
  return {
    name: 'electron-vite:build',
    apply: 'build',

    config() {
      return {
        build: {
          sourcemap: false,
        },
      }
    },
  }
}
