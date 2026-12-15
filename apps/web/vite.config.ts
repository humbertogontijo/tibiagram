import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { siteData } from './site-data'

export default defineConfig({
  plugins: [react(), tailwindcss(), siteData()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // GitHub Pages project site: https://humbertogontijo.github.io/tibiagram/
  base: '/tibiagram/',
  publicDir: 'public',
})
