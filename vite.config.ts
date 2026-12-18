import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// All assets are bundled into the APK. Nothing is loaded from a CDN.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  base: './',
  build: {
    // Android System WebView 90+ (Android 9 tablets that never get updates)
    target: ['es2020', 'chrome90'],
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
} as never)
