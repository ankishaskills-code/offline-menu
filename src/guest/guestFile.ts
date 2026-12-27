import { z } from 'zod'
import { MenuDataSchema, type MenuData } from '../data/menuData'
import { DEFAULT_SETTINGS, type Settings } from '../data/settings'
import type { Allergen, Asset, Menu, MenuItem } from '../data/types'

/*
 * The QR menu reads one published file per restaurant: `menu.json`.
 *
 * It is the same portable menu format as a menu package (menuData.ts), plus what a phone needs
 * that a tablet makes itself: the turning-dish picture sheets (made once when the menu is
 * published) and the allergen list. File paths are relative to menu.json, or full https URLs.
 *
 * Phase 1 serves a demo file as a static page; from Phase 2 the restaurant dashboard publishes it.
 */

export const GUEST_FORMAT = 'menu3d-guest/1'

const AllergenSchema = z.object({ id: z.string(), name: z.string(), icon: z.string().default(''), i18n: z.record(z.string(), z.record(z.string(), z.string())).default({}) })

export const GuestFileSchema = z.object({
  format: z.literal(GUEST_FORMAT),
  publishedAt: z.string().default(''),
  menu: MenuDataSchema,
  /** item id → sprite sheet (24 pictures of the dish turning) */
  spins: z.record(z.string(), z.string()).default({}),
  /** photo → its small copy for menu cards (so the menu opens fast on mobile data) */
  thumbs: z.record(z.string(), z.string()).default({}),
  allergens: z.array(AllergenSchema).default([]),
  settings: z
    .object({
      languages: z.array(z.enum(['en', 'hi'])).min(1).default(['en', 'hi']),
      defaultLanguage: z.enum(['en', 'hi']).default('en'),
      showPrepTime: z.boolean().default(true),
      showAllergens: z.boolean().default(true),
      spinCards: z.boolean().default(true),
    })
    .default({ languages: ['en', 'hi'], defaultLanguage: 'en', showPrepTime: true, showAllergens: true, spinCards: true }),
})

export type GuestFile = z.input<typeof GuestFileSchema>

export interface GuestMenu {
  menu: Menu
  settings: Settings
  /** item id → absolute URL of its turning sheet */
  spins: Record<string, string>
}

const mimeOf = (path: string) => {
  const ext = path.split(/[?#]/)[0].split('.').pop()?.toLowerCase() ?? ''
  return ext === 'svg' ? 'image/svg+xml' : ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'glb' ? 'model/gltf-binary' : ext === 'gltf' ? 'model/gltf+json' : 'image/jpeg'
}

/** Turns a published file into the in-memory menu the shared screens (detail, 3D viewer) use. */
export function toGuestMenu(input: unknown, fileUrl: string): GuestMenu {
  const file = GuestFileSchema.parse(input)
  const data = file.menu
  const assets: Record<string, Asset> = {}
  // Photos, models and turning sheets may only come from where the menu itself came from (our
  // storage) or this site: a link to anywhere else in a menu file is ignored, never loaded
  const allowed = new Set([new URL(fileUrl).origin, typeof location === 'undefined' ? '' : location.origin])
  const safe = (path: string): string | null => {
    try {
      const u = new URL(path, fileUrl)
      return (u.protocol === 'https:' || u.protocol === 'http:') && allowed.has(u.origin) ? u.href : null
    } catch {
      return null
    }
  }
  const asset = (path: string | undefined, kind: Asset['kind']): string | null => {
    if (!path) return null
    const url = safe(path)
    if (!url) return null
    if (!assets[url]) {
      const small = file.thumbs[path]
      const thumbUrl = small ? safe(small) : null
      if (thumbUrl) assets[thumbUrl] = { id: thumbUrl, kind: 'thumb', storage: 'bundled', relPath: thumbUrl, mime: mimeOf(small), sizeBytes: 0, thumbAssetId: null }
      assets[url] = { id: url, kind, storage: 'bundled', relPath: url, mime: mimeOf(path), sizeBytes: 0, thumbAssetId: thumbUrl }
    }
    return url
  }

  const r = data.restaurant
  const items: MenuItem[] = data.items
    .filter((i) => i.isActive)
    .map((i, idx) => {
      const imageAssetIds = i.images.map((p) => asset(p, 'image')!).filter(Boolean)
      return {
        id: i.id,
        categoryId: i.categoryId,
        name: i.name,
        shortDesc: i.shortDesc,
        description: i.description,
        priceMinor: i.priceMinor,
        diet: i.diet,
        spiceLevel: i.spiceLevel as MenuItem['spiceLevel'],
        prepTimeMin: i.prepTimeMin ?? null,
        serves: i.serves ?? null,
        calories: i.calories ?? null,
        isBestseller: i.isBestseller,
        isAvailable: i.isAvailable,
        isActive: true,
        sortOrder: idx,
        thumbnailAssetId: imageAssetIds[0] ?? null,
        modelAssetId: asset(i.model, 'model'),
        modelConfig: i.modelConfig as MenuItem['modelConfig'],
        photoMotion: i.photoMotion,
        variants: i.variants,
        i18n: i.i18n,
        imageAssetIds,
        ingredients: i.ingredients.map((g) => (typeof g === 'string' ? { name: g, i18n: {} } : g)),
        allergenIds: [...new Set(i.allergens)],
      }
    })

  const menu: Menu = {
    restaurant: {
      name: r.name,
      tagline: r.tagline,
      logoAssetId: asset(r.logo, 'logo'),
      coverAssetId: asset(r.cover, 'image'),
      primaryColor: r.primaryColor,
      accentColor: r.accentColor,
      currencyCode: r.currencyCode,
      currencySymbol: r.currencySymbol,
      welcomeTitle: r.welcomeTitle,
      welcomeMessage: r.welcomeMessage,
      address: r.address,
      phone: r.phone,
      i18n: r.i18n,
    },
    categories: data.categories
      .filter((c) => c.isActive)
      .map((c, idx) => ({ id: c.id, name: c.name, description: c.description, imageAssetId: asset(c.image, 'image'), sortOrder: idx, isActive: true, i18n: c.i18n })),
    items,
    allergens: file.allergens as Allergen[],
    offers: data.offers.filter((o) => o.isActive),
    assets,
  }

  const s = file.settings
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    'ui.languages': s.languages,
    'ui.defaultLanguage': s.defaultLanguage,
    'ui.showPrepTime': s.showPrepTime,
    'ui.showAllergens': s.showAllergens,
    'menu.spinCards': s.spinCards,
    'welcome.enabled': false,
    'kiosk.level': 'off',
  }

  const spins: Record<string, string> = {}
  for (const [id, p] of Object.entries(file.spins)) {
    const url = safe(p)
    if (url) spins[id] = url
  }
  return { menu, settings, spins }
}

/** Builds a publishable file from a menu (used by the demo build tool, later by the dashboard). */
export function makeGuestFile(menu: MenuData, extra: Omit<GuestFile, 'format' | 'menu'> = {}): GuestFile {
  return { format: GUEST_FORMAT, menu, ...extra }
}
