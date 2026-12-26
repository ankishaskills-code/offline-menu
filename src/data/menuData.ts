import { z } from 'zod'
import type { Tx } from './database'
import { nowIso } from '../lib/util'

/**
 * Portable menu format. Used for the bundled demo menu and, in Phase 5,
 * as `menu.json` inside a menu package ZIP. File references are paths.
 */
const I18nSchema = z.partialRecord(z.enum(['en', 'hi']), z.record(z.string(), z.string())).default({})
const IdSchema = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/, 'Only letters, numbers, - and _')
const PathSchema = z.string().min(1).max(255)

export const MenuDataSchema = z.object({
  restaurant: z.object({
    name: z.string().min(1).max(80),
    tagline: z.string().max(120).default(''),
    logo: PathSchema.optional(),
    cover: PathSchema.optional(),
    primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#c8a96a'),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#e2553f'),
    currencyCode: z.string().length(3).default('INR'),
    currencySymbol: z.string().min(1).max(4).default('₹'),
    welcomeTitle: z.string().max(80).default(''),
    welcomeMessage: z.string().max(200).default(''),
    address: z.string().max(200).default(''),
    phone: z.string().max(40).default(''),
    i18n: I18nSchema,
  }),
  categories: z
    .array(
      z.object({
        id: IdSchema,
        name: z.string().min(1).max(60),
        description: z.string().max(200).default(''),
        image: PathSchema.optional(),
        isActive: z.boolean().default(true),
        i18n: I18nSchema,
      }),
    )
    .max(200),
  items: z
    .array(
      z.object({
        id: IdSchema,
        categoryId: IdSchema,
        name: z.string().min(1).max(80),
        shortDesc: z.string().max(140).default(''),
        description: z.string().max(1000).default(''),
        priceMinor: z.number().int().min(0).max(100_000_000),
        diet: z.enum(['veg', 'non_veg', 'egg', 'vegan']),
        spiceLevel: z.number().int().min(0).max(3).default(0),
        prepTimeMin: z.number().int().min(0).max(600).nullable().optional(),
        serves: z.number().int().min(1).max(50).nullable().optional(),
        calories: z.number().int().min(0).max(10000).nullable().optional(),
        isBestseller: z.boolean().default(false),
        isAvailable: z.boolean().default(true),
        isActive: z.boolean().default(true),
        images: z.array(PathSchema).max(10).default([]),
        // How a dish without a 3D model moves on the QR menu: slow zoom, a turning round plate
        // (for photos taken from above), or still
        photoMotion: z.enum(['zoom', 'turn', 'none']).default('zoom'),
        // Varieties or sizes of one dish (Veg / Paneer / Chicken, Half / Full), each with its own
        // price; empty for an ordinary dish
        variants: z
          .array(
            z.object({
              id: IdSchema,
              name: z.string().min(1).max(60),
              priceMinor: z.number().int().min(0).max(100_000_000),
              diet: z.enum(['veg', 'non_veg', 'egg', 'vegan']),
              isAvailable: z.boolean().default(true),
              i18n: I18nSchema,
            }),
          )
          .max(20)
          .default([]),
        model: PathSchema.optional(),
        modelConfig: z
          .object({
            scale: z.number().positive().optional(),
            yOffset: z.number().optional(),
            cameraDistance: z.number().positive().optional(),
            rotationY: z.number().optional(),
            // Rising steam in the 3D viewer and on photos: 0 off, 1 light, 2 medium, 3 strong
            steam: z.number().int().min(0).max(3).optional(),
          })
          .default({}),
        ingredients: z
          .array(z.union([z.string().min(1).max(60), z.object({ name: z.string().min(1).max(60), i18n: I18nSchema })]))
          .max(40)
          .default([]),
        allergens: z.array(z.string()).default([]),
        i18n: I18nSchema,
      }),
    )
    .max(2000),
  // Discounts the owner sets up (QR menu): "Sunday Special: Veg Fried Rice ₹199", "Happy Hours 20% off"
  offers: z
    .array(
      z.object({
        id: IdSchema,
        label: z.string().min(1).max(40),
        // What it is on: dishes / varieties ("itemId" or "itemId:variantId"), one category, or the whole menu
        scope: z.enum(['items', 'category', 'all']),
        itemKeys: z.array(z.string().max(140)).max(200).default([]),
        categoryId: z.string().max(64).optional(),
        // New price (one dish or variety only) or % off
        kind: z.enum(['price', 'percent']),
        value: z.number().int().min(0).max(100_000_000),
        // When: days of the week (0 Sunday … 6 Saturday; none = every day), dates, hours (India time)
        days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
        startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        // On other days show "Every Sunday ₹199" to bring guests back
        teaser: z.boolean().default(false),
        isActive: z.boolean().default(true),
        i18n: I18nSchema,
      }),
    )
    .max(100)
    .default([]),
})

export type MenuData = z.input<typeof MenuDataSchema>
export type ParsedMenuData = z.output<typeof MenuDataSchema>

/** Business rules that a schema can't express. Returns human-readable problems. */
export function checkMenuData(data: ParsedMenuData, knownAllergens: Set<string>): string[] {
  const problems: string[] = []
  const catIds = new Set<string>()
  for (const c of data.categories) {
    if (catIds.has(c.id)) problems.push(`Duplicate category id "${c.id}"`)
    catIds.add(c.id)
  }
  const itemIds = new Set<string>()
  for (const i of data.items) {
    if (itemIds.has(i.id)) problems.push(`Duplicate item id "${i.id}"`)
    itemIds.add(i.id)
    if (!catIds.has(i.categoryId)) problems.push(`Item "${i.name}" points to missing category "${i.categoryId}"`)
    for (const a of i.allergens) if (!knownAllergens.has(a)) problems.push(`Item "${i.name}" has unknown allergen "${a}"`)
  }
  return problems
}

