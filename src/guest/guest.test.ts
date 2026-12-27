import { describe, expect, it } from 'vitest'
import { DEMO_MENU } from '../data/seed/demoMenu'
import { ALLERGENS } from '../data/allergenList'
import { assetUrl } from '../data/storage'
import { androidArUrl } from './ar'
import { makeGuestFile, toGuestMenu } from './guestFile'
import { readTarget } from './source'

const FILE_URL = 'https://menu.example.com/r/demo/menu.json'

describe('QR menu file', () => {
  it('turns a published file into the menu the screens use, with paths next to menu.json', () => {
    const file = makeGuestFile(
      { ...DEMO_MENU, items: DEMO_MENU.items.map((i) => ({ ...i, model: i.model && `../../${i.model}` })) },
      { spins: { 'itm-masala-dosa': 'spins/itm-masala-dosa.webp' }, allergens: ALLERGENS },
    )
    const { menu, settings, spins } = toGuestMenu(file, FILE_URL)
    expect(menu.items).toHaveLength(21)
    const dosa = menu.items.find((i) => i.id === 'itm-masala-dosa')!
    expect(assetUrl(menu.assets[dosa.modelAssetId!])).toBe('https://menu.example.com/demo/models/masala-dosa.glb')
    expect(spins['itm-masala-dosa']).toBe('https://menu.example.com/r/demo/spins/itm-masala-dosa.webp')
    expect(menu.allergens.length).toBe(14)
    expect(settings['welcome.enabled']).toBe(false)
    expect(settings['ordering.enabled']).toBe(false)
  })

  it('loads files only from where the menu came from, and hides inactive dishes', () => {
    const data = structuredClone(DEMO_MENU)
    const own = new URL('/storage/x.glb', FILE_URL).href
    data.items[0].model = own
    data.items[2].model = 'https://evil.example.com/x.glb'
    data.items[2].images = ['javascript:alert(1)', 'https://evil.example.com/a.jpg', 'data:image/svg+xml,<svg/>']
    data.items[1].isActive = false
    const file = makeGuestFile(data, { spins: { [data.items[3].id]: 'https://evil.example.com/s.webp' } })
    const { menu, spins } = toGuestMenu(file, FILE_URL)
    expect(menu.items).toHaveLength(20)
    expect(menu.assets[own]).toBeTruthy()
    const evil = menu.items.find((i) => i.id === data.items[2].id)!
    expect(evil.modelAssetId).toBeNull()
    expect(evil.imageAssetIds).toEqual([])
    expect(Object.keys(menu.assets).some((u) => !u.startsWith(new URL(FILE_URL).origin))).toBe(false)
    expect(spins[data.items[3].id]).toBeUndefined()
  })

  it('refuses a file in another format', () => {
    expect(() => toGuestMenu({ format: 'something-else', menu: DEMO_MENU }, FILE_URL)).toThrow()
    expect(() => toGuestMenu({ ...makeGuestFile(DEMO_MENU), menu: { restaurant: {} } }, FILE_URL)).toThrow()
  })
})

describe('QR link', () => {
  const loc = (href: string) => new URL(href) as unknown as Location
  it('reads the restaurant and table from either link form', () => {
    expect(readTarget(loc('https://x.app/?r=Saffron-Table&t=4'))).toEqual({ slug: 'saffron-table', table: '4' })
    expect(readTarget(loc('https://x.app/r/saffron?t=A2'))).toEqual({ slug: 'saffron', table: 'A2' })
    expect(readTarget(loc('https://x.app/'))).toEqual({ slug: 'demo', table: '' })
  })
  it('strips anything unsafe', () => {
    const t = readTarget(loc('https://x.app/?r=../../etc&t=<script>'))
    expect(t.slug).toBe('etc')
    expect(t.table).toBe('script')
  })
})

describe('AR link', () => {
  it('opens Scene Viewer with the model and a way back', () => {
    const u = androidArUrl('https://m.example.com/demo/models/masala-dosa.glb', 'Masala Dosa', 'https://m.example.com/?r=demo')
    expect(u.startsWith('intent://arvr.google.com/scene-viewer/1.2?')).toBe(true)
    expect(u).toContain('file=https%3A%2F%2Fm.example.com%2Fdemo%2Fmodels%2Fmasala-dosa.glb')
    expect(u).toContain('mode=ar_preferred')
    expect(u).toContain('S.browser_fallback_url=https%3A%2F%2Fm.example.com%2F%3Fr%3Ddemo;end;')
  })
})
