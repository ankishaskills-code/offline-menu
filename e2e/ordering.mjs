// Ordering test with two tablets: a table tablet and a kitchen tablet, each in its own
// browser profile (separate databases), joined by a stand-in for the Wi-Fi link.
// Usage: node e2e/ordering.mjs [outDir]
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
import { createServer } from 'node:http'
import { mkdir, readFile } from 'node:fs/promises'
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
const external = []
const errors = []

/* ---- Wi-Fi stand-in: routes messages between pages like the native Lan plugin ---- */
const listening = new Map() // address → { page, port, info }
let wifiUp = true
async function tablet(address, name) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, hasTouch: true })
  await ctx.route('**/*', (route) => {
    const url = route.request().url()
    if (url.startsWith(base) || url.startsWith('data:') || url.startsWith('blob:')) return route.continue()
    external.push(url)
    return route.abort('internetdisconnected')
  })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`))
  await page.exposeFunction('__bridgeListen', (port, info) => void listening.set(address, { page, port, info }))
  await page.exposeFunction('__bridgeUnlisten', () => void listening.delete(address))
  await page.exposeFunction('__bridgeSend', async (host, port, body) => {
    const s = listening.get(host)
    if (!wifiUp || !s || s.port !== port) throw new Error('unreachable')
    return s.page.evaluate(([b, from]) => window.__lanDeliver(b, from), [body, address])
  })
  await page.exposeFunction('__bridgeDiscover', () => (wifiUp ? [...listening].map(([host, s]) => ({ host, info: s.info })) : []))
  await page.exposeFunction('__bridgeAddresses', () => [address])
  await page.addInitScript(() => {
    window.__lanBridge = {
      listen: (p, i) => window.__bridgeListen(p, i),
      unlisten: () => window.__bridgeUnlisten(),
      send: (h, p, b) => window.__bridgeSend(h, p, b),
      discover: () => window.__bridgeDiscover(),
      addresses: () => window.__bridgeAddresses(),
    }
  })
  return page
}

const kitchen = await tablet('10.0.0.2', 'kitchen')
const table = await tablet('10.0.0.5', 'table')
await table.clock.install()

async function openAdmin(page, fake) {
  await page.goto(base)
  await page.getByTestId('welcome').click({ timeout: 15000 })
  await page.waitForTimeout(500)
  if ((await page.evaluate(() => window.__kiosk.status.lockTask)) !== 'none') fail('fresh install locked before an Admin PIN exists')
  const b = await page.getByTestId('admin-hotspot').boundingBox()
  await page.mouse.move(b.x + 20, b.y + 20)
  await page.mouse.down()
  if (fake) await page.clock.fastForward(3200)
  else await page.waitForTimeout(3300)
  await page.mouse.up()
  for (const pin of ['2580', '2580']) {
    for (const d of pin) await page.getByTestId(`pin-key-${d}`).click()
    await page.getByTestId('pin-key-ok').click()
  }
  await page.getByTestId('recovery-done').click({ timeout: 10000 })
  await page.getByTestId('admin-tab-settings').click()
}
const shot = (page, name) => page.screenshot({ path: join(outDir, `${name}.png`), animations: 'disabled' })
const kioskState = (page) => page.evaluate(() => window.__kiosk.status.lockTask)

// 1. Kitchen tablet
await openAdmin(kitchen, false)
await kitchen.getByTestId('set-role').getByRole('button', { name: 'Kitchen screen', exact: true }).click()
await kitchen.getByTestId('admin-lock').click()
await kitchen.getByTestId('kitchen').waitFor()
await kitchen.getByTestId('pairing-toggle').click()
const key = (await kitchen.getByTestId('pairing-key').textContent()).trim()
if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(key)) fail(`odd pairing key "${key}"`)

// 2. Table tablet: ordering on, waiter confirms then kitchen, table T4, waiter PIN, pair
await openAdmin(table, true)
if ((await kioskState(table)) !== 'none') fail('kiosk pin should be lifted while Admin is open')
await table.getByTestId('set-ordering').click()
await table.getByTestId('set-order-mode').getByRole('button', { name: 'Waiter confirms, then kitchen tablet', exact: true }).click()
await table.getByTestId('set-table-label').fill('T4')
await table.getByTestId('set-table-label').blur()
await table.getByTestId('waiter-pin-input').fill('1357')
await table.getByTestId('waiter-pin-save').click()
await table.getByText('Set. Waiters type it').waitFor()
await table.getByTestId('find-kitchen').click()
await table.getByTestId('found-kitchen').click()
await table.getByTestId('kitchen-key').fill('WRNG-KEY0')
await table.getByTestId('kitchen-connect').click()
await table.getByTestId('kitchen-link-error').filter({ hasText: /pairing key/i }).waitFor()
await table.getByTestId('kitchen-key').fill(key.toLowerCase())
await table.getByTestId('kitchen-connect').click()
await table.getByTestId('kitchen-link-status').filter({ hasText: 'Connected' }).waitFor()
await shot(table, 'order-admin')
await table.getByTestId('admin-lock').click()
if ((await kioskState(table)) !== 'pinned') fail('kiosk pin not applied for guests')

// 3. Guests add dishes
if (await table.getByTestId('welcome').count()) await table.getByTestId('welcome').click()
const dosa = table.getByTestId('item-card').filter({ hasText: 'Masala Dosa' })
await dosa.getByTestId('add-to-order').click()
await dosa.getByTestId('qty-plus').click()
if ((await dosa.getByTestId('qty').textContent()) !== '2') fail('stepper did not count to 2')
if (await table.getByTestId('item-detail').count()) fail('Add opened the dish instead of adding')
const chai = table.getByTestId('item-card').filter({ hasText: 'Masala Chai' })
await chai.getByTestId('add-to-order').click()
await table.getByTestId('cart-count').filter({ hasText: '3' }).waitFor()
await shot(table, 'order-menu')
await table.getByTestId('cart-button').click()
await table.getByTestId('line-note').first().waitFor({ state: 'detached' }).catch(() => undefined)
await table.getByTestId('cart-line').first().getByText('Add a note').click()
await table.getByTestId('line-note').fill('less spicy')
await shot(table, 'order-cart')
await table.getByTestId('place-order').click()

// 4. Waiter confirms with the waiter PIN (a wrong PIN first)
await table.getByTestId('confirm-screen').waitFor()
for (const d of '0000') await table.getByTestId(`staff-key-${d}`).click()
await table.getByTestId('staff-key-ok').click()
await table.getByTestId('staff-pin-error').filter({ hasText: 'Wrong PIN' }).waitFor()
await shot(table, 'order-confirm')
for (const d of '1357') await table.getByTestId(`staff-key-${d}`).click()
await table.getByTestId('staff-key-ok').click()
await table.locator('[data-testid="placed-screen"][data-status="sent"]').waitFor({ timeout: 10000 })
if (!(await table.getByTestId('placed-ticket').textContent()).includes('#1')) fail('no kitchen ticket number on the table')
await shot(table, 'order-placed')

// 5. Kitchen gets it and works on it
const ticket = kitchen.getByTestId('kitchen-col-sent').getByTestId('ticket')
await ticket.waitFor({ timeout: 10000 })
const text = await ticket.textContent()
for (const want of ['#1', 'T4', '2× Masala Dosa', 'less spicy', '1× Masala Chai']) if (!text.includes(want)) fail(`kitchen ticket missing "${want}": ${text}`)
await shot(kitchen, 'kitchen')
await ticket.getByTestId('ticket-next').click()
await kitchen.getByTestId('kitchen-col-preparing').getByTestId('ticket').getByTestId('ticket-next').click()
await kitchen.getByTestId('kitchen-col-ready').getByTestId('ticket').waitFor()

// 6. The table sees "Ready" on its next check (every 10 s)
await table.getByTestId('placed-done').click()
await table.clock.fastForward(11_000)
await table.getByTestId('cart-button').click()
await table.getByTestId('visit-orders').getByTestId('order-status').filter({ hasText: 'Ready' }).waitFor({ timeout: 10000 })
await table.getByTestId('cart-close').click()

// 7. Wi-Fi down: the order waits, then goes through when the link is back
wifiUp = false
await table.getByTestId('item-card').filter({ hasText: 'Gulab Jamun' }).getByTestId('add-to-order').click()
await table.getByTestId('cart-button').click()
await table.getByTestId('place-order').click()
for (const d of '1357') await table.getByTestId(`staff-key-${d}`).click()
await table.getByTestId('staff-key-ok').click()
await table.locator('[data-testid="placed-screen"][data-status="sending"]').waitFor({ timeout: 10000 })
await table.getByText('not answering').waitFor()
wifiUp = true
await table.clock.fastForward(11_000)
await table.locator('[data-testid="placed-screen"][data-status="sent"]').waitFor({ timeout: 10000 })
await kitchen.getByTestId('kitchen-col-sent').getByTestId('ticket').filter({ hasText: 'Gulab Jamun' }).waitFor({ timeout: 10000 })

if (external.length) fail(`app tried to reach the internet: ${external.join(', ')}`)
if (errors.length) fail(`console errors: ${errors.join(' | ')}`)
console.log(process.exitCode ? 'Ordering test FAILED' : 'Ordering test passed: pairing (wrong key refused), add/stepper/note, waiter PIN (wrong refused), kitchen ticket, status back to table, Wi-Fi drop and retry, kiosk pin, 0 external requests')
await browser.close()
server.close()
