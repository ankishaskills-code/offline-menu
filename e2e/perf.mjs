// Budget-tablet performance check.
// Builds a big menu (200 dishes, each with its own camera-sized JPEG photo), imports it through
// Admin → Backup & USB, then measures the guest menu with the CPU slowed down 4× (roughly a
// 3 GB RAM Android tablet with an older chip): start-up, scrolling smoothness, opening dishes,
// search, the 3D viewer and memory. Writes e2e/out/perf.json and fails if a budget is broken.
// Usage: node e2e/perf.mjs [outDir]
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { chromium } = require(process.env.PLAYWRIGHT_PATH ?? 'playwright')
const { unzipSync, zipSync, strToU8, strFromU8 } = require('fflate')
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const DISHES = 200
const CPU_SLOWDOWN = 4
const BUDGET = {
  startToWelcomeMs: 4000, // app opened → welcome screen
  welcomeToMenuMs: 2500, // tap → dishes on screen
  scrollFps: 40, // median frames per second while flicking through the menu
  openDishMs: 1200, // tap a dish → its page is shown
  searchMs: 800, // type → results
  viewerReadyMs: 8000, // tap View in 3D → dish turning
  heapMb: 160, // JavaScript memory after all of the above
}

const dist = join(import.meta.dirname, '..', 'dist')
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
const problems = []
const fail = (msg) => problems.push(msg)

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, hasTouch: true, acceptDownloads: true })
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
const tid = (id) => page.getByTestId(id)
const cdp = await ctx.newCDPSession(page)
const heapMb = async () => {
  await cdp.send('HeapProfiler.collectGarbage')
  const { usedSize } = await cdp.send('Runtime.getHeapUsage')
  return Math.round(usedSize / 1048576)
}
const domNodes = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'Nodes').value
await cdp.send('Performance.enable')

/* 1. Set up Admin and export the demo menu */
await page.goto(base)
await tid('welcome').click({ timeout: 15000 })
const hb = await tid('admin-hotspot').boundingBox()
await page.mouse.move(hb.x + 20, hb.y + 20)
await page.mouse.down()
await page.waitForTimeout(3300)
await page.mouse.up()
for (const pin of ['2580', '2580']) {
  for (const d of pin) await tid(`pin-key-${d}`).click()
  await tid('pin-key-ok').click()
}
await tid('recovery-done').click({ timeout: 10000 })
await tid('admin-tab-transfer').click()
const [download] = await Promise.all([page.waitForEvent('download'), tid('export-menu').click()])
const demo = unzipSync(new Uint8Array(await readFile(await download.path())))
await tid('toast').filter({ hasText: 'Saved' }).waitFor()

/* 2. Make 200 distinct dish photos (1600×1200 JPEG, like a phone camera) and small copies */
const painter = await ctx.newPage()
// about:blank: a plain page to paint test photos in
const paint = (from, to) => painter.evaluate(async ([from, to]) => {
  const make = async (i, w, h, q) => {
    const c = new OffscreenCanvas(w, h)
    const g = c.getContext('2d')
    const hue = (i * 47) % 360
    const grad = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 1.5)
    grad.addColorStop(0, `hsl(${hue} 70% 60%)`)
    grad.addColorStop(1, `hsl(${(hue + 40) % 360} 50% 15%)`)
    g.fillStyle = grad
    g.fillRect(0, 0, w, h)
    for (let k = 0; k < 400; k++) {
      // texture so the JPEG is a realistic size
      g.fillStyle = `hsla(${(hue + k * 13) % 360} 60% ${30 + (k % 50)}% / 0.5)`
      g.beginPath()
      g.arc(((k * 7919 + i * 31) % w), ((k * 104729 + i * 17) % h), 4 + (k % 23), 0, 7)
      g.fill()
    }
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality: q })
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let bin = ''
    for (let j = 0; j < bytes.length; j += 0x8000) bin += String.fromCharCode(...bytes.subarray(j, j + 0x8000))
    return btoa(bin)
  }
  const out = []
  for (let i = from; i < to; i++) out.push({ full: await make(i, 1600, 1200, 0.85), thumb: await make(i, 480, 360, 0.8) })
  return out
}, [from, to])
const photos = []
for (let i = 0; i < DISHES; i += 20) photos.push(...(await paint(i, Math.min(DISHES, i + 20))))
await painter.close()

