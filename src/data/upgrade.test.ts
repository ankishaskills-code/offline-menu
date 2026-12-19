import { describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { Database } from './database'
import { createTabletLikeDriver, splitLikePlugin } from './testing/tabletLikeDriver'
import { markMenuCustom, prepareDatabase } from './db'
import { migrate } from './migrations'
import { loadMenu } from './repos/menuRepo'
import { loadSettings, saveSetting } from './settings'
import { bundledAssetResolver, replaceMenu } from './menuData'
import { DEMO_MENU, DEMO_VERSION } from './seed/demoMenu'

/** A database that behaves like the one on the tablet (see tabletLikeDriver). */
async function tabletDb(initial: Uint8Array | null = null) {
  const SQL = await initSqlJs()
  let saved: Uint8Array | null = null
  const db = new Database(createTabletLikeDriver(SQL, initial, { load: async () => null, save: async (d) => void (saved = d) }))
  return { db, getSaved: () => saved }
}

/** The database as app 1.0.0 left it: demo menu version 1, plus whatever `extra` changes. */
async function installedBy100(extra?: (db: Database) => Promise<void>) {
  const { db, getSaved } = await tabletDb()
  await migrate(db)
  await db.transaction(async (tx) => {
    await replaceMenu(tx, DEMO_MENU, bundledAssetResolver)
    // 1.0.0's demo had 3D models for six dishes only
    await tx.run("UPDATE items SET model_asset_id = NULL WHERE id NOT IN ('itm-masala-dosa', 'itm-paneer-tikka')")
    await tx.run("INSERT INTO settings (key, value) VALUES ('demo.version', '1')")
    await tx.run("UPDATE admin_auth SET pin_hash = 'hash-from-1.0.0', salt = 'salt' WHERE id = 1")
  })
  await saveSetting(db, 'ordering.enabled', true)
  await extra?.(db)
  const bytes = getSaved()
  expect(bytes).not.toBeNull()
  await db.close()
  // App update: same database file, opened by the new version
  return (await tabletDb(bytes)).db
}

describe('the tablet test driver', () => {
  it('runs only the first statement of a line, like the tablet', async () => {
    const { db } = await tabletDb()
    await db.transaction((tx) => tx.exec('CREATE TABLE a (x);\nCREATE TABLE b (x);\nINSERT INTO a VALUES (1);\nINSERT INTO b VALUES (1);\n'))
    await db.transaction((tx) => tx.exec('DELETE FROM a; DELETE FROM b;'))
    expect(await db.get('SELECT (SELECT COUNT(*) FROM a) AS a, (SELECT COUNT(*) FROM b) AS b')).toEqual({ a: 0, b: 1 })
    expect(splitLikePlugin('SELECT 1;\nSELECT\n  2\n;\n')).toEqual(['SELECT 1;', 'SELECT 2;'])
  })
})

describe('on the tablet', () => {
  it('a fresh install starts with the demo menu', async () => {
    const { db } = await tabletDb()
    await prepareDatabase(db)
    const menu = await loadMenu(db)
    expect(menu?.items).toHaveLength(21)
    expect(menu?.allergens).toHaveLength(14)
  })

  it('updating from 1.0.0 with the demo menu installs the new demo and keeps settings and the PIN', async () => {
    const db = await installedBy100()
    await prepareDatabase(db) // failed before 1.1.1 with "UNIQUE constraint failed: categories.id"
    const menu = (await loadMenu(db))!
    expect(menu.categories).toHaveLength(7)
    expect(menu.items).toHaveLength(21)
    expect(menu.items.every((i) => i.modelAssetId)).toBe(true)
    const v = await db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'demo.version'")
    expect(JSON.parse(v!.value)).toBe(DEMO_VERSION)
    expect((await loadSettings(db))['ordering.enabled']).toBe(true)
    expect((await db.get<{ pin_hash: string }>('SELECT pin_hash FROM admin_auth WHERE id = 1'))?.pin_hash).toBe('hash-from-1.0.0')
    // And the next launch changes nothing
    await prepareDatabase(db)
    expect((await loadMenu(db))?.items).toHaveLength(21)
  })

  it("updating from 1.0.0 keeps the restaurant's own menu exactly as it was", async () => {
    const db = await installedBy100(async (db) => {
      await db.transaction(async (tx) => {
        await tx.run("UPDATE restaurant SET name = 'Annapurna'")
        await tx.run("UPDATE items SET price_minor = 9900 WHERE id = 'itm-paneer-tikka'")
        await tx.run("DELETE FROM items WHERE id = 'itm-rasmalai'")
      })
      await markMenuCustom(db)
    })
    await prepareDatabase(db)
    const menu = (await loadMenu(db))!
    expect(menu.restaurant.name).toBe('Annapurna')
    expect(menu.items).toHaveLength(20)
    expect(menu.items.find((i) => i.id === 'itm-paneer-tikka')?.priceMinor).toBe(9900)
    expect(menu.items.filter((i) => i.modelAssetId)).toHaveLength(2)
  })

  it('replacing a menu that is already there works (menu package import, restore)', async () => {
    const { db } = await tabletDb()
    await prepareDatabase(db)
    const renamed = { ...DEMO_MENU, restaurant: { ...DEMO_MENU.restaurant, name: 'Second Menu' } }
    await db.transaction((tx) => replaceMenu(tx, renamed, bundledAssetResolver))
    const menu = (await loadMenu(db))!
    expect(menu.restaurant.name).toBe('Second Menu')
    expect(menu.items).toHaveLength(21)
    expect(menu.categories).toHaveLength(7)
  })
})
