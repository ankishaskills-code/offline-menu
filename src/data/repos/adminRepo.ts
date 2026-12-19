import type { Database, Tx } from '../database'
import type { Diet, I18n, ModelConfig } from '../types'
import { nowIso, uuid } from '../../lib/util'
import { deleteDeviceFile } from '../storage'

/**
 * Write operations used by the Admin panel. Every write runs in one transaction and
 * marks the menu as the restaurant's own, so the demo menu is never re-installed over it.
 */

export class AdminError extends Error {}

const markCustom = (tx: Tx) =>
  tx.run("INSERT INTO settings (key, value) VALUES ('demo.version', '\"custom\"') ON CONFLICT(key) DO UPDATE SET value = excluded.value")

const clean = (s: string | undefined | null) => (s ?? '').trim()
/** Same limits as the menu package format, so every saved menu can be exported. */
const limit = (value: string, max: number, label: string) => {
  if (clean(value).length > max) throw new AdminError(`${label} is too long (max ${max} characters)`)
}
const cleanI18n = (i18n: I18n): string => {
  const out: Record<string, Record<string, string>> = {}
  for (const [lang, fields] of Object.entries(i18n)) {
    const kept = Object.fromEntries(Object.entries(fields ?? {}).map(([k, v]) => [k, clean(v)]).filter(([, v]) => v))
    if (Object.keys(kept).length) out[lang] = kept
  }
  return JSON.stringify(out)
}

/* ---------------- Restaurant ---------------- */

export interface RestaurantInput {
  name: string
  tagline: string
  logoAssetId: string | null
  coverAssetId: string | null
  primaryColor: string
  accentColor: string
  currencyCode: string
  currencySymbol: string
  welcomeTitle: string
  welcomeMessage: string
  address: string
  phone: string
  i18n: I18n
}

export async function saveRestaurant(db: Database, r: RestaurantInput): Promise<void> {
  if (!clean(r.name)) throw new AdminError('Restaurant name is required')
  limit(r.name, 80, 'Restaurant name')
  limit(r.tagline, 120, 'Tagline')
  limit(r.welcomeTitle, 80, 'Welcome title')
  limit(r.welcomeMessage, 200, 'Welcome message')
  limit(r.address, 200, 'Address')
  limit(r.phone, 40, 'Phone')
  limit(r.currencySymbol, 4, 'Currency symbol')
  for (const c of [r.primaryColor, r.accentColor]) if (!/^#[0-9a-fA-F]{6}$/.test(c)) throw new AdminError(`Colour "${c}" must look like #c8a96a`)
  if (!/^[A-Z]{3}$/.test(r.currencyCode)) throw new AdminError('Currency code must be 3 capital letters, e.g. INR')
  if (!clean(r.currencySymbol)) throw new AdminError('Currency symbol is required')
  await db.transaction(async (tx) => {
    await tx.run(
      `UPDATE restaurant SET name=?, tagline=?, logo_asset_id=?, cover_asset_id=?, primary_color=?, accent_color=?, currency_code=?,
        currency_symbol=?, welcome_title=?, welcome_message=?, address=?, phone=?, i18n=?, updated_at=? WHERE id = 1`,
      [clean(r.name), clean(r.tagline), r.logoAssetId, r.coverAssetId, r.primaryColor.toLowerCase(), r.accentColor.toLowerCase(), r.currencyCode,
        clean(r.currencySymbol), clean(r.welcomeTitle), clean(r.welcomeMessage), clean(r.address), clean(r.phone), cleanI18n(r.i18n), nowIso()],
    )
    await markCustom(tx)
  })
}

/* ---------------- Categories ---------------- */

export interface CategoryInput {
  id?: string
  name: string
  description: string
  isActive: boolean
  i18n: I18n
}

export async function saveCategory(db: Database, c: CategoryInput): Promise<string> {
  if (!clean(c.name)) throw new AdminError('Category name is required')
  limit(c.name, 60, 'Category name')
  limit(c.description, 200, 'Category description')
  const now = nowIso()
  return db.transaction(async (tx) => {
    let id = c.id
    if (id) {
      const r = await tx.run('UPDATE categories SET name=?, description=?, is_active=?, i18n=?, updated_at=? WHERE id=?', [clean(c.name), clean(c.description), c.isActive ? 1 : 0, cleanI18n(c.i18n), now, id])
      if (!r.changes) throw new AdminError('Category not found')
    } else {
      id = `cat-${uuid().slice(0, 8)}`
      const max = await tx.get<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM categories')
      await tx.run('INSERT INTO categories (id, name, description, sort_order, is_active, i18n, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)', [
        id, clean(c.name), clean(c.description), Number(max?.m ?? -1) + 1, c.isActive ? 1 : 0, cleanI18n(c.i18n), now, now,
      ])
    }
    await markCustom(tx)
    return id
  })
}

export async function deleteCategory(db: Database, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const n = await tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM items WHERE category_id = ?', [id])
    if (Number(n?.n)) throw new AdminError(`This category still has ${n?.n} dish(es). Move or delete them first.`)
    await tx.run('DELETE FROM categories WHERE id = ?', [id])
    await markCustom(tx)
  })
}

