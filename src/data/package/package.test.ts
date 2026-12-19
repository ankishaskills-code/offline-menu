import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { Database } from '../database'
import { createSqlJsDriver } from '../drivers/sqljsDriver'
import { prepareDatabase } from '../db'
import { loadMenu } from '../repos/menuRepo'
import { saveItem, setItemFlags } from '../repos/adminRepo'
import { saveSetting, loadSettings } from '../settings'
import { memoryFileStore, type FileStore } from './fileStore'
import { exportPackage } from './exporter'
import { applyPackage, inspectPackage } from './importer'
import { createBackup, importWithBackup, KEEP_BACKUPS, listBackups } from './backups'
import { PackageError } from './format'

const publicDir = join(import.meta.dirname, '../../../public')

/** Memory store that reads bundled demo files from public/ */
function testStore() {
  const mem = memoryFileStore()
  const store: FileStore & { files: Map<string, Blob> } = {
    ...mem,
    async read(storage, relPath) {
      if (storage === 'bundled') return new Blob([readFileSync(join(publicDir, relPath))])
      return mem.read(storage, relPath)
    },
  }
  return store
}

let db: Database
let store: ReturnType<typeof testStore>
beforeEach(async () => {
  db = new Database(createSqlJsDriver(await initSqlJs(), null))
  await prepareDatabase(db)
  store = testStore()
})

async function exported(kind: 'export' | 'backup' = 'export') {
  await exportPackage(db, store, 'out.zip', { kind })
  return store.files.get('out.zip')!
}
const unzip = async (b: Blob) => unzipSync(new Uint8Array(await b.arrayBuffer()))
const rezip = (files: Record<string, Uint8Array>) => new Blob([zipSync(files, { level: 0 }) as BlobPart])
const names = (m: Awaited<ReturnType<typeof loadMenu>>) => m!.items.map((i) => `${i.id}:${i.name}:${i.priceMinor}:${i.isAvailable}`)

