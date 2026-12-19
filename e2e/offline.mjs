// Offline smoke test: serves the production build and blocks every request
// that is not to the local server. Fails if the app tries to reach the internet.
// Usage: node e2e/offline.mjs [outDir]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const dist = join(import.meta.dirname, '..', 'dist')
const outDir = process.argv[2] ?? join(import.meta.dirname, 'out')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json' }
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path === '/') path = '/index.html'
  try {
    const body = await readFile(join(dist, path))
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream' }).end(body)
  } catch {
    res.writeHead(404).end()
  }
}).listen(0)
const base = `http://127.0.0.1:${server.address().port}`

const fail = (msg) => { console.error('FAIL:', msg); process.exitCode = 1 }
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, hasTouch: true })
const external = []
await ctx.route('**/*', (route) => {
  const url = route.request().url()
  if (url.startsWith(base) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue()
  external.push(url)
  return route.abort('internetdisconnected')
})
await ctx.setOffline(false)
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

await page.clock.install()
await page.goto(base)

// Welcome screen → menu
await page.getByTestId('welcome').waitFor({ timeout: 15000 })
await page.screenshot({ path: join(outDir, 'welcome.png'), animations: 'disabled' })
await page.getByTestId('welcome').click()
await page.getByTestId('home').waitFor()
const cards = await page.getByTestId('item-card').count()
if (cards !== 20) fail(`expected 20 dishes, got ${cards}`)
if ((await page.getByTestId('section').count()) !== 6) fail('expected 6 category sections')
await page.screenshot({ path: join(outDir, 'menu-en.png'), animations: 'disabled' })

// Category jump
await page.getByTestId('categories').getByRole('button', { name: /Desserts/ }).click()
await page.locator('[data-cat="cat-desserts"]').waitFor()

// Filters
await page.getByTestId('filter-veg').click()
let n = await page.getByTestId('item-card').count()
if (n !== 15) fail(`veg filter: expected 15, got ${n}`)
await page.getByTestId('filter-bestseller').click()
n = await page.getByTestId('item-card').count()
if (n !== 5) fail(`veg + bestseller: expected 5, got ${n}`)
await page.getByTestId('clear-filters').click()
await page.getByTestId('search').fill('paneer')
n = await page.getByTestId('item-card').count()
if (n !== 2) fail(`expected 2 paneer dishes, got ${n}`)
await page.getByTestId('search').fill('pizza')
await page.getByText('No dishes match your search').waitFor()
await page.getByTestId('search').fill('')

// Item detail, next / previous, close
await page.getByTestId('item-card').first().click()
await page.getByTestId('item-detail').waitFor()
if ((await page.getByTestId('detail-name').textContent()) !== 'Paneer Tikka') fail('detail shows wrong dish')
if ((await page.getByTestId('detail-ingredients').locator('span').count()) !== 6) fail('ingredients missing')
if ((await page.getByTestId('detail-allergens').locator('span').count()) !== 2) fail('allergens missing')
await page.screenshot({ path: join(outDir, 'detail-en.png'), animations: 'disabled' })
await page.getByTestId('detail-next').click()
if ((await page.getByTestId('detail-name').textContent()) !== 'Hara Bhara Kabab') fail('next did not move to the next dish')
await page.getByTestId('detail-prev').click()
await page.getByTestId('detail-prev').click()
if ((await page.getByTestId('detail-name').textContent()) !== 'Fresh Lime Soda') fail('previous should wrap to the last dish')
await page.getByTestId('detail-close').click()
await page.getByTestId('item-detail').waitFor({ state: 'detached' })

// Hindi
await page.getByTestId('lang-hi').click()
await page.getByText('पनीर टिक्का').first().waitFor()
await page.screenshot({ path: join(outDir, 'menu-hi.png'), animations: 'disabled' })
await page.getByTestId('item-card').nth(4).click()
await page.screenshot({ path: join(outDir, 'detail-hi.png'), animations: 'disabled' })

// Left idle for 90 s → back to the welcome screen, filters and language reset
await page.clock.fastForward(95_000)
await page.getByTestId('welcome').waitFor({ timeout: 5000 })
if (await page.getByTestId('item-detail').count()) fail('detail still open after idle reset')
if (!(await page.getByText('Welcome').count())) fail('language did not reset to English after idle')

// Restart: reload the page, data must still be there (IndexedDB in the browser, SQLite file on the tablet)
await page.reload()
await page.getByTestId('welcome').click()
await page.getByTestId('home').waitFor()
if ((await page.getByTestId('item-card').count()) !== 20) fail('menu missing after restart')

// Images must all have loaded from local files
const broken = await page.$$eval('img', (imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src))
if (broken.length) fail(`broken images: ${broken.join(', ')}`)

if (external.length) fail(`app tried to reach the internet: ${external.join(', ')}`)
if (errors.length) fail(`console errors: ${errors.join(' | ')}`)
console.log(process.exitCode ? 'Offline test FAILED' : `Offline test passed: ${cards} dishes, 0 external requests, survives reload`)
await browser.close()
server.close()