const menu = JSON.parse(strFromU8(demo['menu.json']))
const manifest = JSON.parse(strFromU8(demo['manifest.json']))
const sha = (b) => createHash('sha256').update(b).digest('hex')
const files = { ...demo }
const cats = menu.categories
const templates = menu.items
menu.items = []
for (let i = 0; i < DISHES; i++) {
  const t = templates[i % templates.length]
  const full = new Uint8Array(Buffer.from(photos[i].full, 'base64'))
  const thumb = new Uint8Array(Buffer.from(photos[i].thumb, 'base64'))
  const fp = `assets/images/perf-${i}.jpg`
  const tp = `assets/thumbs/perf-${i}.jpg`
  files[fp] = full
  files[tp] = thumb
  manifest.assets.push({ path: tp, kind: 'thumb', size: thumb.length, sha256: sha(thumb), key: null, width: 480, height: 360, triangles: null, originalName: '', thumb: null })
  manifest.assets.push({ path: fp, kind: 'image', size: full.length, sha256: sha(full), key: null, width: 1600, height: 1200, triangles: null, originalName: `IMG_${i}.jpg`, thumb: tp })
  menu.items.push({ ...t, id: `itm-perf-${i}`, categoryId: cats[i % cats.length].id, name: `${t.name} ${i + 1}`, images: [fp] })
}
const menuBytes = strToU8(JSON.stringify(menu))
files['menu.json'] = menuBytes
manifest.menuSha256 = sha(menuBytes)
manifest.counts = { ...manifest.counts, items: DISHES, images: manifest.counts.images + DISHES * 2 }
files['manifest.json'] = strToU8(JSON.stringify(manifest))
const big = zipSync(files, { level: 0 })
const pkgPath = join(outDir, 'perf-200-dishes.zip')
await writeFile(pkgPath, big)

/* 3. Import it (timed) */
let t0 = Date.now()
await tid('import-input').setInputFiles(pkgPath)
await tid('package-report').waitFor({ timeout: 120000 })
const checkMs = Date.now() - t0
await tid('package-apply').click()
t0 = Date.now()
await tid('confirm-ok').click()
await tid('toast').filter({ hasText: 'Menu imported' }).waitFor({ timeout: 180000 })
const importMs = Date.now() - t0
await tid('admin-lock').click()

/* 4. Let the tablet prepare the turning 3D pictures once (happens on the first day, while idle) */
if (await tid('welcome').count()) await tid('welcome').click()
await tid('item-card').first().waitFor()
t0 = Date.now()
const spinCards = await tid('spin').count()
for (let i = 0; i < spinCards; i += 4) await tid('spin').nth(i).scrollIntoViewIfNeeded()
await page.waitForFunction(() => window.__spin && window.__spin.queued() === 0 && !window.__spin.busy(), null, { timeout: 300000, polling: 500 })
const spinPrepMs = Date.now() - t0

/* 5. Guest menu on a slow CPU */
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_SLOWDOWN })
t0 = Date.now()
await page.reload()
await tid('welcome').waitFor({ timeout: 30000 })
const startToWelcomeMs = Date.now() - t0
t0 = Date.now()
await tid('welcome').click()
await tid('item-card').first().waitFor()
await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="item-card"] img')].slice(0, 6).every((i) => i.complete && i.naturalWidth > 0))
const welcomeToMenuMs = Date.now() - t0
await page.screenshot({ path: join(outDir, 'perf-menu.png') })
const broken = await page.$$eval('img', (imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 0).length)
if (broken) fail(`${broken} pictures do not show`)
const cards = await tid('item-card').count()
if (cards !== DISHES) fail(`expected ${DISHES} dishes, found ${cards}`)
await page.waitForTimeout(1500)
const turning = await page.$$eval('[data-testid="spin"][data-ready="yes"]', (els) => els.filter((e) => e.getBoundingClientRect().top < innerHeight).length)
if (!turning) fail('no 3D dishes turning on the cards')

