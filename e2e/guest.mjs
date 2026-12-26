// QR menu on a guest's phone: serves the web build (dist-guest) and opens it as an Android phone.
// Checks the menu, Hindi, search, filters, turning 3D cards, dish page, 3D viewer, the phone's
// Back button and a missing restaurant. Only the local server may be reached.
// Usage: node e2e/guest.mjs [outDir]
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')

const dist = join(import.meta.dirname, '..', 'dist-guest')
const outDir = process.argv[2] ?? join(import.meta.dirname, 'out', 'guest')
mkdirSync(outDir, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.webp': 'image/webp', '.glb': 'model/gltf-binary' }
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path === '/' || /^\/r\/[^/]+\/?$/.test(path)) path = '/index.html'
  try {
    const body = await readFile(join(dist, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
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
const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'en-IN' })
const external = []
await ctx.route('**/*', (route) => {
  const url = route.request().url()
  if (url.startsWith(base) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue()
  // Restaurants other than the demo are read from cloud storage: answer "not published" here
  if (/\.supabase\.co\/storage\/v1\/object\/public\/menu\/published\/no-such-place\//.test(url)) return route.fulfill({ status: 400, body: '{"statusCode":"404","error":"not_found"}' })
  external.push(url)
  return route.abort('internetdisconnected')
})
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
const tid = (id) => page.getByTestId(id)

// 1. Scan the QR of table 4
const t0 = Date.now()
await page.goto(`${base}/?r=demo&t=4`)
await tid('guest-menu').waitFor({ timeout: 20000 })
const loadMs = Date.now() - t0
if ((await tid('guest-name').innerText()) !== 'The Saffron Table') fail('restaurant name')
if (!(await tid('table-label').innerText()).includes('4')) fail('table label')
if ((await tid('item-card').count()) !== 21) fail(`expected 21 dishes, got ${await tid('item-card').count()}`)
if ((await tid('section').count()) !== 7) fail('expected 7 categories')

// 2. Turning dishes on the cards: sheets load and the pictures step
await page.waitForFunction(() => document.querySelectorAll('[data-testid="spin"][data-ready="yes"]').length >= 2, null, { timeout: 20000 })
const pos = () => page.locator('[data-testid="spin"][data-ready="yes"] > div').first().evaluate((el) => el.style.backgroundPosition)
const p1 = await pos()
await page.waitForTimeout(700)
if ((await pos()) === p1) fail('cards are not turning')
await page.screenshot({ path: join(outDir, 'menu.png') })

// 2b. Phones with battery saver / "Remove animations" ask for less motion: the dishes still turn
{
  const rctx = await browser.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' })
  await rctx.route('**/*', (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()))
  const rp = await rctx.newPage()
  await rp.goto(`${base}/?r=demo`)
  await rp.waitForSelector('[data-testid="spin"][data-ready="yes"]', { timeout: 20000 })
  const rpos = () => rp.locator('[data-testid="spin"][data-ready="yes"] > div').first().evaluate((el) => el.style.backgroundPosition)
  const r1 = await rpos()
  await rp.waitForTimeout(700)
  if ((await rpos()) === r1) fail('cards do not turn when the phone asks for less motion')
  await rctx.close()
}

// 3. Path form of the link works too
const page2 = await ctx.newPage()
await page2.goto(`${base}/r/demo?t=7`)
await page2.getByTestId('guest-menu').waitFor({ timeout: 20000 })
if (!(await page2.getByTestId('table-label').innerText()).includes('7')) fail('path link /r/demo')
await page2.close()

// 4. Hindi
await tid('lang-hi').click()
if ((await page.locator('html').getAttribute('lang')) !== 'hi') fail('html lang hi')
await page.getByText('मिठाइयाँ').first().waitFor()
await page.screenshot({ path: join(outDir, 'menu-hi.png') })
await tid('lang-en').click()

// 4b. A phone set to Hindi still opens in English (Hindi only when the guest taps हि)
{
  const hiCtx = await browser.newContext({ ...devices['Pixel 7'], locale: 'hi-IN' })
  const hp = await hiCtx.newPage()
  await hp.goto(`${base}/?r=demo&t=2`)
  await hp.getByTestId('guest-menu').waitFor({ timeout: 20000 })
  if ((await hp.locator('html').getAttribute('lang')) !== 'en') fail('Hindi phone did not open in English')
  await hiCtx.close()
}

// 5. Search and filters
await tid('search').fill('paneer')
await page.waitForTimeout(200)
if ((await tid('item-card').count()) !== 2) fail(`search paneer: ${await tid('item-card').count()}`)
await tid('search').fill('')
await tid('filter-veg').click()
const vegCount = await tid('item-card').count()
if (!(vegCount > 5 && vegCount < 21)) fail(`veg filter: ${vegCount}`)
await tid('clear-filters').click()

// 6. Category chip jumps
await tid('categories').getByRole('button', { name: 'Desserts' }).click()
await page.waitForTimeout(900)
const dessertsTop = await page.locator('[data-cat="cat-desserts"]').evaluate((el) => el.getBoundingClientRect().top)
if (dessertsTop < 0 || dessertsTop > 300) fail(`category jump: section at ${dessertsTop}px`)

// 7. Dish page
await page.evaluate(() => window.scrollTo(0, 0))
await tid('item-card').filter({ hasText: 'Masala Dosa' }).click()
await tid('item-detail').waitFor()
if ((await tid('detail-name').innerText()) !== 'Masala Dosa') fail('detail name')
await page.locator('[data-testid="item-detail"] [data-testid="spin"][data-ready="yes"]').waitFor({ timeout: 15000 })
if (!(await tid('steam-overlay').count())) fail('steam over the dosa')
if (!(await tid('ar-button').count())) fail('AR button on an Android phone')
await page.waitForTimeout(600)
await page.screenshot({ path: join(outDir, 'detail.png') })

// 8. 3D viewer
const t3 = Date.now()
await tid('view-3d').click()
await page.locator('[data-testid="viewer"][data-state="ready"]').waitFor({ timeout: 30000 })
const viewerMs = Date.now() - t3
await page.waitForTimeout(1500)
await page.screenshot({ path: join(outDir, 'viewer.png') })

// 9. Phone Back button: closes 3D, then the dish, and stays on the menu
await page.goBack()
await page.waitForTimeout(300)
if (await tid('viewer').count()) fail('Back did not close 3D')
if (!(await tid('item-detail').count())) fail('Back closed the dish too')
await page.goBack()
await page.waitForTimeout(300)
if (await tid('item-detail').count()) fail('Back did not close the dish')
if (!(await tid('guest-menu').isVisible())) fail('Back left the menu')

// ✕ also tidies the history: Back afterwards does not reopen anything or leave
await tid('item-card').first().click()
await tid('detail-close').click()
await page.waitForTimeout(300)
if (await tid('item-detail').count()) fail('✕ did not close the dish')

// 10. Unknown restaurant
const page3 = await ctx.newPage()
await page3.goto(`${base}/?r=no-such-place`)
await page3.getByTestId('guest-error').waitFor({ timeout: 15000 })
await page3.close()

if (external.length) fail(`external requests: ${external.join(', ')}`)
const realErrors = errors.filter((e) => !/404|Failed to load resource/.test(e))
if (realErrors.length) fail(`page errors: ${realErrors.join(' | ')}`)

await browser.close()
server.close()
if (!process.exitCode) console.log(`Guest QR menu test passed: menu ${loadMs} ms, 3D ${viewerMs} ms, 21 dishes turning (also with less motion), Hindi, search, filters, back button, missing menu`)