export type AssetResolver = (tx: Tx, path: string, kind: 'image' | 'model' | 'logo') => Promise<string>

/** Asset resolver for files bundled inside the APK (demo menu). */
export const bundledAssetResolver: AssetResolver = async (tx, path, kind) => {
  const existing = await tx.get<{ id: string }>("SELECT id FROM assets WHERE storage = 'bundled' AND rel_path = ?", [path])
  if (existing) return existing.id
  const id = `bundled:${path}`
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  const mime =
    ext === 'svg' ? 'image/svg+xml' : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'glb' ? 'model/gltf-binary' : ext === 'gltf' ? 'model/gltf+json' : 'image/jpeg'
  await tx.run('INSERT INTO assets (id, kind, storage, rel_path, mime, created_at) VALUES (?, ?, ?, ?, ?, ?)', [id, kind, 'bundled', path, mime, nowIso()])
  return id
}

/**
 * Replaces the whole menu (restaurant, categories, items and their details) inside
 * the caller's transaction. Settings, orders and admin PIN are not touched.
 */
export async function replaceMenu(tx: Tx, input: MenuData, resolveAsset: AssetResolver): Promise<void> {
  const data = MenuDataSchema.parse(input)
  const allergenRows = await tx.query<{ id: string }>('SELECT id FROM allergens')
  const problems = checkMenuData(data, new Set(allergenRows.map((a) => a.id)))
  if (problems.length) throw new Error(`Menu data has problems:\n${problems.join('\n')}`)

  const now = nowIso()
  // One statement per call: on the tablet, exec() runs only the first statement of a line
  // ("a; b; c" deletes from item_images only), and the category inserts below then failed
  // with "UNIQUE constraint failed: categories.id" whenever a menu was already there.
  for (const table of ['item_images', 'item_ingredients', 'item_allergens', 'items', 'categories']) {
    await tx.run(`DELETE FROM ${table}`)
  }

  const r = data.restaurant
  const logoId = r.logo ? await resolveAsset(tx, r.logo, 'logo') : null
  const coverId = r.cover ? await resolveAsset(tx, r.cover, 'image') : null
  await tx.run(
    `INSERT INTO restaurant (id, name, tagline, logo_asset_id, cover_asset_id, primary_color, accent_color, currency_code, currency_symbol,
       welcome_title, welcome_message, address, phone, i18n, updated_at)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, tagline=excluded.tagline, logo_asset_id=excluded.logo_asset_id,
       cover_asset_id=excluded.cover_asset_id, primary_color=excluded.primary_color, accent_color=excluded.accent_color,
       currency_code=excluded.currency_code, currency_symbol=excluded.currency_symbol, welcome_title=excluded.welcome_title,
       welcome_message=excluded.welcome_message, address=excluded.address, phone=excluded.phone, i18n=excluded.i18n,
       updated_at=excluded.updated_at`,
    [r.name, r.tagline, logoId, coverId, r.primaryColor, r.accentColor, r.currencyCode, r.currencySymbol, r.welcomeTitle, r.welcomeMessage, r.address, r.phone, JSON.stringify(r.i18n), now],
  )

  for (const [idx, c] of data.categories.entries()) {
    const imageId = c.image ? await resolveAsset(tx, c.image, 'image') : null
    await tx.run(
      'INSERT INTO categories (id, name, description, image_asset_id, sort_order, is_active, i18n, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [c.id, c.name, c.description, imageId, idx, c.isActive ? 1 : 0, JSON.stringify(c.i18n), now, now],
    )
  }

  for (const [idx, i] of data.items.entries()) {
    const imageIds: string[] = []
    for (const p of i.images) imageIds.push(await resolveAsset(tx, p, 'image'))
    const modelId = i.model ? await resolveAsset(tx, i.model, 'model') : null
    await tx.run(
      `INSERT INTO items (id, category_id, name, short_desc, description, price_minor, diet, spice_level, prep_time_min, serves, calories,
         is_bestseller, is_available, is_active, sort_order, thumbnail_asset_id, model_asset_id, model_config, i18n, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        i.id, i.categoryId, i.name, i.shortDesc, i.description, i.priceMinor, i.diet, i.spiceLevel,
        i.prepTimeMin ?? null, i.serves ?? null, i.calories ?? null,
        i.isBestseller ? 1 : 0, i.isAvailable ? 1 : 0, i.isActive ? 1 : 0, idx,
        imageIds[0] ?? null, modelId, JSON.stringify(i.modelConfig), JSON.stringify(i.i18n), now, now,
      ],
    )
    for (const [k, assetId] of imageIds.entries()) {
      await tx.run('INSERT OR IGNORE INTO item_images (item_id, asset_id, sort_order) VALUES (?, ?, ?)', [i.id, assetId, k])
    }
    for (const [k, ing] of i.ingredients.entries()) {
      const name = typeof ing === 'string' ? ing : ing.name
      const i18n = typeof ing === 'string' ? {} : ing.i18n
      await tx.run('INSERT INTO item_ingredients (item_id, name, i18n, sort_order) VALUES (?, ?, ?, ?)', [i.id, name, JSON.stringify(i18n), k])
    }
    for (const a of new Set(i.allergens)) {
      await tx.run('INSERT INTO item_allergens (item_id, allergen_id) VALUES (?, ?)', [i.id, a])
    }
  }
}
