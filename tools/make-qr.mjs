// QR codes for a restaurant's tables: one PNG per table and an A4 PDF of table cards to print.
// (The dashboard will do the same in Phase 2.)
// Usage: node tools/make-qr.mjs <siteUrl> <slug> <tables> <outDir> ["Restaurant name"]
//   e.g. node tools/make-qr.mjs https://ankishaskills-code.github.io/offline-menu/ demo 6 docs/qr/demo "The Saffron Table"
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import QRCode from 'qrcode'

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')
const [site, slug, count = '6', outDir = `docs/qr/${slug}`, name = 'Our menu'] = process.argv.slice(2)
if (!site || !slug) throw new Error('usage: make-qr.mjs <siteUrl> <slug> <tables> <outDir> [name]')
mkdirSync(outDir, { recursive: true })

const link = (table) => {
  const u = new URL(site)
  u.searchParams.set('r', slug)
  u.searchParams.set('t', String(table))
  return u.href
}
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

const cards = []
for (let t = 1; t <= Number(count); t++) {
  const url = link(t)
  writeFileSync(join(outDir, `table-${t}.png`), await QRCode.toBuffer(url, { width: 900, margin: 2, errorCorrectionLevel: 'M' }))
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#17130f', light: '#ffffff' } })
  cards.push(`<div class="card"><p class="name">${esc(name)}</p><p class="cta">Scan for our <b>3D menu</b><br><span>3D मेन्यू के लिए स्कैन करें</span></p><div class="qr">${svg}</div><p class="table">Table ${t}</p><p class="hint">Open your phone camera · no app needed</p></div>`)
}

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: A4; margin: 10mm }
body { margin: 0; font-family: 'Noto Sans Devanagari', 'Inter', system-ui, sans-serif; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; }
.card { break-inside: avoid; border: 1.5px dashed #b9a98f; border-radius: 6mm; padding: 6mm; text-align: center; height: 84mm; box-sizing: border-box; background: #fbf8f2; }
.name { margin: 0; font-size: 15pt; font-weight: 700; color: #8a6d3b; }
.cta { margin: 2mm 0; font-size: 11pt; color: #222; line-height: 1.3 } .cta span { font-size: 9pt; color: #555 }
.qr svg { width: 42mm; height: 42mm; }
.table { margin: 1mm 0 0; font-size: 16pt; font-weight: 800; color: #17130f; }
.hint { margin: 1mm 0 0; font-size: 7.5pt; color: #777; }
</style></head><body><div class="grid">${cards.join('')}</div></body></html>`

const browser = await chromium.launch()
const page = await browser.newPage()
await page.setContent(html, { waitUntil: 'load' })
await page.pdf({ path: join(outDir, 'table-cards.pdf'), format: 'A4', printBackground: true })
await browser.close()
console.log(`${count} QR codes + table-cards.pdf in ${outDir}\nTable 1: ${link(1)}`)
