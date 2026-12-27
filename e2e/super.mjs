// Super Admin, end to end against the real cloud project (Supabase):
// an owner makes a restaurant on the free trial (3D locked) → the platform admin sets UPI details,
// records a Pro payment (paid until +1 month, 3D on), pauses the menu (guests can't see it, owner
// can't publish) and resumes it → the owner sees the plan, the payment and a UPI QR to pay →
// the payment is deleted again → owners cannot use any admin function.
// Needs the test owner and the test admin account:
//   E2E_OWNER_PASSWORD=… E2E_ADMIN_PASSWORD=… NODE_USE_ENV_PROXY=1 node e2e/super.mjs
// (build first: npm run guest:build). Everything it made is deleted, settings are put back.
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { createClient } from '@supabase/supabase-js'
const { chromium, devices } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')

const OWNER_EMAIL = process.env.E2E_OWNER_EMAIL ?? 'e2e-owner@menu3d.test'
const OWNER_PASSWORD = process.env.E2E_OWNER_PASSWORD
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? 'e2e-admin@menu3d.test'
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD
if (!OWNER_PASSWORD || !ADMIN_PASSWORD) throw new Error('Set E2E_OWNER_PASSWORD and E2E_ADMIN_PASSWORD')
const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'https://ldzwggxrpjraiovwupgf.supabase.co'
const SUPABASE_KEY = process.env.VITE_SUPABASE_KEY ?? 'sb_publishable_9BRhT8thqr5VcXWJKFj1pw__sunF2z4'

const root = join(import.meta.dirname, '..')
const dist = join(root, 'dist-guest')
const outDir = join(import.meta.dirname, 'out', 'super')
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

async function client(email, password) {
  const c = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } })
  const { error } = await c.auth.signInWithPassword({ email, password })
  if (error) throw new Error(`${email} sign-in: ${error.message}`)
  return c
}
const owner = await client(OWNER_EMAIL, OWNER_PASSWORD)
const admin = await client(ADMIN_EMAIL, ADMIN_PASSWORD)

async function removeFolder(prefix) {
  for (const c of [owner, admin]) {
    const { data } = await c.storage.from('menu').list(prefix, { limit: 1000 })
    for (const f of data ?? []) {
      if (f.id === null) await removeFolder(`${prefix}/${f.name}`)
      else await c.storage.from('menu').remove([`${prefix}/${f.name}`])
    }
  }
}
async function cleanup() {
  const { data } = await owner.from('restaurants').select('id, slug').eq('owner_id', (await owner.auth.getUser()).data.user.id)
  for (const r of data ?? []) {
    await removeFolder(`r/${r.id}`)
    await removeFolder(`published/${r.slug}`)
    await removeFolder(`paused/${r.slug}`)
    await owner.from('restaurants').delete().eq('id', r.id)
  }
}
await cleanup()
// The real payment details, put back at the end
const { data: savedSettings } = await admin.from('platform_settings').select('upi_id, payee_name, whatsapp').eq('id', 1).single()

