// Admin panel test: hidden long-press, PIN setup, add a dish with photo + 3D model,
// sold-out toggle, category, branding, preview, lock, wrong PIN, idle auto-lock.
// Runs offline like e2e/offline.mjs. Usage: node e2e/admin.mjs [outDir]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
import { createServer } from 'node:http'
import { mkdir, readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const root = join(import.meta.dirname, '..')
const dist = join(root, 'dist')
const outDir = process.argv[2] ?? join(import.meta.dirname, 'out')
await mkdir(outDir, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.json': 'application/json' }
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
const fail = (msg) => {
  console.error('FAIL:', msg)
  process.exitCode = 1
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, hasTouch: true })
const external = []
await ctx.route('**/*', (route) => {
  const url = route.request().url()
  if (url.startsWith(base) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue()
  external.push(url)
  return route.abort('internetdisconnected')
})
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('dialog', (d) => d.accept())
const shot = (name) => page.screenshot({ path: join(outDir, `${name}.png`), animations: 'disabled' })
const tid = (id) => page.getByTestId(id)

async function longPress(testId) {
  const b = await tid(testId).boundingBox()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.clock.fastForward(3200)
  await page.mouse.up()
}
async function typePin(pin) {
  for (const d of pin) await tid(`pin-key-${d}`).click()
  await tid('pin-key-ok').click()
}

await page.clock.install()
await page.goto(base)
await tid('welcome').waitFor({ timeout: 15000 })
await tid('welcome').click()
await tid('home').waitFor()

// A short tap on the logo does nothing
await tid('admin-hotspot').click()
if (await tid('pin-gate').count()) fail('PIN pad opened on a short tap')

// 1. Hold the logo 3 s → first-time PIN setup
await longPress('admin-hotspot')
await tid('pin-gate').waitFor()
if (!(await tid('pin-title').textContent()).includes('Create')) fail('expected PIN setup on first use')
await typePin('1234')
if (!(await tid('pin-message').textContent()).includes('easy')) fail('weak PIN 1234 accepted')
await typePin('2580')
await tid('pin-title').filter({ hasText: 'again' }).waitFor()
await typePin('2580')
await tid('recovery-code').waitFor({ timeout: 10000 })
const recovery = (await tid('recovery-code').textContent()).trim()
if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(recovery)) fail(`odd recovery code ${recovery}`)
await shot('admin-recovery')
await tid('recovery-done').click()
await tid('admin').waitFor()
await shot('admin-dishes')

// 2. Add a dish with a photo and a 3D model
const photo = await page.screenshot({ type: 'png', clip: { x: 300, y: 100, width: 600, height: 450 } })
await tid('item-add').click()
await tid('item-name-en').fill('Test Thali')
await tid('item-name-hi').fill('टेस्ट थाली')
await tid('item-price').fill('199.50')
await tid('item-short-en').fill('Made by the e2e test')
await tid('item-category').selectOption('cat-mains')
await tid('photo-input').setInputFiles({ name: 'thali.png', mimeType: 'image/png', buffer: photo })
await tid('item-photos').locator('img').first().waitFor({ timeout: 15000 })
await tid('model-input').setInputFiles(join(root, 'e2e/fixtures/dosa-draco.glb')) // Draco-compressed: checks the bundled decoder
await tid('model-info').waitFor({ timeout: 30000 })
await tid('item-steam').getByRole('button', { name: 'Medium', exact: true }).click()
await shot('admin-editor')
await tid('item-save').click()
await tid('toast').filter({ hasText: 'Dish added' }).waitFor({ timeout: 10000 })
await page.getByText('Test Thali').first().waitFor()

// Invalid price is refused
await tid('item-add').click()
await tid('item-name-en').fill('Bad price')
await tid('item-price').fill('abc')
await tid('item-save').click()
await page.getByText('Enter a price like').waitFor()
await tid('item-cancel').click()

// 3. Paneer Tikka sold out
await tid('admin-item-itm-paneer-tikka').getByTestId('toggle-available').click()
await tid('admin-item-itm-paneer-tikka').getByTestId('toggle-available').filter({ hasText: 'Sold out' }).waitFor()

// 4. New category
await tid('admin-tab-categories').click()
await tid('cat-add').click()
await tid('cat-name-en').fill("Chef's Specials")
await tid('cat-save').click()
await tid('cat-list').getByText("Chef's Specials").waitFor()

// 5. Branding
await tid('admin-tab-branding').click()
await tid('brand-name-en').fill('Test Bistro')
await tid('brand-save').click()
await tid('toast').filter({ hasText: 'Branding saved' }).waitFor()
await tid('admin-tab-settings').click()
await shot('admin-settings')

// 6. Preview shows the changes to customers
await tid('admin-preview').click()
if (await tid('welcome').count()) await tid('welcome').click()
await tid('home').waitFor()
const cards = await tid('item-card').count()
if (cards !== 22) fail(`preview: expected 22 dishes, got ${cards}`)
await page.getByText('Test Bistro').first().waitFor()
await page.getByText('₹199.50').first().waitFor()
if (await tid('categories').getByText("Chef's Specials").count()) fail('empty category shown to customers')
await shot('admin-preview')
await tid('item-card').filter({ hasText: 'Test Thali' }).click()
await tid('view-3d').click()
await page.locator('[data-testid="viewer"][data-state="ready"]').waitFor({ timeout: 30000 })
await tid('viewer-close').click()
await tid('viewer').waitFor({ state: 'detached' })
await tid('detail-close').click()
await tid('end-preview').click()
await tid('admin').waitFor()

// 7. Lock → customer menu, no admin left
await tid('admin-lock').click()
await tid('admin').waitFor({ state: 'detached' })

// 8. After a restart: wrong PIN counts down, right PIN opens
await page.reload()
await tid('welcome').waitFor()
await page.getByText('Test Bistro').first().waitFor()
await tid('welcome').click()
await tid('home').waitFor()
if ((await tid('item-card').count()) !== 22) fail('new dish lost after restart')
await longPress('admin-hotspot')
await tid('pin-gate').waitFor()
if (!(await tid('pin-title').textContent()).includes('Enter')) fail('expected unlock screen')
await typePin('1111')
await tid('pin-message').filter({ hasText: '4 tries left' }).waitFor({ timeout: 10000 })
await typePin('2580')
await tid('admin').waitFor({ timeout: 10000 })

// 9. Admin left alone for 5 minutes locks itself
await page.clock.fastForward(5 * 60 * 1000 + 1000)
await tid('admin').waitFor({ state: 'detached', timeout: 5000 })

const broken = await page.$$eval('img', (imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src))
if (broken.length) fail(`broken images: ${broken.join(', ')}`)
if (external.length) fail(`app tried to reach the internet: ${external.join(', ')}`)
if (errors.length) fail(`console errors: ${errors.join(' | ')}`)
console.log(process.exitCode ? 'Admin test FAILED' : 'Admin test passed: PIN setup + recovery code, dish with photo + 3D added, sold out, category, branding, preview, lock, wrong PIN, idle auto-lock, 0 external requests')
await browser.close()
server.close()
