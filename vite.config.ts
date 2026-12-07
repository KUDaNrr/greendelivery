import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// base './' so the same build works on any static host (GitHub Pages, Netlify…) and inside the desktop app.
// `vite build --mode standalone` makes one self-contained index.html that opens straight from disk.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), ...(mode === 'standalone' ? [viteSingleFile()] : [])],
  envDir: '.',
  build: mode === 'standalone' ? { outDir: 'dist-standalone' } : {},
  server: { port: 5173, strictPort: true },
}))
