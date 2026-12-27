// Restaurant dashboard, end to end against the real cloud project (Supabase):
// sign in → create a restaurant → category + dish with photo and 3D model → Excel/CSV upload →
// quick price and "sold out" changes → dish with varieties → logo → Publish (turning 3D picture made in the browser) →
// QR codes → the guest's phone shows the published menu. Everything it made is deleted at the end.
// Needs a confirmed test owner account:
//   E2E_OWNER_PASSWORD=… E2E_ADMIN_PASSWORD=… NODE_USE_ENV_PROXY=1 node e2e/owner.mjs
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
// The 3D add-on is switched on by the platform admin (test admin account)
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'e2e-admin@menu3d.test'
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD
if (!ADMIN_PASSWORD) throw new Error('Set E2E_ADMIN_PASSWORD')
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
  page.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errors.push(`CSP blocked: ${m.text()}`))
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

  // 2b. 3D is an add-on: the platform admin switches it on for this restaurant
  {
    const admin = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } })
    const { error: e1 } = await admin.auth.signInWithPassword({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD })
    if (e1) throw new Error(`admin sign-in: ${e1.message}`)
    const { data: rows } = await sb.from('restaurants').select('id').eq('slug', slug).single()
    const { error: e2 } = await admin.rpc('admin_update_restaurant', { p_restaurant: rows.id, p_patch: { allow_3d: true } })
    if (e2) throw new Error(`3D add-on: ${e2.message}`)
    await page.reload()
    await tid('menu-empty').waitFor({ timeout: 15000 })
  }

  // 3. Category + dish with photo and 3D model
  await tid('add-first-category').click()
  await tid('cat-name').fill('Starters')
  if ((await tid('cat-name-hi').inputValue()) !== 'स्टार्टर्स') fail(`category Hindi name not written: ${await tid('cat-name-hi').inputValue()}`)
  await tid('cat-save').click()
  await tid('add-item').click()
  await tid('item-form-name').fill('Paneer Tikka')
  // The Hindi name is written as the owner types
  if ((await tid('item-form-name-hi').inputValue()) !== 'पनीर टिक्का') fail(`dish Hindi name not written: ${await tid('item-form-name-hi').inputValue()}`)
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

  // 5c. One dish, four varieties (each with its own price, Hindi name and veg / non-veg)
  await tid('add-item').first().click()
  await tid('item-form-name').fill('Chowmein')
  if (!(await tid('item-form-price').count())) fail('a new dish should start with one price box')
  await tid('price-mode').getByText('Varieties / sizes').click() // two empty varieties, no dish price
  if (await tid('item-form-price').count()) fail('dish price box should hide when the dish has varieties')
  await tid('variant-add').click()
  await tid('variant-add').click()
  const opts = [['Veg', '120', 'वेज', 'veg'], ['Paneer', '150', 'पनीर', 'veg'], ['Egg', '140', 'अंडा', 'egg'], ['Chicken', '170', 'चिकन', 'non_veg']]
  for (const [k, [n, p, hi, diet]] of opts.entries()) {
    const row = tid('variant-row').nth(k)
    await row.getByTestId('variant-name').fill(n)
    await row.getByTestId('variant-price-input').fill(p)
    await row.getByPlaceholder('हिंदी नाम (optional)').fill(hi)
    await row.getByTestId(`variant-diet-${diet}`).click()
  }
  await tid('variant-row').nth(3).getByTestId('variant-available').click() // Chicken sold out
  await tid('price-mode').scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(outDir, 'dish-varieties-form.png') })
  await tid('item-form-save').click()
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="item-row"]').length === 3)
  const listed = await tid('item-variants').textContent()
  if (!/4 options · Veg, Paneer, Egg, Chicken/.test(listed)) fail(`dish list shows "${listed}"`)
  if ((await tid('item-price-from').textContent()).trim() !== 'from ₹120') fail('list should show the lowest variety price')

  // 5d. Offers (optional): one on now for every day, one only tomorrow shown as a teaser today
  const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  const todayIndia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(new Date()))
  const tomorrow = (todayIndia + 1) % 7
  await tid('tab-offers').click()
  await tid('offers-empty').waitFor()
  await tid('offer-new').click()
  await tid('offer-label').fill('Chef Special')
  if (!(await tid('offer-label-hi').inputValue())) fail('offer Hindi name not written')
  await tid('offer-pick').filter({ hasText: 'Paneer Tikka' }).click()
  await tid('offer-value').fill('249')
  await tid('offer-save').click()
  await tid('offer-new').click()
  await tid('offer-label').fill('Weekend Deal')
  await tid('offer-pick').filter({ hasText: 'Chowmein · Veg' }).click()
  await tid('offer-value').fill('99')
  await tid(`offer-day-${tomorrow}`).click()
  await tid('offer-teaser').click()
  await tid('offer-save').click()
  const statuses = await tid('offer-status').allInnerTexts()
  if (statuses.join() !== 'On now,Scheduled') fail(`offer statuses: ${statuses}`)
  await page.screenshot({ path: join(outDir, 'offers-tab.png') })
  await tid('tab-menu').click()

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
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="item-row"]').length === 3, null, { timeout: 15000 })

  // 11. A guest scans the QR code
  const guest = await ctx.newPage()
  guest.on('pageerror', (e) => errors.push(`guest: ${e.message}`))
  guest.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errors.push(`guest: CSP blocked: ${m.text()}`))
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

  const flatText = (t) => t.replace(/\s+/g, ' ').trim()
  // 11a. Offers: "Today's offers" strip, crossed-out price and badge; tomorrow's offer as a teaser
  await guest.getByTestId('today-offers').waitFor()
  const strip = flatText(await guest.getByTestId('offer-chip').first().innerText())
  if (!/Chef Special.*Paneer Tikka.*₹299 ₹249/i.test(strip)) fail(`today's offers strip: "${strip}"`)
  const paneerCard = guest.getByTestId('item-card').filter({ hasText: 'Paneer Tikka' })
  if ((await paneerCard.getByTestId('card-was').innerText()) !== '₹299') fail('crossed-out normal price missing')
  if (!(await paneerCard.getByTestId('offer-badge').innerText()).includes('Chef Special')) fail('offer badge missing')
  const teaser = await guest.getByTestId('item-card').filter({ hasText: 'Chowmein' }).getByTestId('offer-teaser').innerText()
  if (!flatText(teaser).includes(`Every ${DAY_NAMES[tomorrow]}: Veg ₹99`)) fail(`teaser: "${teaser}"`)
  await guest.screenshot({ path: join(outDir, 'guest-offers.png') })

  // 11b. Varieties on the guest's phone: "from ₹120 · 4 options", then the list on the dish page
  const flat = (t) => t.replace(/\s+/g, ' ').trim()
  const chowCard = guest.getByTestId('item-card').filter({ hasText: /Chowmein|चाउमीन/ })
  const cardText = flat(await chowCard.getByTestId('card-price').innerText())
  if (!/from ₹120 · 4 options/.test(cardText)) fail(`variety card price: "${cardText}"`)
  await chowCard.click()
  await guest.getByTestId('variants').waitFor()
  const rowsText = (await guest.getByTestId('variant').allInnerTexts()).map(flat)
  if (rowsText.length !== 4 || rowsText[0] !== 'Veg ₹120' || rowsText[3] !== 'Chicken Not available today ₹170') fail(`variety rows: ${JSON.stringify(rowsText)}`)
  await guest.screenshot({ path: join(outDir, 'guest-varieties.png') })
  // In Hindi the options are in Hindi too
  await guest.goBack()
  await guest.getByTestId('lang-hi').click()
  const hiCard = flat(await chowCard.getByTestId('card-price').innerText())
  if (!/₹120 से शुरू · 4 विकल्प/.test(hiCard)) fail(`Hindi "from" price: "${hiCard}"`)
  await chowCard.click()
  const hiRows = (await guest.getByTestId('variant').allInnerTexts()).join(' ')
  if (!hiRows.includes('पनीर') || !hiRows.includes('चिकन')) fail(`Hindi variety names: ${hiRows}`)
  if (!(await guest.getByTestId('detail-name').innerText()).includes('चाउमीन')) fail('dish name should be in Hindi (written automatically)')
  await guest.screenshot({ path: join(outDir, 'guest-varieties-hi.png') })
  await guest.goBack()
  await guest.getByTestId('lang-en').click()
  // Veg filter: the dish stays, only its veg options show
  await guest.getByTestId('filter-veg').click()
  const vegCard = flat(await chowCard.getByTestId('card-price').innerText())
  if (!/from ₹120 · 2 options/.test(vegCard)) fail(`Veg filter card: "${vegCard}"`)
  await chowCard.click()
  if ((await guest.getByTestId('variant').count()) !== 2) fail('Veg filter should show only Veg and Paneer')

  if (errors.length) fail(`page errors: ${errors.join(' | ')}`)
  if (!process.exitCode) console.log(`Dashboard test passed: sign-in, restaurant, dish with photo + 3D, Excel upload, rate + sold out, moving photo + small copy, dish with 4 varieties (list, guest card, Hindi, Veg filter), offers (today + teaser), logo, publish ${publishMs} ms, QR codes, guest sees the live menu`)
} catch (err) {
  fail(err.stack ?? String(err))
} finally {
  await browser.close()
  await cleanup()
  server.close()
}
