import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import { Database } from '../database'
import { createSqlJsDriver } from '../drivers/sqljsDriver'
import { prepareDatabase } from '../db'
import { loadMenu } from './menuRepo'
import {
  AdminError, deleteCategory, deleteItem, moveCategory, moveItem, registerAsset, removeUnusedAssets, saveCategory, saveItem, saveRestaurant, setCategoryActive, setItemFlags, type ItemInput,
} from './adminRepo'

let db: Database
beforeEach(async () => {
  db = new Database(createSqlJsDriver(await initSqlJs(), null))
  await prepareDatabase(db)
})

const baseItem = (over: Partial<ItemInput> = {}): ItemInput => ({
  categoryId: 'cat-south', name: 'Idli Sambar', shortDesc: 'Steamed rice cakes', description: '', priceMinor: 14900, diet: 'veg', spiceLevel: 1,
  prepTimeMin: 10, serves: 1, calories: null, isBestseller: false, isAvailable: true, isActive: true, imageAssetIds: [], modelAssetId: null,
  modelConfig: { steam: 2 }, ingredients: [{ name: 'Rice', i18n: { hi: { name: 'चावल' } } }, { name: '  ', i18n: {} }], allergenIds: ['mustard'],
  i18n: { hi: { name: 'इडली सांबर', shortDesc: '' } }, ...over,
})

describe('admin: dishes', () => {
  it('adds a dish at the end of its category with Hindi, ingredients and allergens', async () => {
    const id = await saveItem(db, baseItem())
    const menu = (await loadMenu(db))!
    const it = menu.items.find((i) => i.id === id)!
    expect(it.name).toBe('Idli Sambar')
    expect(it.i18n).toEqual({ hi: { name: 'इडली सांबर' } }) // empty translations dropped
    expect(it.ingredients).toEqual([{ name: 'Rice', i18n: { hi: { name: 'चावल' } } }]) // blank rows dropped
    expect(it.allergenIds).toEqual(['mustard'])
    expect(it.modelConfig.steam).toBe(2)
    const south = menu.items.filter((i) => i.categoryId === 'cat-south')
    expect(south[south.length - 1].id).toBe(id)
  })

  it('edits price and moves a dish to another category', async () => {
    const id = await saveItem(db, baseItem())
    await saveItem(db, baseItem({ id, priceMinor: 15900, categoryId: 'cat-starters' }))
    const it = (await loadMenu(db))!.items.find((i) => i.id === id)!
    expect(it.priceMinor).toBe(15900)
    expect(it.categoryId).toBe('cat-starters')
  })

  it('rejects bad input with a clear message', async () => {
    await expect(saveItem(db, baseItem({ name: ' ' }))).rejects.toThrow('Dish name is required')
    await expect(saveItem(db, baseItem({ priceMinor: -100 }))).rejects.toThrow(AdminError)
    await expect(saveItem(db, baseItem({ categoryId: 'nope' }))).rejects.toThrow('Choose a category')
    await expect(saveItem(db, baseItem({ prepTimeMin: 2.5 }))).rejects.toThrow('Preparation time')
  })

  it('switches a dish off for today and hides it from customers', async () => {
    await setItemFlags(db, 'itm-masala-dosa', { isAvailable: false })
    expect((await loadMenu(db))!.items.find((i) => i.id === 'itm-masala-dosa')!.isAvailable).toBe(false)
    await setItemFlags(db, 'itm-masala-dosa', { isActive: false })
    expect((await loadMenu(db))!.items.find((i) => i.id === 'itm-masala-dosa')).toBeUndefined()
    expect((await loadMenu(db, { includeHidden: true }))!.items.find((i) => i.id === 'itm-masala-dosa')).toBeDefined()
  })

  it('reorders dishes within a category', async () => {
    await moveItem(db, 'itm-hara-bhara', -1)
    const starters = (await loadMenu(db))!.items.filter((i) => i.categoryId === 'cat-starters').map((i) => i.id)
    expect(starters.slice(0, 2)).toEqual(['itm-hara-bhara', 'itm-paneer-tikka'])
  })

  it('deletes a dish', async () => {
    await deleteItem(db, 'itm-lime-soda')
    expect((await loadMenu(db))!.items).toHaveLength(20)
  })

  it('any edit stops the demo menu from coming back on the next app update', async () => {
    await setItemFlags(db, 'itm-masala-dosa', { isAvailable: false })
    const v = await db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'demo.version'")
    expect(v?.value).toBe('"custom"')
    await prepareDatabase(db)
    expect((await loadMenu(db))!.items.find((i) => i.id === 'itm-masala-dosa')!.isAvailable).toBe(false)
  })
})

