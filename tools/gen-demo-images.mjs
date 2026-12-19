// Generates the demo menu's food illustrations (SVG) into public/demo/images.
// Real restaurants replace these with their own photos from Admin.
// Usage: node tools/gen-demo-images.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const out = join(import.meta.dirname, '..', 'public', 'demo', 'images')
mkdirSync(out, { recursive: true })

// slug: [base, mid, highlight, garnish, style]
const dishes = {
  'paneer-tikka': ['#c2571a', '#e8a33d', '#fff1cf', '#3f8f3a', 'cubes'],
  'hara-bhara': ['#3e6b2a', '#6f9a3b', '#c9e08a', '#f2c14e', 'patties'],
  'chicken-tikka': ['#a63a17', '#d46a2c', '#f5b66b', '#4d8b31', 'cubes'],
  'tandoori-prawns': ['#c2451a', '#f08a3c', '#ffd6a5', '#4d8b31', 'prawns'],
  'masala-dosa': ['#b5701f', '#e6a845', '#f7d27a', '#3f8f3a', 'dosa'],
  'butter-chicken': ['#b5461d', '#e07b39', '#fbe0c0', '#3f8f3a', 'curry'],
  'dal-makhani': ['#4a2314', '#7a3e22', '#f3e3cf', '#3f8f3a', 'curry'],
  'palak-paneer': ['#2f5a1e', '#4f8a2d', '#fbf3df', '#e9e1c8', 'curry'],
  'rogan-josh': ['#7a1a0e', '#b0321a', '#e98a5a', '#3f8f3a', 'curry'],
  'butter-naan': ['#d9a65c', '#f2d29b', '#fff3da', '#8a5a2b', 'naan'],
  'garlic-naan': ['#d4a25a', '#f0cf96', '#fff3da', '#3f8f3a', 'naan'],
  laccha: ['#b97a35', '#e0ad69', '#f7dcae', '#8a5a2b', 'spiral'],
  'chicken-biryani': ['#d9922f', '#f2c46d', '#fff4dc', '#3f8f3a', 'rice'],
  'veg-biryani': ['#e0a540', '#f5d27f', '#fff6e2', '#e2553f', 'rice'],
  'jeera-rice': ['#efe3c4', '#f8f0dc', '#ffffff', '#6b4a2b', 'rice'],
  'gulab-jamun': ['#5a1f0e', '#8f3515', '#d9783f', '#9fbf5a', 'balls'],
  rasmalai: ['#f3d9a0', '#fbecc8', '#fff9ea', '#8fb04a', 'discs'],
  kulfi: ['#f1d3a1', '#f9e6c3', '#f38fa9', '#7da84a', 'kulfi'],
  'mango-lassi': ['#f2a516', '#ffc94a', '#fff0b8', '#e2553f', 'glass'],
  'masala-chai': ['#8a5a32', '#b98557', '#e9cfae', '#f4efe6', 'cup'],
  'lime-soda': ['#d8eebd', '#eef8df', '#ffffff', '#6aa832', 'glass'],
}

