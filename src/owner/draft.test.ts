import { describe, expect, it } from 'vitest'
import { GuestFileSchema, toGuestMenu } from '../guest/guestFile'
import { countMissingHindi, draftSig, emptyDraft, fillMissingHindi, hasUnpublished, importRows, menuToCsv, newCategory, newItem, parseCsv, publishProblems, spinKey, staleSpins, toPublishedFile, TEMPLATE_CSV } from './draft'

describe('owner draft', () => {
  it('imports the template: categories, prices, Hindi names', () => {
    const r = importRows(emptyDraft('X').menu, parseCsv(TEMPLATE_CSV))
    expect(r.problems).toEqual([])
    expect(r.added).toBe(5)
    expect(r.newCategories).toBe(4)
    const dosa = r.menu.items.find((i) => i.name === 'Masala Dosa')!
    expect(dosa.priceMinor).toBe(16000)
    expect(dosa.description).toBe('Crisp dosa, potato masala, chutney')
    expect(dosa.i18n.hi?.name).toBe('मसाला डोसा')
    expect(r.menu.items.find((i) => i.name === 'Chicken 65')!.diet).toBe('non_veg')
  })

  it('uploading again updates rates and keeps photos; bad rows are reported', () => {
    const first = importRows(emptyDraft('X').menu, parseCsv(TEMPLATE_CSV)).menu
    first.items[0].images = ['https://x/p.webp']
    const again = importRows(first, [['Dish', 'Rate', 'Veg/Non-veg'], ['paneer tikka', '₹ 1,050.50', ''], ['Samosa', 'twenty', 'veg'], ['Lassi', 60, 'purple']])
    expect(again.updated).toBe(1)
    expect(again.added).toBe(0)
    expect(again.problems).toHaveLength(2)
    expect(again.menu.items[0].priceMinor).toBe(105050)
    expect(again.menu.items[0].diet).toBe('veg')
    expect(again.menu.items[0].images).toEqual(['https://x/p.webp'])
  })

  it('rows with the same dish name and a Variety become one dish with options', () => {
    const r = importRows(emptyDraft('X').menu, parseCsv(TEMPLATE_CSV))
    const chow = r.menu.items.filter((i) => i.name === 'Chowmein')
    expect(chow).toHaveLength(1)
    const c = chow[0]
    expect(c.variants.map((v) => [v.name, v.priceMinor, v.diet, v.i18n.hi?.name])).toEqual([
      ['Veg', 12000, 'veg', 'वेज'],
      ['Paneer', 15000, 'veg', 'पनीर'],
      ['Egg', 14000, 'egg', 'अंडा'],
      ['Chicken', 17000, 'non_veg', 'चिकन'],
    ])
    // The dish itself: lowest price, non-veg because one option is
    expect(c.priceMinor).toBe(12000)
    expect(c.diet).toBe('non_veg')
    expect(c.description).toBe('Hakka noodles tossed in the wok')

    // Upload again: one variety's rate changes, one is sold out, a new one is added, a row without a variety is reported
    const again = importRows(r.menu, [
      ['Name', 'Variety', 'Price', 'Available'],
      ['chowmein', 'paneer', '160', 'Yes'],
      ['Chowmein', 'Chicken', '170', 'No'],
      ['Chowmein', 'Schezwan', '135', ''],
      ['Chowmein', '', '99', ''],
    ])
    expect(again.updated).toBe(1)
    expect(again.added).toBe(0)
    expect(again.problems).toEqual([expect.stringMatching(/Row 5.*Variety/)])
    const v = again.menu.items.find((i) => i.name === 'Chowmein')!.variants
    expect(v.map((x) => x.name)).toEqual(['Veg', 'Paneer', 'Egg', 'Chicken', 'Schezwan'])
    expect(v[1].priceMinor).toBe(16000)
    expect(v[3].isAvailable).toBe(false)
    // No Hindi in the sheet: written from the English name
    expect(v[4].i18n.hi?.name).toBe('शेज़वान')
  })

  it('CSV export gives one row per variety and reads back the same', () => {
    const first = importRows(emptyDraft('X').menu, parseCsv(TEMPLATE_CSV)).menu
    const csv = menuToCsv(first)
    expect(csv.split('\r\n').filter((l) => l.includes('Chowmein'))).toHaveLength(4)
    const back = importRows(emptyDraft('X').menu, parseCsv(csv))
    expect(back.problems).toEqual([])
    const strip = (m: typeof first) => m.items.map((i) => [i.name, i.priceMinor, i.diet, i.variants.map((v) => [v.name, v.priceMinor, v.diet, v.isAvailable, v.i18n.hi?.name])])
    expect(strip(back.menu)).toEqual(strip(first))
  })

  it('writes missing Hindi names on upload and with "Fill Hindi names", keeping the owner\'s own', () => {
    const r = importRows(emptyDraft('X').menu, [
      ['Category', 'Name', 'Variety', 'Price', 'Name (Hindi)'],
      ['Main Course', 'Dal Makhani', '', '220', ''],
      ['Main Course', 'Shahi Paneer', '', '260', 'शाही पनीर स्पेशल'],
      ['Chinese', 'Chowmein', 'Half', '80', ''],
    ])
    const m = r.menu
    expect(m.categories.map((c) => c.i18n.hi?.name)).toEqual(['मेन कोर्स', 'चाइनीज़'])
    expect(m.items.map((i) => i.i18n.hi?.name)).toEqual(['दाल मखनी', 'शाही पनीर स्पेशल', 'चाउमीन'])
    expect(m.items[2].variants[0].i18n.hi?.name).toBe('हाफ')

    const d = emptyDraft('X').menu
    const c = newCategory('Desserts')
    const a = newItem(c.id, 'Gulab Jamun')
    const b = { ...newItem(c.id, 'Rasmalai'), i18n: { hi: { name: 'मेरी रसमलाई' } } }
    d.categories.push(c)
    d.items.push(a, b)
    expect(countMissingHindi(d)).toBe(2)
    fillMissingHindi(d)
    expect(countMissingHindi(d)).toBe(0)
    expect([d.categories[0].i18n.hi?.name, d.items[0].i18n.hi?.name, d.items[1].i18n.hi?.name]).toEqual(['डेज़र्ट्स', 'गुलाब जामुन', 'मेरी रसमलाई'])
  })

  it('needs Name and Price columns', () => {
    expect(importRows(emptyDraft('X').menu, [['Foo', 'Bar'], ['a', 'b']]).problems[0]).toMatch(/Name.*Price/)
  })

  it('CSV export reads back the same and is safe to open in Excel', () => {
    const d = emptyDraft('X')
    const c = newCategory('Mains')
    const i = { ...newItem(c.id, '=HYPERLINK("x")'), priceMinor: 24950 }
    d.menu.categories.push(c)
    d.menu.items.push(i)
    const csv = menuToCsv(d.menu)
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    const back = importRows(emptyDraft('X').menu, parseCsv(csv))
    expect(back.menu.items[0].priceMinor).toBe(24950)
  })

  it('publishes a valid guest file with only up-to-date turning pictures', () => {
    const d = emptyDraft('X')
    expect(publishProblems(d)).not.toEqual([])
    const c = newCategory('Mains')
    const a = { ...newItem(c.id, 'A'), model: 'https://x/a.glb' }
    const b = { ...newItem(c.id, 'B'), model: 'https://x/b.glb' }
    d.menu.categories.push(c)
    d.menu.items.push(a, b)
    d.spins[a.id] = { url: 'https://x/a.webp', key: spinKey(a)! }
    d.spins[b.id] = { url: 'https://x/b-old.webp', key: 'old' }
    expect(staleSpins(d).map((i) => i.name)).toEqual(['B'])
    expect(publishProblems(d)).toEqual([])
    const file = GuestFileSchema.parse(toPublishedFile(d))
    expect(file.spins).toEqual({ [a.id]: 'https://x/a.webp' })
    expect(file.allergens.length).toBe(14)
  })

  it('publishes small card copies of photos, and the guest menu uses them', () => {
    const d = emptyDraft('X')
    const c = newCategory('Mains')
    const a = { ...newItem(c.id, 'A'), images: ['https://x/a.webp'], photoMotion: 'turn' as const }
    d.menu.categories.push(c)
    d.menu.items.push(a)
    d.thumbs = { 'https://x/a.webp': 'https://x/a-s.webp', 'https://x/old.webp': 'https://x/old-s.webp' }
    const file = toPublishedFile(d)
    expect(file.thumbs).toEqual({ 'https://x/a.webp': 'https://x/a-s.webp' })
    const g = toGuestMenu(file, 'https://x/menu.json')
    const item = g.menu.items[0]
    expect(item.photoMotion).toBe('turn')
    expect(g.menu.assets[g.menu.assets[item.thumbnailAssetId!].thumbAssetId!].relPath).toBe('https://x/a-s.webp')
  })

  it('knows when changes are not live yet', () => {
    const d = emptyDraft('X')
    expect(hasUnpublished(d)).toBe(true)
    d.publishedSig = draftSig(d)
    expect(hasUnpublished(d)).toBe(false)
    d.menu.restaurant.tagline = 'New'
    expect(hasUnpublished(d)).toBe(true)
  })
})
