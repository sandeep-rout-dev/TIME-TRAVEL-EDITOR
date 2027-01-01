import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { box } from './build/box.ts'
import { site } from './build/site.ts'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react(), tailwindcss(), box(), site()],
  worker: { format: 'es' },
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
  test: { include: ['src/**/*.test.{ts,tsx}', 'build/**/*.test.ts'], testTimeout: 30_000 },
})
