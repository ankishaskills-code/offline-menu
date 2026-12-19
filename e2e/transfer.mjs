// Backup & USB test: export a package, change the menu, import it back, restore the
// automatic backup, and refuse damaged files. Offline like the other tests.
// Usage: node e2e/transfer.mjs [outDir]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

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
const fail = (msg) => {
  console.error('FAIL:', msg)
  process.exitCode = 1
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, hasTouch: true, acceptDownloads: true })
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
const shot = (name) => page.screenshot({ path: join(outDir, `${name}.png`), animations: 'disabled' })
const paneer = () => tid('admin-item-itm-paneer-tikka').getByTestId('toggle-available')

await page.clock.install()
await page.goto(base)
await tid('welcome').click({ timeout: 15000 })
const b = await tid('admin-hotspot').boundingBox()
await page.mouse.move(b.x + 20, b.y + 20)
await page.mouse.down()
await page.clock.fastForward(3200)
await page.mouse.up()
for (const pin of ['2580', '2580']) {
  for (const d of pin) await tid(`pin-key-${d}`).click()
  await tid('pin-key-ok').click()
}
await tid('recovery-done').click({ timeout: 10000 })

// 1. Export
await tid('admin-tab-transfer').click()
const [download] = await Promise.all([page.waitForEvent('download'), tid('export-menu').click()])
const pkg = join(outDir, 'menu-package.zip')
await download.saveAs(pkg)
await tid('toast').filter({ hasText: 'Saved' }).waitFor()
if (!download.suggestedFilename().endsWith('.zip')) fail(`odd file name ${download.suggestedFilename()}`)
await shot('transfer')

// 2. Change the menu: Paneer Tikka sold out
await tid('admin-tab-items').click()
await paneer().click()
await paneer().filter({ hasText: 'Sold out' }).waitFor()

// 3. Import the package → the menu is back as exported
await tid('admin-tab-transfer').click()
await tid('import-input').setInputFiles(pkg)
await tid('package-report').waitFor({ timeout: 20000 })
if (!(await tid('package-report').textContent()).includes('21')) fail('report does not show 21 dishes')
await shot('transfer-report')
await tid('package-apply').click()
await tid('confirm-ok').click()
await tid('toast').filter({ hasText: 'Menu imported' }).waitFor({ timeout: 30000 })
await tid('admin-tab-items').click()
await paneer().filter({ hasText: 'In stock' }).waitFor()

// 4. The automatic backup (taken before the import) brings the sold-out state back
await tid('admin-tab-transfer').click()
await tid('backup-row').first().waitFor()
if (!(await tid('backup-row').first().textContent()).includes('Before an import')) fail('no automatic backup before import')
await tid('backup-restore').first().click()
await tid('package-report').waitFor({ timeout: 20000 })
await tid('package-apply').click()
await tid('confirm-ok').click()
await tid('toast').filter({ hasText: 'Backup restored' }).waitFor({ timeout: 30000 })
if ((await tid('backup-row').count()) !== 2) fail('expected 2 backups after a restore')
await tid('admin-tab-items').click()
await paneer().filter({ hasText: 'Sold out' }).waitFor()

// 5. Damaged and wrong files are refused, menu unchanged
await tid('admin-tab-transfer').click()
await tid('import-input').setInputFiles({ name: 'holiday.zip', mimeType: 'application/zip', buffer: Buffer.from('this is not a zip file at all') })
await tid('transfer-error').filter({ hasText: 'not a ZIP' }).waitFor()
const bytes = await readFile(pkg)
const damaged = Buffer.from(bytes)
// Flip a byte inside menu.json (its local header comes first; the file list is at the end).
// A photo that is already on the tablet is not read again, so damage there would not matter.
damaged[bytes.indexOf('menu.json') + 9 + 40] ^= 0xff
await writeFile(join(outDir, 'damaged.zip'), damaged)
await tid('import-input').setInputFiles(join(outDir, 'damaged.zip'))
const report = tid('package-report')
await Promise.race([report.waitFor({ timeout: 20000 }), tid('transfer-error').waitFor({ timeout: 20000 })])
if (await report.count()) {
  // Sizes still match, so the damage is found while copying, before the menu changes
  await tid('package-apply').click()
  await tid('confirm-ok').click()
  await tid('transfer-error').waitFor({ timeout: 30000 })
}
await shot('transfer-error')
if (!/damaged|checksum|cut off/i.test(await tid('transfer-error').textContent())) fail('damaged package not reported as damaged')
await tid('admin-tab-items').click()
await paneer().filter({ hasText: 'Sold out' }).waitFor()
if ((await page.getByTestId('admin-item-open').count()) !== 21) fail('menu changed after a failed import')

// Imported photos and the logo show on the guest menu
await tid('admin-preview').click()
if (await tid('welcome').count()) await tid('welcome').click()
await tid('home').waitFor()
await page.waitForTimeout(1500)
const broken = await page.$$eval('img', (imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 0).length)
if (broken) fail(`${broken} imported pictures do not show`)

if (external.length) fail(`app tried to reach the internet: ${external.join(', ')}`)
if (errors.length) fail(`console errors: ${errors.join(' | ')}`)
console.log(process.exitCode ? 'Transfer test FAILED' : 'Transfer test passed: export → change → import → restore backup, damaged and non-ZIP files refused, 0 external requests')
await browser.close()
server.close()
