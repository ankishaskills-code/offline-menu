// Restaurant dashboard, end to end against the real cloud project (Supabase):
// sign in → create a restaurant → category + dish with photo and 3D model → Excel/CSV upload →
// quick price and "sold out" changes → logo → Publish (turning 3D picture made in the browser) →
// QR codes → the guest's phone shows the published menu → ordering on → the guest orders from
// table 3 → the kitchen screen accepts it → the guest sees the new status. Everything it made is deleted at the end.
// Needs a confirmed test owner account:
//   E2E_OWNER_EMAIL=… E2E_OWNER_PASSWORD=… NODE_USE_ENV_PROXY=1 node e2e/owner.mjs
// (build first: npm run guest:build)
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdirSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { createClient } from '@supabase/supabase-js'
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')

const EMAIL = process.env.E2E_OWNER_EMAIL ?? 'e2e-owner@menu3d.test'
const PASSWORD = process.env.E2E_OWNER_PASSWORD
if (!PASSWORD) throw new Error('Set E2E_OWNER_PASSWORD')
const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'https://ldzwggxrpjraiovwupgf.supabase.co'
const SUPABASE_KEY = process.env.VITE_SUPABASE_KEY ?? 'sb_publishable_9BRhT8thqr5VcXWJKFj1pw__sunF2z4'

const root = join(import.meta.dirname, '..')
const dist = join(root, 'dist-guest')
const outDir = join(import.meta.dirname, 'out', 'owner')
mkdirSync(outDir, { recursive: true })
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.woff': 'font/woff', '.json': 'application/json', '.webp': 'image/webp', '.glb': 'model/gltf-binary' }
const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '')
  if (path === '/') path = '/index.html'
  if (path === '/admin/' || path === '/admin') path = '/admin/index.html'
  if (path === '/kitchen/' || path === '/kitchen') path = '/kitchen/index.html'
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

// The same account from Node, to tidy up before and after
const sb = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } })
{
  const { error } = await sb.auth.signInWithPassword({ email: EMAIL, password: PASSWORD })
  if (error) throw new Error(`test account sign-in: ${error.message}`)
}
async function removeFolder(prefix) {
  const { data } = await sb.storage.from('menu').list(prefix, { limit: 1000 })
  for (const f of data ?? []) {
    if (f.id === null) await removeFolder(`${prefix}/${f.name}`)
    else await sb.storage.from('menu').remove([`${prefix}/${f.name}`])
  }
}
async function cleanup() {
  const { data } = await sb.from('restaurants').select('id, slug')
  for (const r of data ?? []) {
    await removeFolder(`r/${r.id}`)
    await removeFolder(`published/${r.slug}`)
    await sb.from('restaurants').delete().eq('id', r.id)
  }
}
await cleanup()