describe('menu packages', () => {
  it('exports the whole menu with photos, 3D models and settings, readable by standard ZIP tools', async () => {
    const blob = await exported()
    const files = await unzip(blob)
    const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
    expect(manifest.counts).toMatchObject({ categories: 7, items: 21, models: 21 })
    expect(Object.keys(files).filter((n) => n.startsWith('assets/models/'))).toHaveLength(21)
    const settings = JSON.parse(new TextDecoder().decode(files['settings.json']))
    expect(settings['ordering.enabled']).toBe(false)
    expect(settings['device.tableLabel']).toBeUndefined() // stays on this tablet
  })

  it('a package round-trips: export, change the menu, import → the original menu is back', async () => {
    const before = await loadMenu(db, { includeHidden: true })
    const blob = await exported()
    await setItemFlags(db, 'itm-paneer-tikka', { isAvailable: false })
    await saveItem(db, { ...baseNewItem })
    expect((await loadMenu(db))!.items).toHaveLength(22)

    const info = await inspectPackage(db, blob)
    expect(info.manifest.restaurantName).toBe('The Saffron Table')
    await applyPackage(db, store, blob, info, { applySettings: false })
    const after = await loadMenu(db, { includeHidden: true })
    expect(names(after)).toEqual(names(before))
    expect(after!.items.find((i) => i.id === 'itm-masala-dosa')!.modelConfig.steam).toBe(2)
    // Files now live on the device, and every picture and model resolves
    const dosa = after!.items.find((i) => i.id === 'itm-masala-dosa')!
    expect(after!.assets[dosa.modelAssetId!].storage).toBe('device')
    expect(store.files.has(after!.assets[dosa.modelAssetId!].relPath)).toBe(true)
    // Demo menu is never re-installed over an imported menu
    await prepareDatabase(db)
    expect((await loadMenu(db))!.items).toHaveLength(21)
  })

  it('importing the same package twice does not duplicate photos', async () => {
    const blob = await exported()
    await applyPackage(db, store, blob, await inspectPackage(db, blob), { applySettings: false })
    const n1 = (await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM assets'))!.n
    const blob2 = await exported()
    await applyPackage(db, store, blob2, await inspectPackage(db, blob2), { applySettings: false })
    const n2 = (await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM assets'))!.n
    expect(n2).toBe(n1)
  })

  it('settings are applied only when asked', async () => {
    await saveSetting(db, 'ordering.enabled', true)
    await saveSetting(db, 'device.tableLabel', 'T4')
    const blob = await exported()
    await saveSetting(db, 'ordering.enabled', false)
    await saveSetting(db, 'device.tableLabel', 'T9')
    const info = await inspectPackage(db, blob)
    await applyPackage(db, store, blob, info, { applySettings: false })
    expect((await loadSettings(db))['ordering.enabled']).toBe(false)
    await applyPackage(db, store, blob, info, { applySettings: true })
    const s = await loadSettings(db)
    expect(s['ordering.enabled']).toBe(true)
    expect(s['device.tableLabel']).toBe('T9') // never taken from a package
  })

  it('refuses files that are not packages, damaged or from a newer app', async () => {
    await expect(inspectPackage(db, new Blob(['not a zip at all, just some text']))).rejects.toThrow(/not a ZIP/)
    await expect(inspectPackage(db, rezip({ 'photo.jpg': new Uint8Array([1, 2, 3]) }))).rejects.toThrow(/not a menu package/)

    const files = await unzip(await exported())
    const manifest = JSON.parse(new TextDecoder().decode(files['manifest.json']))
    await expect(inspectPackage(db, rezip({ ...files, 'manifest.json': strToU8(JSON.stringify({ ...manifest, version: 99 })) }))).rejects.toThrow(/newer version/)

    const menu = JSON.parse(new TextDecoder().decode(files['menu.json']))
    menu.items[0].priceMinor = 1
    await expect(inspectPackage(db, rezip({ ...files, 'menu.json': strToU8(JSON.stringify(menu)) }))).rejects.toThrow(/changed or damaged/)

    const model = Object.keys(files).find((n) => n.startsWith('assets/models/'))!
    const { [model]: _gone, ...missing } = files
    void _gone
    const err = await inspectPackage(db, rezip(missing)).catch((e) => e)
    expect(err).toBeInstanceOf(PackageError)
    expect((err as PackageError).problems.join()).toMatch(/missing from the ZIP/)
  })

  it('a damaged photo stops the import and the current menu stays exactly as it was', async () => {
    const files = await unzip(await exported())
    await setItemFlags(db, 'itm-paneer-tikka', { isAvailable: false })
    const before = names(await loadMenu(db, { includeHidden: true }))
    const filesBefore = store.files.size

    const model = Object.keys(files).find((n) => n.startsWith('assets/models/'))!
    const bad = files[model].slice()
    bad[bad.length - 10] ^= 0xff // same size, different bytes
    const blob = rezip({ ...files, [model]: bad })
    const info = await inspectPackage(db, blob) // sizes match, so this passes
    await expect(applyPackage(db, store, blob, info, { applySettings: false })).rejects.toThrow(/damaged/)
    expect(names(await loadMenu(db, { includeHidden: true }))).toEqual(before)
    expect(store.files.size).toBe(filesBefore) // copied files were removed again

    // A renamed non-photo is refused too
    const photo = Object.keys(files).find((n) => n.endsWith('.svg'))!
    const fake = rezip({ ...files, [photo]: new Uint8Array(files[photo].length).fill(65) })
    await expect(applyPackage(db, store, fake, await inspectPackage(db, fake), { applySettings: false })).rejects.toThrow()
    expect(names(await loadMenu(db, { includeHidden: true }))).toEqual(before)
  })

  it('import makes a backup of the current menu first, and backups are pruned', async () => {
    const blob = await exported()
    await setItemFlags(db, 'itm-paneer-tikka', { isAvailable: false })
    await importWithBackup(db, store, blob, await inspectPackage(db, blob), { applySettings: false, reason: 'pre_import' })
    const [b] = await listBackups(db)
    expect(b.reason).toBe('pre_import')
    expect(b.itemCount).toBe(21)
    // The backup holds the menu as it was before the import (Paneer Tikka sold out)
    const backupBlob = store.files.get(`backups/${b.fileName}`)!
    const info = await inspectPackage(db, backupBlob)
    expect(info.manifest.kind).toBe('backup')
    expect(info.menu.items.find((i) => i.id === 'itm-paneer-tikka')!.isAvailable).toBe(false)

    for (let k = 0; k < KEEP_BACKUPS + 2; k++) await createBackup(db, store, 'manual')
    expect(await listBackups(db)).toHaveLength(KEEP_BACKUPS)
    expect([...store.files.keys()].filter((k) => k.startsWith('backups/'))).toHaveLength(KEEP_BACKUPS)
  })
})

const baseNewItem = {
  categoryId: 'cat-south', name: 'Idli', shortDesc: '', description: '', priceMinor: 9900, diet: 'veg' as const, spiceLevel: 0 as const,
  prepTimeMin: null, serves: null, calories: null, isBestseller: false, isAvailable: true, isActive: true, imageAssetIds: [], modelAssetId: null,
  modelConfig: {}, ingredients: [], allergenIds: [], i18n: {},
}
