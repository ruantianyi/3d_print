import { existsSync, renameSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// The build entry is app.html so the repo-root index.html can be a tiny
// launcher that forwards to dist/index.html (preserving ?design= links).
// After bundling, the emitted app.html is renamed back to index.html.
const renameDistHtml = {
  name: 'rename-dist-html',
  closeBundle() {
    const from = resolve(__dirname, 'dist/app.html')
    const to = resolve(__dirname, 'dist/index.html')
    if (existsSync(from)) renameSync(from, to)
  },
}

export default defineConfig({
  base: './',
  plugins: [react(), viteSingleFile(), renameDistHtml],
  build: {
    assetsInlineLimit: 100000000,
    chunkSizeWarningLimit: 5000,
    rollupOptions: {
      input: resolve(__dirname, 'app.html'),
    },
  },
})