// Flick through the whole menu with touch-like wheel steps and count frames
const fpsSamples = await page.evaluate(async () => {
  const scroller = document.querySelector('[data-testid="menu-scroll"]') ?? document.scrollingElement
  const samples = []
  let frames = 0
  let last = performance.now()
  let run = true
  const tick = () => {
    frames++
    const now = performance.now()
    if (now - last >= 500) {
      samples.push((frames * 1000) / (now - last))
      frames = 0
      last = now
    }
    if (run) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  const end = scroller.scrollHeight - scroller.clientHeight
  for (let y = 0; y < end; y += 60) {
    scroller.scrollTop = y
    await new Promise((r) => requestAnimationFrame(r))
  }
  run = false
  return samples
})
const sorted = [...fpsSamples].sort((a, b) => a - b)
const scrollFps = Math.round(sorted[Math.floor(sorted.length / 2)] ?? 0)
const scrollFpsWorst = Math.round(sorted[0] ?? 0)

// Open a dish
await tid('search').fill('')
t0 = Date.now()
await tid('item-card').nth(150).click()
await tid('item-detail').waitFor()
await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="item-detail"] img')].some((i) => i.complete && i.naturalWidth > 0))
const openDishMs = Date.now() - t0
await tid('detail-close').click()

// Search
t0 = Date.now()
await tid('search').fill('dosa 1')
await page.waitForFunction(() => document.querySelectorAll('[data-testid="item-card"]').length < 50)
const searchMs = Date.now() - t0
await tid('search').fill('')

// 3D viewer, opened and closed 8 times
await tid('search').fill('Masala Dosa 7')
await tid('item-card').first().click()
const viewerTimes = []
for (let i = 0; i < 8; i++) {
  t0 = Date.now()
  await tid('view-3d').click()
  await page.locator('[data-testid="viewer"][data-state="ready"]').waitFor({ timeout: 60000 })
  viewerTimes.push(Date.now() - t0)
  await tid('viewer-close').click()
  await tid('viewer').waitFor({ state: 'detached' })
}
await tid('detail-close').click()
await tid('search').fill('')
const viewerReadyMs = viewerTimes[0]
const viewerAgainMs = Math.round(viewerTimes.slice(1).reduce((a, b) => a + b, 0) / (viewerTimes.length - 1))

const heap = await heapMb()
const nodes = await domNodes()
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })

const report = {
  setup: { dishes: DISHES, cpuSlowdown: `${CPU_SLOWDOWN}x`, packageMb: +(big.length / 1048576).toFixed(1), photo: '1600×1200 JPEG, 480×360 small copy' },
  import: { checkMs, importMs },
  spinPrepMs,
  turningCardsOnScreen: turning,
  startToWelcomeMs,
  welcomeToMenuMs,
  scrollFps,
  scrollFpsWorst,
  openDishMs,
  searchMs,
  viewerReadyMs,
  viewerAgainMs,
  heapMb: heap,
  domNodes: nodes,
  budget: BUDGET,
}
for (const [k, limit] of Object.entries(BUDGET)) {
  const v = report[k]
  if (k === 'scrollFps' ? v < limit : v > limit) fail(`${k} = ${v} (budget ${k === 'scrollFps' ? '≥' : '≤'} ${limit})`)
}
if (external.length) fail(`app tried to reach the internet: ${external.join(', ')}`)
if (errors.length) fail(`console errors: ${errors.join(' | ')}`)
await writeFile(join(outDir, 'perf.json'), JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
if (problems.length) {
  console.error('FAIL:\n- ' + problems.join('\n- '))
  process.exitCode = 1
} else console.log(`Performance test passed: ${DISHES} dishes on a ${CPU_SLOWDOWN}× slower CPU, all budgets met`)
await browser.close()
server.close()
