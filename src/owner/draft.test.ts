import { describe, expect, it } from 'vitest'
import { GuestFileSchema, toGuestMenu } from '../guest/guestFile'
import { draftSig, emptyDraft, hasUnpublished, importRows, orderList, menuToCsv, newCategory, newItem, parseCsv, publishProblems, spinKey, staleSpins, toPublishedFile, TEMPLATE_CSV } from './draft'

describe('owner draft', () => {
  it('imports the template: categories, prices, Hindi names', () => {
    const r = importRows(emptyDraft('X').menu, parseCsv(TEMPLATE_CSV))
    expect(r.problems).toEqual([])
    expect(r.added).toBe(4)
    expect(r.newCategories).toBe(3)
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

  it('writes the price list orders are checked against, without hidden dishes', () => {
    const d = emptyDraft('X')
    const c = newCategory('Mains')
    const off = { ...newCategory('Old'), isActive: false }
    const a = { ...newItem(c.id, 'Dal'), priceMinor: 25000 }
    const b = { ...newItem(c.id, 'Rice'), priceMinor: 9000, isAvailable: false }
    const hidden = { ...newItem(c.id, 'Hidden'), isActive: false }
    const old = newItem(off.id, 'Old dish')
    d.menu.categories.push(c, off)
    d.menu.items.push(a, b, hidden, old)
    expect(orderList(d)).toEqual({ ordering: false, items: { [a.id]: { n: 'Dal', p: 25000, a: true }, [b.id]: { n: 'Rice', p: 9000, a: false } } })
    d.settings.ordering = true
    expect(orderList(d).ordering).toBe(true)
    expect(GuestFileSchema.parse(toPublishedFile(d)).settings.ordering).toBe(true)
    expect(toGuestMenu(GuestFileSchema.parse(toPublishedFile(d)), 'https://x/menu.json').settings['ordering.enabled']).toBe(true)
  })
})