export async function setCategoryActive(db: Database, id: string, isActive: boolean): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.run('UPDATE categories SET is_active = ?, updated_at = ? WHERE id = ?', [isActive ? 1 : 0, nowIso(), id])
    await markCustom(tx)
  })
}

/** Moves a row one place up (-1) or down (+1) among its siblings. */
async function move(tx: Tx, table: 'categories' | 'items', id: string, delta: -1 | 1, scopeSql = '', scope: string[] = []) {
  const rows = await tx.query<{ id: string }>(`SELECT id FROM ${table} ${scopeSql} ORDER BY sort_order, name`, scope)
  const ids = rows.map((r) => r.id)
  const i = ids.indexOf(id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= ids.length) return
  ;[ids[i], ids[j]] = [ids[j], ids[i]]
  for (const [k, rid] of ids.entries()) await tx.run(`UPDATE ${table} SET sort_order = ? WHERE id = ?`, [k, rid])
}

export async function moveCategory(db: Database, id: string, delta: -1 | 1) {
  await db.transaction(async (tx) => {
    await move(tx, 'categories', id, delta)
    await markCustom(tx)
  })
}

/* ---------------- Items ---------------- */

export interface ItemInput {
  id?: string
  categoryId: string
  name: string
  shortDesc: string
  description: string
  priceMinor: number
  diet: Diet
  spiceLevel: 0 | 1 | 2 | 3
  prepTimeMin: number | null
  serves: number | null
  calories: number | null
  isBestseller: boolean
  isAvailable: boolean
  isActive: boolean
  imageAssetIds: string[]
  modelAssetId: string | null
  modelConfig: ModelConfig
  ingredients: { name: string; i18n: I18n }[]
  allergenIds: string[]
  i18n: I18n
}

const optInt = (v: number | null, max: number, label: string) => {
  if (v === null || Number.isNaN(v)) return null
  if (!Number.isInteger(v) || v < 0 || v > max) throw new AdminError(`${label} must be a whole number between 0 and ${max}`)
  return v
}

