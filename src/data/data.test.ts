import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { Database } from './database'
import { createSqlJsDriver } from './drivers/sqljsDriver'
import { markMenuCustom, prepareDatabase } from './db'
import { loadMenu } from './repos/menuRepo'
import { DEFAULT_SETTINGS, loadSettings, saveSetting } from './settings'
import { bundledAssetResolver, replaceMenu } from './menuData'
import { DEMO_MENU } from './seed/demoMenu'
import { formatPrice } from '../lib/util'

async function freshDb(initial: Uint8Array | null = null) {
  const SQL = await initSqlJs()
  let saved: Uint8Array | null = null
  const driver = createSqlJsDriver(SQL, initial, { load: async () => null, save: async (d) => void (saved = d) })
  const db = new Database(driver)
  return { db, getSaved: () => saved }
}

describe('database setup', () => {
  it('migrates and seeds the demo menu on first launch', async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    const menu = await loadMenu(db)
    expect(menu?.restaurant.name).toBe('The Saffron Table')
    expect(menu?.categories).toHaveLength(7)
    expect(menu?.items).toHaveLength(21)
    expect(menu?.allergens).toHaveLength(14)
    const paneer = menu!.items.find((i) => i.id === 'itm-paneer-tikka')!
    expect(paneer.priceMinor).toBe(32900)
    expect(paneer.ingredients[0].name).toBe('Paneer')
    expect(paneer.allergenIds.sort()).toEqual(['milk', 'mustard'])
    expect(paneer.i18n.hi?.name).toBe('पनीर टिक्का')
    expect(menu!.assets[paneer.imageAssetIds[0]].relPath).toBe('demo/images/paneer-tikka.svg')
  })

  it('is idempotent: running setup again does not duplicate or reseed', async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    await db.transaction((tx) => tx.run("UPDATE restaurant SET name = 'My Place'"))
    await prepareDatabase(db)
    const menu = await loadMenu(db)
    expect(menu?.restaurant.name).toBe('My Place')
    expect(menu?.items).toHaveLength(21)
  })

  it('survives a restart (data is persisted and reloaded)', async () => {
    const first = await freshDb()
    await prepareDatabase(first.db)
    await saveSetting(first.db, 'ordering.enabled', true)
    const bytes = first.getSaved()
    expect(bytes).not.toBeNull()
    const second = await freshDb(bytes)
    await prepareDatabase(second.db)
    expect((await loadSettings(second.db))['ordering.enabled']).toBe(true)
    expect((await loadMenu(second.db))?.items).toHaveLength(21)
  })
})

describe('demo menu upgrades', () => {
  it('replaces an older demo menu with the new one, keeping settings', async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    await saveSetting(db, 'ordering.enabled', true)
    // Simulate a Phase 1/2 install: old demo, no version flag
    await db.transaction(async (tx) => {
      await tx.run("DELETE FROM settings WHERE key = 'demo.version'")
      await tx.run("DELETE FROM items WHERE id = 'itm-masala-dosa'")
    })
    await prepareDatabase(db)
    const menu = await loadMenu(db)
    expect(menu?.items.find((i) => i.id === 'itm-masala-dosa')?.modelConfig.steam).toBe(2)
    expect((await loadSettings(db))['ordering.enabled']).toBe(true)
  })

  it("never touches a restaurant's own menu", async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    await db.transaction((tx) => tx.run("UPDATE restaurant SET name = 'Annapurna'"))
    await markMenuCustom(db)
    await db.transaction((tx) => tx.run("UPDATE settings SET value = '1' WHERE key = 'demo.version' AND value <> '\"custom\"'"))
    await prepareDatabase(db)
    expect((await loadMenu(db))?.restaurant.name).toBe('Annapurna')
  })

  it('demo dishes with 3D models point to bundled GLB files', async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    const menu = (await loadMenu(db))!
    const withModels = menu.items.filter((i) => i.modelAssetId)
    expect(withModels.map((i) => i.id).sort()).toEqual(
      ['itm-butter-chicken', 'itm-chicken-biryani', 'itm-gulab-jamun', 'itm-masala-chai', 'itm-masala-dosa', 'itm-paneer-tikka'].sort(),
    )
    for (const i of withModels) {
      const a = menu.assets[i.modelAssetId!]
      expect(a.kind).toBe('model')
      expect(a.mime).toBe('model/gltf-binary')
      expect(a.relPath).toMatch(/^demo\/models\/.+\.glb$/)
    }
  })
})

