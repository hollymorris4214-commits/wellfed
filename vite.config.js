import process from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { wellfedOffline } from './scripts/offline-plugin.mjs'
import { wellfedLocalPool } from './server/local-pool.mjs'

// https://vite.dev/config/
export default defineConfig({
  base: process.env.GITHUB_PAGES === 'true' ? '/wellfed/' : '/',
  plugins: [react(), wellfedLocalPool(), wellfedOffline()],
})
