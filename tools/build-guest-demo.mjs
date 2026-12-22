// Publishes the demo restaurant for the QR menu (the same thing the dashboard will do in Phase 2):
//   guest/public/r/demo/menu.json      the menu, in the guest format
//   guest/public/r/demo/spins/*.webp   each 3D dish photographed from 24 angles (turning cards)
// Usage: node tools/build-guest-demo.mjs [--no-spins]
import { createRequire } from 'node:module'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
const root = fileURLToPath(new URL('..', import.meta.url))
const out = join(root, 'guest', 'public', 'r', 'demo')
const withSpins = !process.argv.includes('--no-spins')

const server = await createServer({ configFile: join(root, 'vite.guest.config.ts'), logLevel: 'warn', server: { port: 5190, strictPort: true } })
await server.listen()
try {
  const { DEMO_MENU } = await server.ssrLoadModule(join(root, 'src/data/seed/demoMenu.ts'))
  const { ALLERGENS } = await server.ssrLoadModule(join(root, 'src/data/allergenList.ts'))
  const { makeGuestFile, toGuestMenu } = await server.ssrLoadModule(join(root, 'src/guest/guestFile.ts'))

  // Paths in menu.json are relative to it: r/demo/menu.json → ../../demo/…
  const rel = (p) => (p ? `../../${p}` : p)
  const menu = structuredClone(DEMO_MENU)
  menu.restaurant.logo = rel(menu.restaurant.logo)
  menu.restaurant.address = 'Demo restaurant — sample menu for preview'
  for (const c of menu.categories) c.image = rel(c.image)
  for (const i of menu.items) {
    i.images = (i.images ?? []).map(rel)
    i.model = rel(i.model)
  }

  rmSync(out, { recursive: true, force: true })
  mkdirSync(join(out, 'spins'), { recursive: true })
  const spins = {}

  if (withSpins) {
    const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
    const page = await browser.newPage()
    page.on('pageerror', (e) => console.error('page:', e.message))
    await page.goto('http://localhost:5190/tools/spin-maker.html')
    await page.waitForFunction(() => window.spinMakerReady === true, null, { timeout: 60000 })
    for (const i of menu.items) {
      if (!i.model) continue
      const url = `http://localhost:5190/${i.model.replace('../../', '')}`
      const b64 = await page.evaluate(([u, c]) => window.makeSpin(u, c), [url, i.modelConfig ?? {}])
      const buf = Buffer.from(b64, 'base64')
      writeFileSync(join(out, 'spins', `${i.id}.webp`), buf)
      spins[i.id] = `spins/${i.id}.webp`
      console.log(`  ${i.id}  ${(buf.length / 1024).toFixed(0)} KB`)
    }
    await browser.close()
  }

  const file = makeGuestFile(menu, { publishedAt: new Date().toISOString(), spins, allergens: ALLERGENS })
  toGuestMenu(file, 'https://example.com/r/demo/menu.json') // validates
  writeFileSync(join(out, 'menu.json'), JSON.stringify(file))
  console.log(`menu.json: ${menu.items.length} dishes, ${Object.keys(spins).length} turning sheets`)
} finally {
  await server.close()
}
