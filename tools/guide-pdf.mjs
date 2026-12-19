// Renders docs/owner-guide/owner-guide.html to docs/Owner-Guide.pdf (A4) with Chromium.
// Usage: node tools/guide-pdf.mjs
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH ?? 'playwright')

const root = join(import.meta.dirname, '..')
const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(pathToFileURL(join(root, 'docs/owner-guide/owner-guide.html')).href, { waitUntil: 'load' })
// Keep every heading on the same page as what follows it
await page.evaluate(() => {
  for (const h of document.querySelectorAll('h2, h3')) {
    const next = h.nextElementSibling
    if (!next) continue
    const keep = document.createElement('div')
    keep.style.breakInside = 'avoid'
    h.before(keep)
    keep.append(h, next)
  }
})
await page.pdf({
  path: join(root, 'docs/Owner-Guide.pdf'),
  format: 'A4',
  printBackground: true,
  preferCSSPageSize: true,
  displayHeaderFooter: true,
  headerTemplate: '<span></span>',
  footerTemplate: '<div style="width:100%;font-size:8px;color:#8a8070;padding:0 15mm;display:flex;justify-content:space-between"><span>Tablet Menu — Owner Guide</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
})
console.log('docs/Owner-Guide.pdf written')
await browser.close()