describe('admin: categories', () => {
  it('quick show/hide of a category hides its dishes from customers', async () => {
    await setCategoryActive(db, 'cat-desserts', false)
    const menu = (await loadMenu(db))!
    expect(menu.categories.some((c) => c.id === 'cat-desserts')).toBe(false)
    expect(menu.items.some((i) => i.categoryId === 'cat-desserts')).toBe(false)
    expect((await loadMenu(db, { includeHidden: true }))!.categories.find((c) => c.id === 'cat-desserts')?.isActive).toBe(false)
  })

  it('adds, renames, reorders and hides categories', async () => {
    const id = await saveCategory(db, { name: 'Chaat', description: 'Street food', isActive: true, i18n: { hi: { name: 'चाट' } } })
    let cats = (await loadMenu(db))!.categories
    expect(cats[cats.length - 1]).toMatchObject({ id, name: 'Chaat' })
    await saveCategory(db, { id, name: 'Chaat Corner', description: '', isActive: true, i18n: {} })
    await moveCategory(db, id, -1)
    cats = (await loadMenu(db))!.categories
    expect(cats[cats.length - 2].name).toBe('Chaat Corner')
    await saveCategory(db, { id, name: 'Chaat Corner', description: '', isActive: false, i18n: {} })
    expect((await loadMenu(db))!.categories.find((c) => c.id === id)).toBeUndefined()
  })

  it('refuses to delete a category that still has dishes, allows it once empty', async () => {
    await expect(deleteCategory(db, 'cat-south')).rejects.toThrow(/still has 1 dish/)
    await deleteItem(db, 'itm-masala-dosa')
    await deleteCategory(db, 'cat-south')
    expect((await loadMenu(db))!.categories.map((c) => c.id)).not.toContain('cat-south')
  })
})

describe('admin: branding', () => {
  it('saves branding and validates colours and currency', async () => {
    const r = (await loadMenu(db))!.restaurant
    await saveRestaurant(db, { ...r, name: 'Annapurna Bhojanalay', currencyCode: 'AED', currencySymbol: 'AED ', primaryColor: '#AA3311' })
    const after = (await loadMenu(db))!.restaurant
    expect(after.name).toBe('Annapurna Bhojanalay')
    expect(after.currencySymbol).toBe('AED')
    expect(after.primaryColor).toBe('#aa3311')
    await expect(saveRestaurant(db, { ...r, primaryColor: 'red' })).rejects.toThrow(/Colour/)
    await expect(saveRestaurant(db, { ...r, currencyCode: 'rupees' })).rejects.toThrow(/Currency code/)
  })
})

describe('admin: photos', () => {
  it('uses the small copy of the first photo for the menu card, and cleans up unused files', async () => {
    const thumb = await registerAsset(db, { kind: 'thumb', relPath: 'assets/images/t.webp', mime: 'image/webp', sizeBytes: 10, sha256: 'a1', originalName: 't' })
    const full = await registerAsset(db, { kind: 'image', relPath: 'assets/images/f.webp', mime: 'image/webp', sizeBytes: 99, sha256: 'b2', originalName: 'f', thumbAssetId: thumb })
    const orphan = await registerAsset(db, { kind: 'image', relPath: 'assets/images/o.webp', mime: 'image/webp', sizeBytes: 5, sha256: 'c3', originalName: 'o' })
    const id = await saveItem(db, baseItem({ imageAssetIds: [full] }))
    const it = (await loadMenu(db))!.items.find((i) => i.id === id)!
    expect(it.thumbnailAssetId).toBe(thumb)
    expect(it.imageAssetIds).toEqual([full])
    expect(await removeUnusedAssets(db)).toBe(1) // only the orphan
    const left = (await loadMenu(db))!.assets
    expect(left[orphan]).toBeUndefined()
    expect(left[full]).toBeDefined()
    expect(left[thumb]).toBeDefined()
    await deleteItem(db, id)
    expect(await removeUnusedAssets(db)).toBe(2)
  })
})
