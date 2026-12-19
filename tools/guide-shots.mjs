// Screenshots for the owner guide that the e2e tests don't already take.
// Usage: node tools/guide-shots.mjs <outDir>   (after `vite build`)
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const dist = join(import.meta.dirname, '..', 'dist')
const outDir = process.argv[2] ?? join(import.meta.dirname, '..', 'e2e', 'out')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' }
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path === '/') path = '/index.html'
  try {
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(await readFile(join(dist, path)))
  } catch {
    res.writeHead(404).end()
  }
}).listen(0)
const base = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
await page.route('**/*', (r) => (r.request().url().startsWith(base) || /^(data|blob):/.test(r.request().url()) ? r.continue() : r.abort()))
const tid = (id) => page.getByTestId(id)
const section = (title) => page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).first()

await page.goto(base)
await tid('welcome').click({ timeout: 15000 })
const hb = await tid('admin-hotspot').boundingBox()
await page.mouse.move(hb.x + 20, hb.y + 20)
await page.mouse.down()
await page.waitForTimeout(800)
await page.screenshot({ path: join(outDir, 'guide-hold-logo.png') })
await page.waitForTimeout(2600)
await page.mouse.up()
await page.screenshot({ path: join(outDir, 'guide-pin-setup.png') })
for (const pin of ['2580', '2580']) {
  for (const d of pin) await tid(`pin-key-${d}`).click()
  await tid('pin-key-ok').click()
}
await tid('recovery-done').waitFor({ timeout: 10000 })
await tid('recovery-done').click()
await tid('admin-tab-settings').click()
// Kiosk and Screen first, before any "saved" message appears on screen
await section('Kiosk').screenshot({ path: join(outDir, 'guide-kiosk.png') })
await section('Screen').screenshot({ path: join(outDir, 'guide-screen.png') })
await tid('set-ordering').click()
await page.waitForTimeout(400)
await section('Ordering').screenshot({ path: join(outDir, 'guide-ordering.png') })
await tid('admin-tab-items').click()
await tid('admin-item-open').first().click()
await page.waitForTimeout(500)
await page.screenshot({ path: join(outDir, 'guide-edit-dish.png') })
console.log('guide screenshots saved')
await browser.close()
server.close()
