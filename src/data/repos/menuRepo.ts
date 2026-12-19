import type { Database } from '../database'
import type { Allergen, Asset, Category, Diet, I18n, Menu, MenuItem, ModelConfig, Restaurant } from '../types'

const json = <T>(s: unknown, fallback: T): T => {
  if (typeof s !== 'string' || !s) return fallback
  try {
    return JSON.parse(s) as T
  } catch {
    return fallback
  }
}
const bool = (v: unknown) => v === 1 || v === true || v === '1'
const numOrNull = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v))

type Row = Record<string, unknown>

/**
 * Loads the whole menu into memory in a handful of queries.
 * Menus are small (usually < 500 items), so search and filtering are done in memory.
 */
export async function loadMenu(db: Database, opts: { includeHidden?: boolean } = {}): Promise<Menu | null> {
  const r = await db.get<Row>('SELECT * FROM restaurant WHERE id = 1')
  if (!r) return null

  const restaurant: Restaurant = {
    name: String(r.name),
    tagline: String(r.tagline ?? ''),
    logoAssetId: (r.logo_asset_id as string) ?? null,
    coverAssetId: (r.cover_asset_id as string) ?? null,
    primaryColor: String(r.primary_color),
    accentColor: String(r.accent_color),
    currencyCode: String(r.currency_code),
    currencySymbol: String(r.currency_symbol),
    welcomeTitle: String(r.welcome_title ?? ''),
    welcomeMessage: String(r.welcome_message ?? ''),
    address: String(r.address ?? ''),
    phone: String(r.phone ?? ''),
    i18n: json<I18n>(r.i18n, {}),
  }

  const hiddenFilter = opts.includeHidden ? '' : 'WHERE is_active = 1'
  const [catRows, itemRows, imgRows, ingRows, algRows, allergenRows, assetRows] = await Promise.all([
    db.query<Row>(`SELECT * FROM categories ${hiddenFilter} ORDER BY sort_order, name`),
    db.query<Row>(`SELECT * FROM items ${hiddenFilter} ORDER BY sort_order, name`),
    db.query<Row>('SELECT item_id, asset_id FROM item_images ORDER BY item_id, sort_order'),
    db.query<Row>('SELECT item_id, name, i18n FROM item_ingredients ORDER BY item_id, sort_order, id'),
    db.query<Row>('SELECT item_id, allergen_id FROM item_allergens'),
    db.query<Row>('SELECT * FROM allergens ORDER BY sort_order'),
    db.query<Row>('SELECT id, kind, storage, rel_path, mime, size_bytes, thumb_asset_id FROM assets'),
  ])

  const categories: Category[] = catRows.map((c) => ({
    id: String(c.id),
    name: String(c.name),
    description: String(c.description ?? ''),
    imageAssetId: (c.image_asset_id as string) ?? null,
    sortOrder: Number(c.sort_order),
    isActive: bool(c.is_active),
    i18n: json<I18n>(c.i18n, {}),
  }))
  const visibleCats = new Set(categories.map((c) => c.id))

  const group = <T>(rows: Row[], map: (r: Row) => T) => {
    const m = new Map<string, T[]>()
    for (const row of rows) {
      const k = String(row.item_id)
      const list = m.get(k)
      if (list) list.push(map(row))
      else m.set(k, [map(row)])
    }
    return m
  }
  const images = group(imgRows, (x) => String(x.asset_id))
  const ingredients = group(ingRows, (x) => ({ name: String(x.name), i18n: json<I18n>(x.i18n, {}) }))
  const itemAllergens = group(algRows, (x) => String(x.allergen_id))

  const items: MenuItem[] = itemRows
    .filter((i) => opts.includeHidden || visibleCats.has(String(i.category_id)))
    .map((i) => {
      const id = String(i.id)
      return {
        id,
        categoryId: String(i.category_id),
        name: String(i.name),
        shortDesc: String(i.short_desc ?? ''),
        description: String(i.description ?? ''),
        priceMinor: Number(i.price_minor),
        diet: String(i.diet) as Diet,
        spiceLevel: Math.max(0, Math.min(3, Number(i.spice_level))) as 0 | 1 | 2 | 3,
        prepTimeMin: numOrNull(i.prep_time_min),
        serves: numOrNull(i.serves),
        calories: numOrNull(i.calories),
        isBestseller: bool(i.is_bestseller),
        isAvailable: bool(i.is_available),
        isActive: bool(i.is_active),
        sortOrder: Number(i.sort_order),
        thumbnailAssetId: (i.thumbnail_asset_id as string) ?? null,
        modelAssetId: (i.model_asset_id as string) ?? null,
        modelConfig: json<ModelConfig>(i.model_config, {}),
        i18n: json<I18n>(i.i18n, {}),
        imageAssetIds: images.get(id) ?? [],
        ingredients: ingredients.get(id) ?? [],
        allergenIds: itemAllergens.get(id) ?? [],
      }
    })

  const allergens: Allergen[] = allergenRows.map((a) => ({
    id: String(a.id),
    name: String(a.name),
    icon: String(a.icon ?? ''),
    i18n: json<I18n>(a.i18n, {}),
  }))

  const assets: Record<string, Asset> = {}
  for (const a of assetRows) {
    assets[String(a.id)] = {
      id: String(a.id),
      kind: a.kind as Asset['kind'],
      storage: a.storage as Asset['storage'],
      relPath: String(a.rel_path),
      mime: String(a.mime),
      sizeBytes: Number(a.size_bytes),
      thumbAssetId: (a.thumb_asset_id as string) ?? null,
    }
  }

  return { restaurant, categories, items, allergens, assets }
}

export async function countItems(db: Database): Promise<number> {
  const r = await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM items')
  return Number(r?.n ?? 0)
}
