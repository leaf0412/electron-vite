import { defineConfig } from 'vite'
import electron from '@yb/vite-plugin-electron'

export default defineConfig({
  plugins: [
    electron({
      main: { entry: 'src/main/index.ts' },
      preload: { entry: 'src/preload/index.ts' },
    }),
  ],
})