describe('settings', () => {
  it('returns defaults and ignores invalid stored values', async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS)
    await db.transaction((tx) => tx.run("INSERT INTO settings (key, value) VALUES ('ordering.mode', '\"bogus\"'), ('kiosk.idleTimeoutSec', 'not json')"))
    const s = await loadSettings(db)
    expect(s['ordering.mode']).toBe('waiter')
    expect(s['kiosk.idleTimeoutSec']).toBe(90)
  })

  it('ordering switcher is off by default and can be switched on', async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    expect((await loadSettings(db))['ordering.enabled']).toBe(false)
    await saveSetting(db, 'ordering.enabled', true)
    await saveSetting(db, 'ordering.mode', 'both')
    const s = await loadSettings(db)
    expect(s['ordering.enabled']).toBe(true)
    expect(s['ordering.mode']).toBe('both')
  })

  it('rejects invalid values when saving', async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    await expect(saveSetting(db, 'kiosk.idleTimeoutSec', 5)).rejects.toThrow()
  })
})

describe('menu writes are safe', () => {
  it('rolls back everything if the new menu is invalid', async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    const bad = { ...DEMO_MENU, items: [...DEMO_MENU.items, { ...DEMO_MENU.items[0], id: 'x1', categoryId: 'missing' }] }
    await expect(db.transaction((tx) => replaceMenu(tx, bad, bundledAssetResolver))).rejects.toThrow(/missing category/)
    expect((await loadMenu(db))?.items).toHaveLength(21)
  })

  it('rejects duplicate ids, negative prices and unknown allergens', async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    const dup = { ...DEMO_MENU, items: [...DEMO_MENU.items, DEMO_MENU.items[0]] }
    await expect(db.transaction((tx) => replaceMenu(tx, dup, bundledAssetResolver))).rejects.toThrow(/Duplicate item/)
    const neg = { ...DEMO_MENU, items: [{ ...DEMO_MENU.items[0], priceMinor: -1 }] }
    await expect(db.transaction((tx) => replaceMenu(tx, neg, bundledAssetResolver))).rejects.toThrow()
    const alg = { ...DEMO_MENU, items: [{ ...DEMO_MENU.items[0], allergens: ['plutonium'] }] }
    await expect(db.transaction((tx) => replaceMenu(tx, alg, bundledAssetResolver))).rejects.toThrow(/unknown allergen/)
  })

  it('blocks deleting a category that still has items', async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    await expect(db.transaction((tx) => tx.run("DELETE FROM categories WHERE id = 'cat-starters'"))).rejects.toThrow()
  })

  it('hides inactive categories and items from customers but not from admin', async () => {
    const { db } = await freshDb()
    await prepareDatabase(db)
    await db.transaction(async (tx) => {
      await tx.run("UPDATE categories SET is_active = 0 WHERE id = 'cat-drinks'")
      await tx.run("UPDATE items SET is_active = 0 WHERE id = 'itm-rasmalai'")
    })
    const customer = await loadMenu(db)
    expect(customer?.categories.map((c) => c.id)).not.toContain('cat-drinks')
    expect(customer?.items).toHaveLength(17)
    const admin = await loadMenu(db, { includeHidden: true })
    expect(admin?.items).toHaveLength(21)
  })
})

describe('formatPrice', () => {
  it('formats minor units', () => {
    expect(formatPrice(32900, '₹')).toBe('₹329')
    expect(formatPrice(12345678, '₹')).toBe('₹1,23,456.78')
    expect(formatPrice(1050, '$', 'USD')).toBe('$10.50')
  })
})