const slug = `e2e-${Date.now().toString(36)}`
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const errors = []
try {
  // A phone-sized screen: many owners will use their phone
  const ctx = await browser.newContext({ ...devices['Pixel 7'], locale: 'en-IN' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  const tid = (id) => page.getByTestId(id)

  // A photo file to upload (a screenshot is a real PNG)
  const shot = await browser.newPage({ viewport: { width: 600, height: 450 } })
  await shot.setContent('<body style="margin:0;background:linear-gradient(135deg,#f4a259,#bc4b51)"><h1 style="font:bold 80px sans-serif;color:#fff;padding:120px 60px">Paneer</h1></body>')
  const photoPath = join(outDir, 'photo.png')
  writeFileSync(photoPath, await shot.screenshot())
  await shot.close()
  const csvPath = join(outDir, 'menu.csv')
  writeFileSync(csvPath, 'Category,Name,Price,Type,Description,Name (Hindi)\nStarters,Paneer Tikka,299,Veg,Updated from Excel,पनीर टिक्का\nDesserts,Gulab Jamun,"₹ 90",Veg,Two warm gulab jamuns,गुलाब जामुन\nDesserts,Broken row,abc,Veg,,\n')

  // 1. Sign in
  await page.goto(`${base}/admin/`)
  await tid('login-email').fill(EMAIL)
  await tid('login-password').fill('wrong-password')
  await tid('login-submit').click()
  await tid('error').waitFor({ timeout: 15000 })
  await tid('login-password').fill(PASSWORD)
  await tid('login-submit').click()

  // 2. New restaurant
  await tid('new-name').fill('E2E Test Dhaba')
  await tid('new-slug').fill(slug)
  await page.waitForFunction(() => !document.querySelector('[data-testid="new-create"]').disabled, null, { timeout: 15000 })
  await tid('new-create').click()
  await tid('menu-empty').waitFor({ timeout: 15000 })
  if ((await tid('dash-name').textContent()) !== 'E2E Test Dhaba') fail('dashboard name')

  // 3. Category + dish with photo and 3D model
  await tid('add-first-category').click()
  await tid('cat-name').fill('Starters')
  await tid('cat-save').click()
  await tid('add-item').click()
  await tid('item-form-name').fill('Paneer Tikka')
  await tid('item-form-price').fill('249')
  await tid('photo-input').setInputFiles(photoPath)
  await page.locator('img[src*="/r/"][src*="/img/"]').first().waitFor({ timeout: 30000 })
  await tid('show-3d').click() // 3D is an optional add-on, folded at first
  await tid('model-input').setInputFiles(join(root, 'public/demo/models/paneer-tikka.glb'))
  await tid('model-ok').waitFor({ timeout: 60000 })
  await tid('item-form-save').click()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="item-row"]').length === 1)

  // 4. Excel / CSV: updates the existing dish, adds a new one in a new category, reports the bad row
  await tid('tab-import').click()
  await tid('import-input').setInputFiles(csvPath)
  await tid('import-result').waitFor()
  const summary = await tid('import-result').textContent()
  if (!/1 new dish, 1 updated, 1 new category/.test(summary)) fail(`import summary: ${summary}`)
  if (!/Row 4 \(Broken row\)/.test(summary)) fail('import did not report the bad row')
  await tid('import-apply').click()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="item-row"]').length === 2)

  // 5. Quick changes in the list: rate and sold out
  const prices = tid('item-price')
  if ((await prices.nth(0).inputValue()) !== '299') fail(`price after import: ${await prices.nth(0).inputValue()}`)
  await prices.nth(1).fill('95')
  await prices.nth(1).press('Enter')
  await tid('item-available').nth(1).click()

  // 5b. A dish with only a photo: the photo moves on the menu (no 3D needed)
  await tid('item-name').nth(1).click()
  await tid('photo-input').setInputFiles(photoPath)
  await tid('motion-preview').waitFor({ timeout: 30000 })
  if (await tid('add-model').count()) fail('3D section should start folded (optional add-on)')
  await tid('photo-motion').getByText('Plate turns').click()
  await tid('item-form-save').click()

  // 6. Logo
  await tid('tab-restaurant').click()
  await tid('logo-input').setInputFiles(photoPath)
  await tid('logo-preview').waitFor({ timeout: 30000 })
  await tid('rest-tagline').fill('Test kitchen')

  // 7. Saved in the cloud
  await page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.textContent?.startsWith('All changes saved'), null, { timeout: 15000 })

  // 8. Publish (makes the turning picture of the 3D dish)
  const t0 = Date.now()
  await tid('publish').click()
  await page.getByText('Live! Guests now see this menu.').waitFor({ timeout: 120000 })
  const publishMs = Date.now() - t0
  await page.screenshot({ path: join(outDir, 'dashboard.png') })

  // 9. QR codes: one for the menu + one per table
  await tid('tab-qr').click()
  await tid('qr-count').fill('6')
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="qr-grid"] svg').length === 7)
  const link = await tid('menu-link').textContent()
  if (!link.includes(`r=${slug}`)) fail(`menu link: ${link}`)
  await page.screenshot({ path: join(outDir, 'qr.png'), fullPage: true })

  // 10. Signed out, signed in again: the menu is still there
  await tid('tab-account').click()
  await tid('sign-out').click()
  await tid('login-email').fill(EMAIL)
  await tid('login-password').fill(PASSWORD)
  await tid('login-submit').click()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="item-row"]').length === 2, null, { timeout: 15000 })

  // 11. A guest scans the QR code
  const guest = await ctx.newPage()
  guest.on('pageerror', (e) => errors.push(`guest: ${e.message}`))
  await guest.goto(`${base}/?r=${slug}&t=3`)
  await guest.getByTestId('guest-menu').waitFor({ timeout: 20000 })
  const body = await guest.locator('body').innerText()
  for (const want of ['E2E Test Dhaba', 'Test kitchen', 'Paneer Tikka', 'Gulab Jamun', '₹299', 'Desserts']) if (!body.includes(want)) fail(`guest menu misses "${want}"`)
  if (!body.includes('Not available today')) fail('guest menu does not show the sold-out dish as unavailable')
  await guest.locator('[data-testid="spin"][data-ready="yes"]').first().waitFor({ timeout: 30000 })
  // The photo dish turns its plate, using the small card-size copy of the photo
  const plate = guest.locator('[data-testid="item-card"] [data-testid="moving-photo"][data-motion="turn"] img').last()
  await plate.waitFor({ timeout: 10000 })
  const plateSrc = await plate.getAttribute('src')
  if (!/-s\.(webp|jpg|png)$/.test(plateSrc)) fail(`card photo is not the small copy: ${plateSrc}`)
  await guest.screenshot({ path: join(outDir, 'guest.png') })
  if (await guest.getByTestId('add-to-order').count()) fail('guest can order while ordering is off')

  // 12. Ordering: the owner switches it on and publishes
  await tid('tab-orders').click()
  await tid('ordering-switch').click()
  await page.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.textContent?.startsWith('All changes saved'), null, { timeout: 15000 })
  await tid('publish').click()
  await page.getByText('Live! Guests now see this menu.').waitFor({ timeout: 120000 })
  const kitchenUrl = (await tid('kitchen-link').inputValue()).replace(/^https?:\/\/[^/]+/, base).replace('/offline-menu/', '/')

  // 13. The guest at table 3 orders 2 × Paneer Tikka with a note
  await guest.reload()
  await guest.getByTestId('guest-menu').waitFor({ timeout: 20000 })
  const paneer = guest.locator('[data-testid="item-card"]', { hasText: 'Paneer Tikka' })
  await paneer.getByTestId('add-to-order').click()
  await paneer.getByTestId('qty-plus').click()
  if ((await guest.locator('[data-testid="item-card"]', { hasText: 'Gulab Jamun' }).getByTestId('add-to-order').count()) !== 0) fail('sold-out dish has an Add button')
  await guest.getByTestId('cart-bar').click()
  if ((await guest.getByTestId('cart-total').textContent()) !== '₹598') fail(`cart total: ${await guest.getByTestId('cart-total').textContent()}`)
  await guest.getByTestId('cart-line').locator('input').fill('less spicy')
  await guest.screenshot({ path: join(outDir, 'guest-cart.png') })
  await guest.getByTestId('place-order').click()
  await guest.getByTestId('orders-sheet').waitFor({ timeout: 15000 })
  if ((await guest.getByTestId('order-status').getAttribute('data-status')) !== 'new') fail('placed order is not "new"')

  // 14. The kitchen screen (no login, just the secret link) sees it and accepts it
  const kitchen = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  kitchen.on('pageerror', (e) => errors.push(`kitchen: ${e.message}`))
  await kitchen.goto(kitchenUrl)
  const ticket = kitchen.getByTestId('col-new').getByTestId('kitchen-order')
  await ticket.waitFor({ timeout: 15000 })
  const ticketText = await ticket.innerText()
  for (const want of ['Table 3', '2 × Paneer Tikka', 'less spicy', '₹598']) if (!ticketText.includes(want)) fail(`kitchen ticket misses "${want}": ${ticketText}`)
  await ticket.getByTestId('kitchen-next').click()
  await kitchen.getByTestId('col-accepted').getByTestId('kitchen-order').waitFor({ timeout: 10000 })
  await kitchen.screenshot({ path: join(outDir, 'kitchen.png') })

  // 15. The guest's phone shows "accepted" by itself; the owner's Orders tab shows it too
  await guest.locator('[data-testid="order-status"][data-status="accepted"]').waitFor({ timeout: 20000 })
  await guest.screenshot({ path: join(outDir, 'guest-status.png') })
  await page.locator('[data-testid="col-accepted"] [data-testid="kitchen-order"]').waitFor({ timeout: 15000 })

  // 16. Nobody can cheat: wrong kitchen key, sold-out dish, no table, ordering via the menu link
  const rpc = async (fn, args) => {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' }, body: JSON.stringify(args) })
    return { ok: res.ok, body: await res.json() }
  }
  const pub = await sb.from('menus').select('published').single()
  const ids = Object.entries(pub.data.published.items)
  const soldOut = ids.find(([, v]) => !v.a)?.[0]
  const paneerId = ids.find(([, v]) => v.n === 'Paneer Tikka')?.[0]
  if (pub.data.published.items[paneerId].p !== 29900) fail('published price list is wrong')
  const checks = [
    [await rpc('kitchen_orders', { p_slug: slug, p_key: 'wrong' }), 'bad_key'],
    [await rpc('place_order', { p_slug: slug, p_table: '3', p_items: [{ id: soldOut, qty: 1 }] }), 'sold_out'],
    [await rpc('place_order', { p_slug: slug, p_table: '', p_items: [{ id: paneerId, qty: 1 }] }), 'no_table'],
    [await rpc('place_order', { p_slug: slug, p_table: '3', p_items: [{ id: paneerId, qty: 99 }] }), 'bad_qty'],
    [await rpc('place_order', { p_slug: slug, p_table: '3', p_items: [{ id: 'made-up', qty: 1 }] }), 'unknown_item'],
  ]
  for (const [res, want] of checks) if (res.ok || res.body?.message !== want) fail(`expected ${want}, got ${JSON.stringify(res.body)}`)
  const anonRead = await fetch(`${SUPABASE_URL}/rest/v1/orders?select=*`, { headers: { apikey: SUPABASE_KEY } })
  if (anonRead.ok && (await anonRead.json()).length) fail('anyone can read orders')
  const menuOnly = await ctx.newPage()
  await menuOnly.goto(`${base}/?r=${slug}`)
  await menuOnly.getByTestId('guest-menu').waitFor({ timeout: 20000 })
  if (await menuOnly.getByTestId('add-to-order').count()) fail('Add buttons on the menu QR without a table')

  if (errors.length) fail(`page errors: ${errors.join(' | ')}`)
  if (!process.exitCode) console.log(`Dashboard test passed: sign-in, restaurant, dish with photo + 3D, Excel upload, rate + sold out, moving photo + small copy, logo, publish ${publishMs} ms, QR codes, guest sees the live menu, guest orders, kitchen accepts, guest sees status, cheating blocked`)
} catch (err) {
  fail(err.stack ?? String(err))
} finally {
  await browser.close()
  await cleanup()
  server.close()
}