export async function saveItem(db: Database, i: ItemInput): Promise<string> {
  if (!clean(i.name)) throw new AdminError('Dish name is required')
  limit(i.name, 80, 'Dish name')
  limit(i.shortDesc, 140, 'Short line')
  limit(i.description, 1000, 'Description')
  for (const g of i.ingredients) limit(g.name, 60, `Ingredient "${clean(g.name).slice(0, 20)}…"`)
  if (i.ingredients.filter((g) => clean(g.name)).length > 40) throw new AdminError('At most 40 ingredients')
  if (i.imageAssetIds.length > 10) throw new AdminError('At most 10 photos')
  if (!Number.isInteger(i.priceMinor) || i.priceMinor < 0) throw new AdminError('Price must be zero or more')
  if (!['veg', 'non_veg', 'egg', 'vegan'].includes(i.diet)) throw new AdminError('Choose veg, non-veg, egg or vegan')
  const prep = optInt(i.prepTimeMin, 600, 'Preparation time')
  const serves = optInt(i.serves, 50, 'Serves') || null
  const kcal = optInt(i.calories, 10000, 'Calories')
  const now = nowIso()

  return db.transaction(async (tx) => {
    if (!(await tx.get('SELECT 1 AS x FROM categories WHERE id = ?', [i.categoryId]))) throw new AdminError('Choose a category')
    // Card picture = small copy of the first photo
    let thumb: string | null = null
    if (i.imageAssetIds[0]) {
      const a = await tx.get<{ thumb_asset_id: string | null }>('SELECT thumb_asset_id FROM assets WHERE id = ?', [i.imageAssetIds[0]])
      thumb = a?.thumb_asset_id ?? i.imageAssetIds[0]
    }
    const values = [
      i.categoryId, clean(i.name), clean(i.shortDesc), clean(i.description), i.priceMinor, i.diet, i.spiceLevel, prep, serves, kcal,
      i.isBestseller ? 1 : 0, i.isAvailable ? 1 : 0, i.isActive ? 1 : 0, thumb, i.modelAssetId, JSON.stringify(i.modelConfig), cleanI18n(i.i18n), now,
    ]
    let id = i.id
    if (id) {
      const prev = await tx.get<{ category_id: string }>('SELECT category_id FROM items WHERE id = ?', [id])
      if (!prev) throw new AdminError('Dish not found')
      await tx.run(
        `UPDATE items SET category_id=?, name=?, short_desc=?, description=?, price_minor=?, diet=?, spice_level=?, prep_time_min=?, serves=?, calories=?,
          is_bestseller=?, is_available=?, is_active=?, thumbnail_asset_id=?, model_asset_id=?, model_config=?, i18n=?, updated_at=? WHERE id=?`,
        [...values, id],
      )
      if (prev.category_id !== i.categoryId) {
        const max = await tx.get<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM items WHERE category_id = ? AND id <> ?', [i.categoryId, id])
        await tx.run('UPDATE items SET sort_order = ? WHERE id = ?', [Number(max?.m ?? -1) + 1, id])
      }
    } else {
      id = `itm-${uuid().slice(0, 8)}`
      const max = await tx.get<{ m: number | null }>('SELECT MAX(sort_order) AS m FROM items WHERE category_id = ?', [i.categoryId])
      await tx.run(
        `INSERT INTO items (category_id, name, short_desc, description, price_minor, diet, spice_level, prep_time_min, serves, calories,
          is_bestseller, is_available, is_active, thumbnail_asset_id, model_asset_id, model_config, i18n, updated_at, id, sort_order, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [...values, id, Number(max?.m ?? -1) + 1, now],
      )
    }
    await tx.run('DELETE FROM item_images WHERE item_id = ?', [id])
    for (const [k, a] of [...new Set(i.imageAssetIds)].entries()) await tx.run('INSERT INTO item_images (item_id, asset_id, sort_order) VALUES (?,?,?)', [id, a, k])
    await tx.run('DELETE FROM item_ingredients WHERE item_id = ?', [id])
    for (const [k, ing] of i.ingredients.filter((x) => clean(x.name)).entries()) {
      await tx.run('INSERT INTO item_ingredients (item_id, name, i18n, sort_order) VALUES (?,?,?,?)', [id, clean(ing.name), cleanI18n(ing.i18n), k])
    }
    await tx.run('DELETE FROM item_allergens WHERE item_id = ?', [id])
    for (const a of new Set(i.allergenIds)) await tx.run('INSERT INTO item_allergens (item_id, allergen_id) VALUES (?,?)', [id, a])
    await markCustom(tx)
    return id
  })
}

export async function setItemFlags(db: Database, id: string, flags: { isAvailable?: boolean; isActive?: boolean; isBestseller?: boolean }) {
  await db.transaction(async (tx) => {
    const cols: string[] = []
    const vals: (number | string)[] = []
    const add = (col: string, v: boolean | undefined) => {
      if (v === undefined) return
      cols.push(`${col} = ?`)
      vals.push(v ? 1 : 0)
    }
    add('is_available', flags.isAvailable)
    add('is_active', flags.isActive)
    add('is_bestseller', flags.isBestseller)
    if (!cols.length) return
    await tx.run(`UPDATE items SET ${cols.join(', ')}, updated_at = ? WHERE id = ?`, [...vals, nowIso(), id])
    await markCustom(tx)
  })
}

export async function deleteItem(db: Database, id: string) {
  await db.transaction(async (tx) => {
    await tx.run('DELETE FROM items WHERE id = ?', [id])
    await markCustom(tx)
  })
}

export async function moveItem(db: Database, id: string, delta: -1 | 1) {
  await db.transaction(async (tx) => {
    const r = await tx.get<{ category_id: string }>('SELECT category_id FROM items WHERE id = ?', [id])
    if (!r) return
    await move(tx, 'items', id, delta, 'WHERE category_id = ?', [r.category_id])
    await markCustom(tx)
  })
}

/* ---------------- Assets ---------------- */

export interface NewAsset {
  kind: 'image' | 'thumb' | 'model' | 'logo'
  relPath: string
  mime: string
  sizeBytes: number
  sha256: string
  width?: number | null
  height?: number | null
  triangleCount?: number | null
  originalName: string
  thumbAssetId?: string | null
}

export async function findAssetBySha(db: Database, sha256: string): Promise<{ id: string; kind: string } | undefined> {
  return db.get<{ id: string; kind: string }>('SELECT id, kind FROM assets WHERE sha256 = ?', [sha256])
}

export async function registerAsset(db: Database, a: NewAsset): Promise<string> {
  const id = uuid()
  await db.transaction((tx) =>
    tx.run(
      `INSERT INTO assets (id, kind, storage, rel_path, mime, size_bytes, sha256, width, height, triangle_count, original_name, thumb_asset_id, created_at)
       VALUES (?, ?, 'device', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, a.kind, a.relPath, a.mime, a.sizeBytes, a.sha256, a.width ?? null, a.height ?? null, a.triangleCount ?? null, a.originalName.slice(0, 200), a.thumbAssetId ?? null, nowIso()],
    ),
  )
  return id
}

/**
 * Deletes photos and models that nothing uses any more (after a dish is deleted or a
 * photo replaced), so the tablet's storage doesn't fill up. Returns how many were removed.
 */
export async function removeUnusedAssets(db: Database): Promise<number> {
  const unused = await db.query<{ id: string; storage: string; rel_path: string }>(`
    WITH used(id) AS (
      SELECT logo_asset_id FROM restaurant UNION SELECT cover_asset_id FROM restaurant
      UNION SELECT image_asset_id FROM categories
      UNION SELECT thumbnail_asset_id FROM items UNION SELECT model_asset_id FROM items
      UNION SELECT asset_id FROM item_images
    ),
    used_all(id) AS (
      SELECT id FROM used WHERE id IS NOT NULL
      UNION SELECT a.thumb_asset_id FROM assets a JOIN used u ON u.id = a.id WHERE a.thumb_asset_id IS NOT NULL
    )
    SELECT id, storage, rel_path FROM assets WHERE id NOT IN (SELECT id FROM used_all)`)
  if (!unused.length) return 0
  await db.transaction(async (tx) => {
    for (const a of unused) await tx.run('DELETE FROM assets WHERE id = ?', [a.id])
  })
  for (const a of unused) if (a.storage === 'device') await deleteDeviceFile(a.rel_path)
  return unused.length
}
