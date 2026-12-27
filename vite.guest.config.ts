import react from '@vitejs/plugin-react'
import { cpSync, createReadStream, existsSync, statSync } from 'node:fs'
import { join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

/*
 * QR menu for guests' phones (the SaaS web app). Separate from the tablet app build.
 *   npm run guest:dev     → http://localhost:5174/?r=demo&t=4
 *   npm run guest:build   → dist-guest/ (static files for any web host)
 * The restaurant dashboard is built with it, at <base>admin/ (src/owner).
 * GUEST_BASE sets the folder the site is served from (e.g. /offline-menu/ on GitHub Pages).
 */
const root = fileURLToPath(new URL('.', import.meta.url))
const base = process.env.GUEST_BASE ?? '/'

/**
 * Content Security Policy for the built guest menu and dashboard: the browser runs only our own
 * scripts and loads files only from this site and our cloud storage, so even if someone slipped
 * something into a menu it could not run or pull code from elsewhere. Build only (the dev server
 * needs inline scripts for hot reload). VITE_MEDIA_ORIGIN adds a photo host (e.g. R2 at launch).
 */
function contentSecurityPolicy(): Plugin {
  const cloud = new URL(process.env.VITE_SUPABASE_URL || 'https://ldzwggxrpjraiovwupgf.supabase.co').origin
  const media = process.env.VITE_MEDIA_ORIGIN ? ` ${new URL(process.env.VITE_MEDIA_ORIGIN).origin}` : ''
  const policy = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${cloud}${media}`,
    "font-src 'self' data:",
    `connect-src 'self' data: blob: ${cloud}${media}`,
    "worker-src 'self' blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    'upgrade-insecure-requests',
  ].join('; ')
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
  }
}

/**
 * The demo dishes' photos and 3D models live in public/demo (shared with the tablet app).
 * Serve and copy them for the web build too, without putting the web-only files
 * (guest/public: published menu.json + turning sheets) into the tablet APK.
 */
function sharedDemoFiles(): Plugin {
  const src = join(root, 'public', 'demo')
  const types: Record<string, string> = { svg: 'image/svg+xml', glb: 'model/gltf-binary', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }
  let outDir = join(root, 'dist-guest')
  return {
    name: 'shared-demo-files',
    configResolved(config) {
      outDir = config.build.outDir
    },
    configureServer(server) {
      server.middlewares.use(`${base}demo/`, (req, res, next) => {
        const file = normalize(join(src, decodeURIComponent((req.url ?? '').split('?')[0])))
        if (!file.startsWith(src) || !existsSync(file) || !statSync(file).isFile()) return next()
        res.setHeader('Content-Type', types[file.split('.').pop() ?? ''] ?? 'application/octet-stream')
        createReadStream(file).pipe(res)
      })
    },
    closeBundle() {
      cpSync(src, join(outDir, 'demo'), { recursive: true })
    },
  }
}

export default defineConfig({
  root: `${root}guest`,
  publicDir: `${root}guest/public`,
  base,
  plugins: [react(), sharedDemoFiles(), contentSecurityPolicy()],
  resolve: { alias: { '/src': `${root}src` } },
  server: { port: 5174, fs: { allow: [root] } },
  build: {
    outDir: `${root}dist-guest`,
    emptyOutDir: true,
    target: ['es2020', 'chrome90', 'safari14'],
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: { menu: `${root}guest/index.html`, admin: `${root}guest/admin/index.html` },
    },
  },
})
