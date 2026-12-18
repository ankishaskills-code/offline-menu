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

await page.goto(base)
await page.getByTestId('home').waitFor({ timeout: 15000 })
const cards = await page.getByTestId('item-card').count()
if (cards !== 20) fail(`expected 20 dishes, got ${cards}`)
await page.screenshot({ path: join(outDir, 'home-en.png') })

await page.getByTestId('lang-hi').click()
await page.getByText('पनीर टिक्का').first().waitFor()
await page.screenshot({ path: join(outDir, 'home-hi.png') })
await page.getByTestId('lang-en').click()

await page.getByRole('button', { name: 'Desserts' }).click()
const desserts = await page.getByTestId('item-card').count()
if (desserts !== 3) fail(`expected 3 desserts, got ${desserts}`)
await page.getByRole('button', { name: 'All' }).click()
await page.getByTestId('search').fill('paneer')
const found = await page.getByTestId('item-card').count()
if (found !== 2) fail(`expected 2 paneer dishes, got ${found}`)

// Restart: reload the page, data must still be there (IndexedDB in the browser, SQLite file on the tablet)
await page.reload()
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