function rng(seed) {
  let s = [...seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

function food(style, [base, mid, hi, garnish], r) {
  const g = []
  const scatter = (n, rad, fn) => {
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2
      const d = Math.sqrt(r()) * rad
      g.push(fn(400 + Math.cos(a) * d, 400 + Math.sin(a) * d, i))
    }
  }
  const garnishLeaves = (n, rad) =>
    scatter(n, rad, (x, y) => `<ellipse cx="${x}" cy="${y}" rx="9" ry="4.5" fill="${garnish}" transform="rotate(${r() * 180} ${x} ${y})" opacity=".95"/>`)
  switch (style) {
    case 'curry':
      g.push(`<circle cx="400" cy="400" r="215" fill="url(#bowl)"/>`, `<circle cx="400" cy="400" r="182" fill="${base}"/>`, `<circle cx="400" cy="400" r="182" fill="url(#gloss)"/>`)
      scatter(9, 120, (x, y) => `<circle cx="${x}" cy="${y}" r="${18 + r() * 14}" fill="${mid}"/>`)
      g.push(`<path d="M300 380 q60 -40 120 0 t110 10" stroke="${hi}" stroke-width="10" fill="none" stroke-linecap="round" opacity=".85"/>`)
      garnishLeaves(14, 150)
      break
    case 'cubes':
    case 'prawns':
      scatter(9, 140, (x, y) =>
        style === 'cubes'
          ? `<rect x="${x - 30}" y="${y - 30}" width="60" height="60" rx="12" fill="${mid}" stroke="${base}" stroke-width="8" transform="rotate(${r() * 90} ${x} ${y})"/>`
          : `<path d="M${x - 40} ${y} a40 40 0 1 1 40 40" stroke="${mid}" stroke-width="26" fill="none" stroke-linecap="round" transform="rotate(${r() * 360} ${x} ${y})"/>`,
      )
      scatter(10, 150, (x, y) => `<circle cx="${x}" cy="${y}" r="5" fill="${base}" opacity=".7"/>`)
      g.push(`<circle cx="560" cy="300" r="38" fill="#f4f0e0"/><circle cx="560" cy="300" r="30" fill="#ffe680"/>`)
      garnishLeaves(12, 160)
      break
    case 'patties':
    case 'balls':
    case 'discs':
      scatter(style === 'patties' ? 6 : 4, 110, (x, y) =>
        `<circle cx="${x}" cy="${y}" r="${style === 'balls' ? 62 : 58}" fill="${base}"/><circle cx="${x - 12}" cy="${y - 14}" r="${style === 'balls' ? 40 : 30}" fill="${mid}" opacity=".9"/><circle cx="${x - 22}" cy="${y - 24}" r="10" fill="${hi}" opacity=".7"/>`,
      )
      if (style !== 'patties') g.unshift(`<circle cx="400" cy="400" r="200" fill="${style === 'discs' ? hi : '#e9b35b'}" opacity=".55"/>`)
      garnishLeaves(10, 160)
      break
    case 'naan':
    case 'spiral':
      g.push(`<path d="M220 420 C220 250 560 200 590 360 C620 520 260 600 220 420Z" fill="${mid}" stroke="${base}" stroke-width="10"/>`)
      if (style === 'spiral') for (let k = 1; k < 6; k++) g.push(`<circle cx="405" cy="400" r="${k * 28}" fill="none" stroke="${base}" stroke-width="6" opacity=".55"/>`)
      scatter(26, 150, (x, y) => `<ellipse cx="${x}" cy="${y}" rx="14" ry="9" fill="${garnish}" opacity=".55"/>`)
      break
    case 'dosa':
      // Long golden roll across the plate with sambar and chutney bowls behind
      g.push(`<circle cx="300" cy="250" r="62" fill="#c9ccd1"/><circle cx="300" cy="250" r="50" fill="#c25f1c"/>`)
      g.push(`<circle cx="430" cy="225" r="52" fill="#c9ccd1"/><circle cx="430" cy="225" r="41" fill="#f3efe2"/>`)
      g.push(`<circle cx="545" cy="255" r="46" fill="#c9ccd1"/><circle cx="545" cy="255" r="35" fill="#c7351c"/>`)
      g.push(`<g transform="rotate(-12 400 440)"><rect x="150" y="395" width="500" height="96" rx="48" fill="${base}"/><rect x="160" y="402" width="480" height="62" rx="31" fill="${mid}"/><rect x="190" y="410" width="420" height="18" rx="9" fill="${hi}" opacity=".7"/></g>`)
      scatter(40, 180, (x, y) => `<circle cx="${x}" cy="${y + 40}" r="${2 + r() * 4}" fill="#7a3f10" opacity=".35"/>`)
      g.push(`<circle cx="160" cy="470" r="34" fill="#f2c14e"/><circle cx="640" cy="365" r="30" fill="#f2c14e"/>`)
      garnishLeaves(8, 200)
      break
    case 'rice':
      g.push(`<circle cx="400" cy="400" r="200" fill="${mid}"/>`)
      scatter(260, 190, (x, y) => `<ellipse cx="${x}" cy="${y}" rx="11" ry="3.6" fill="${r() > 0.35 ? hi : base}" transform="rotate(${r() * 180} ${x} ${y})"/>`)
      garnishLeaves(16, 160)
      break
    case 'kulfi':
    case 'glass':
    case 'cup':
      g.push(`<circle cx="400" cy="400" r="190" fill="${base}" opacity=".95"/>`, `<circle cx="400" cy="400" r="150" fill="${mid}"/>`, `<circle cx="400" cy="400" r="150" fill="url(#gloss)"/>`)
      if (style === 'cup') g.push(`<path d="M590 380 a50 50 0 1 1 0 60" stroke="${base}" stroke-width="26" fill="none"/>`)
      if (style === 'glass') g.push(`<circle cx="470" cy="330" r="46" fill="${garnish}" opacity=".9"/><circle cx="470" cy="330" r="36" fill="${hi}" opacity=".6"/>`)
      if (style === 'kulfi') scatter(14, 110, (x, y) => `<rect x="${x}" y="${y}" width="40" height="7" rx="3" fill="${hi}" transform="rotate(${r() * 180} ${x} ${y})"/>`)
      garnishLeaves(6, 120)
      break
  }
  return g.join('')
}

for (const [slug, palette] of Object.entries(dishes)) {
  const r = rng(slug)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800">
<defs>
<radialGradient id="bg" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#3a2e24"/><stop offset="1" stop-color="#0f0c0a"/></radialGradient>
<radialGradient id="plate" cx="45%" cy="40%" r="60%"><stop offset="0" stop-color="#ffffff"/><stop offset=".8" stop-color="#ece7df"/><stop offset="1" stop-color="#c9c2b6"/></radialGradient>
<radialGradient id="bowl" cx="45%" cy="40%" r="60%"><stop offset="0" stop-color="#3b3b3b"/><stop offset="1" stop-color="#151515"/></radialGradient>
<radialGradient id="gloss" cx="38%" cy="32%" r="55%"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></radialGradient>
<filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#000" flood-opacity=".55"/></filter>
</defs>
<rect width="800" height="800" fill="url(#bg)"/>
<g filter="url(#sh)"><circle cx="400" cy="400" r="300" fill="url(#plate)"/></g>
<circle cx="400" cy="400" r="245" fill="none" stroke="#d9d2c5" stroke-width="3"/>
${food(palette[4], palette, r)}
</svg>`
  writeFileSync(join(out, `${slug}.svg`), svg)
}

writeFileSync(
  join(out, 'logo.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="200" height="200">
<circle cx="100" cy="100" r="94" fill="#1a1410" stroke="#c8a96a" stroke-width="6"/>
<g fill="#c8a96a">${Array.from({ length: 12 }, (_, i) => `<ellipse cx="100" cy="52" rx="9" ry="26" transform="rotate(${i * 30} 100 100)" opacity="${0.55 + (i % 2) * 0.45}"/>`).join('')}</g>
<circle cx="100" cy="100" r="20" fill="#e2553f"/>
</svg>`,
)
console.log(`Wrote ${Object.keys(dishes).length + 1} images to ${out}`)