const slug = `e2e-sa-${Date.now().toString(36)}`
const browser = await chromium.launch()
const errors = []
try {
  /* ---- Owner (phone): a new restaurant on the free trial ---- */
  const octx = await browser.newContext({ ...devices['Pixel 7'], locale: 'en-IN' })
  const op = await octx.newPage()
  op.on('pageerror', (e) => errors.push(`owner: ${e.message}`))
  op.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errors.push(`owner: CSP blocked: ${m.text()}`))
  const o = (id) => op.getByTestId(id)
  await op.goto(`${base}/admin/`)
  await o('login-email').fill(OWNER_EMAIL)
  await o('login-password').fill(OWNER_PASSWORD)
  await o('login-submit').click()
  await o('new-name').fill('E2E Super Dhaba')
  await o('new-slug').fill(slug)
  await op.waitForFunction(() => !document.querySelector('[data-testid="new-create"]').disabled, null, { timeout: 15000 })
  await o('new-create').click()
  await o('menu-empty').waitFor({ timeout: 15000 })
  if (await o('open-super').count()) fail('an owner sees the Super Admin button')
  await o('add-first-category').click()
  await o('cat-name').fill('Mains')
  await o('cat-save').click()
  await o('add-item').click()
  await o('item-form-name').fill('Dal Makhani')
  await o('item-form-price').fill('220')
  await o('3d-locked').waitFor({ timeout: 5000 }) // trial: 3D is a paid add-on
  await o('item-form-save').click()
  await op.waitForFunction(() => document.querySelector('[data-testid="save-state"]')?.textContent?.startsWith('All changes saved'), null, { timeout: 15000 })
  await o('publish').click()
  await op.getByText('Live! Guests now see this menu.').waitFor({ timeout: 60000 })
  await o('tab-account').click()
  if ((await o('plan-state').getAttribute('data-state')) !== 'trial') fail('new restaurant is not on the trial')
  const { data: rest } = await owner.from('restaurants').select('id').eq('slug', slug).single()

  // The cloud refuses a 3D file without the add-on, and every admin function for an owner
  {
    const { error } = await owner.storage.from('menu').upload(`r/${rest.id}/models/x.glb`, new Blob([new Uint8Array([103, 108, 84, 70])]), { contentType: 'model/gltf-binary' })
    if (!error) fail('owner could upload a 3D model without the add-on')
    for (const [fn, args] of [
      ['admin_restaurants', {}],
      ['admin_record_payment', { p_restaurant: rest.id, p_plan: 'pro', p_amount: 100, p_method: 'upi' }],
      ['admin_update_restaurant', { p_restaurant: rest.id, p_patch: { allow_3d: true } }],
    ]) {
      const { error: e } = await owner.rpc(fn, args)
      if (!e || !/not_admin/.test(e.message)) fail(`owner could call ${fn}: ${e?.message}`)
    }
    const { data: plansUpd } = await owner.from('plans').update({ price_minor: 1 }).eq('id', 'basic').select()
    if (plansUpd?.length) fail('owner could change a plan price')
    const { error: setErr, data: setUpd } = await owner.from('platform_settings').update({ upi_id: 'hacker@upi' }).eq('id', 1).select()
    if (!setErr && setUpd?.length) fail('owner could change the UPI ID')
    const { data: others } = await owner.from('restaurants').select('id')
    if (others.length !== 1) fail(`owner sees ${others.length} restaurants`)
    const { error: rawUpd } = await owner.from('restaurants').update({ paid_until: '2099-01-01' }).eq('id', rest.id)
    if (!rawUpd) fail('owner could set their own paid-until date')
  }

  /* ---- Platform admin (laptop) ---- */
  const actx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-IN' })
  const ap = await actx.newPage()
  ap.on('pageerror', (e) => errors.push(`admin: ${e.message}`))
  ap.on('console', (m) => /Content Security Policy|Refused to/i.test(m.text()) && errors.push(`admin: CSP blocked: ${m.text()}`))
  const a = (id) => ap.getByTestId(id)
  await ap.goto(`${base}/admin/`)
  await a('login-email').fill(ADMIN_EMAIL)
  await a('login-password').fill(ADMIN_PASSWORD)
  await a('login-submit').click()
  await a('super-admin').waitFor({ timeout: 15000 })

  // UPI details for owners
  await a('super-tab-plans').click()
  await ap.waitForFunction(() => document.querySelectorAll('[data-testid="plan-row"]').length >= 3)
  await a('set-upi').fill('menu3d-test@okaxis')
  await a('set-payee').fill('Menu3D Test')
  await a('set-whatsapp').fill('98765 43210')
  await a('set-save').click()
  await a('super-toast').waitFor()

  // The new restaurant: trial, 3D off
  await a('super-tab-restaurants').click()
  const row = ap.locator(`[data-testid="super-row"][data-slug="${slug}"]`)
  await row.waitFor({ timeout: 15000 })
  if ((await row.getByTestId('super-state').getAttribute('data-state')) !== 'trial') fail('admin: restaurant not on trial')
  if (!(await row.innerText()).includes(OWNER_EMAIL)) fail('admin: owner email missing')
  if ((await row.getByTestId('toggle-3d').getAttribute('data-on')) !== 'no') fail('admin: 3D should be off')

  // Record a Pro payment: paid for a month, 3D turns on
  await row.getByTestId('record-payment').click()
  await a('pay-plan').selectOption('pro')
  if ((await a('pay-amount').inputValue()) !== '499') fail(`prefilled amount: ${await a('pay-amount').inputValue()}`)
  await a('pay-ref').fill('UPI-E2E-123')
  await a('pay-save').click()
  await ap.waitForFunction((s) => document.querySelector(`[data-testid="super-row"][data-slug="${s}"] [data-testid="super-state"]`)?.getAttribute('data-state') === 'paid', slug, { timeout: 15000 })
  if ((await row.getByTestId('toggle-3d').getAttribute('data-on')) !== 'yes') fail('Pro payment did not turn 3D on')
  const until = await row.getByTestId('super-until').innerText()
  if (!/Pro with 3D · until .*\((30|31|28|29) d\)/.test(until)) fail(`paid period: ${until}`)
  await ap.screenshot({ path: join(outDir, 'super-restaurants.png') })

  // Pause: guests can't see the menu, the owner can't publish
  const guest = await browser.newPage()
  await guest.goto(`${base}/?r=${slug}&t=1`)
  await guest.getByTestId('guest-menu').waitFor({ timeout: 20000 })
  await row.getByTestId('pause').click()
  await a('pause-reason').fill('Test pause')
  await a('pause-confirm').click()
  await ap.waitForFunction((s) => document.querySelector(`[data-testid="super-row"][data-slug="${s}"] [data-testid="super-state"]`)?.getAttribute('data-state') === 'paused', slug, { timeout: 15000 })
  await guest.reload()
  await guest.getByTestId('guest-error').waitFor({ timeout: 20000 })
  const { error: pubErr } = await owner.storage.from('menu').upload(`published/${slug}/menu.json`, new Blob(['{}']), { contentType: 'application/json', upsert: true })
  if (!pubErr) fail('a paused owner could still publish')
  await op.reload()
  await o('plan-banner').waitFor({ timeout: 15000 })
  if (!(await o('plan-banner').innerText()).includes('paused')) fail('owner does not see the pause')

  // Resume: the same menu is back without publishing again
  await row.getByTestId('resume').click()
  await ap.waitForFunction((s) => document.querySelector(`[data-testid="super-row"][data-slug="${s}"] [data-testid="super-state"]`)?.getAttribute('data-state') === 'paid', slug, { timeout: 15000 })
  await guest.reload()
  await guest.getByTestId('guest-menu').waitFor({ timeout: 20000 })
  if (!(await guest.locator('body').innerText()).includes('Dal Makhani')) fail('menu after resume')

  // Payments tab: income this month
  await a('super-tab-payments').click()
  await a('income-month').first().waitFor()
  if (!(await a('income-month').first().innerText()).includes('₹499')) fail(`income: ${await a('income-month').first().innerText()}`)

  /* ---- Owner sees the plan, the payment and how to pay ---- */
  await op.reload()
  await o('tab-account').click()
  await op.locator('[data-testid="plan-state"][data-state="paid"]').waitFor({ timeout: 15000 })
  await o('payment-row').waitFor()
  if (!(await o('payment-row').innerText()).includes('₹499')) fail('owner payment row')
  await o('plan-option').first().click()
  await o('upi-qr').locator('svg').waitFor({ timeout: 5000 })
  if ((await o('upi-id').innerText()) !== 'menu3d-test@okaxis') fail('owner UPI ID')
  const wa = await o('whatsapp-link').getAttribute('href')
  if (!wa.startsWith('https://wa.me/919876543210?text=')) fail(`WhatsApp link: ${wa}`)
  await op.screenshot({ path: join(outDir, 'owner-account.png'), fullPage: true })
  await o('tab-menu').click()
  await o('item-name').first().click()
  if (await o('3d-locked').count()) fail('3D still locked after the Pro payment')
  await o('show-3d').waitFor()

  /* ---- A payment entered by mistake is deleted: back to the trial ---- */
  await a('payment-delete').first().click()
  await a('confirm-ok').click()
  await a('super-toast').waitFor()
  const { data: after } = await admin.from('restaurants').select('plan, paid_until').eq('id', rest.id).single()
  if (after.plan !== 'trial' || after.paid_until !== null) fail(`after deleting the payment: ${JSON.stringify(after)}`)

  if (errors.length) fail(`page errors: ${errors.join(' | ')}`)
  if (!process.exitCode) console.log('Super Admin test passed: trial + 3D locked, owners blocked from admin functions, UPI details, Pro payment (paid + 3D), pause hides menu and stops publishing, resume, income, owner sees plan + payment + UPI QR + WhatsApp, payment undo')
} catch (err) {
  fail(err.stack ?? String(err))
} finally {
  await browser.close()
  await cleanup()
  if (savedSettings) await admin.from('platform_settings').update(savedSettings).eq('id', 1)
  server.close()
}
