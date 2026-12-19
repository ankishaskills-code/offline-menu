import { sha256 } from '@noble/hashes/sha2.js'
import type { Database } from '../database'
import { MenuDataSchema, type MenuData } from '../menuData'
import { loadMenu } from '../repos/menuRepo'
import { loadSettings } from '../settings'
import type { Asset, Menu } from '../types'
import { APP_VERSION } from '../../lib/version'
import type { FileStore } from './fileStore'
import { LOCAL_ONLY_SETTINGS, PACKAGE_FORMAT, PACKAGE_VERSION, PackageError, sha256Hex, type Manifest, type ManifestAsset } from './format'
import { blobChunks, ZipWriter } from './zip'

export interface ExportResult {
  size: number
  items: number
  warnings: string[]
}

export type Progress = (stage: string, done: number, total: number) => void

const safeName = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, '_').slice(-100)
const extOf = (relPath: string) => (relPath.split('.').pop() ?? '').toLowerCase()

/**
 * Writes the whole menu (hidden dishes included), its photos and 3D models, and the
 * settings into a ZIP at `outPath` in the tablet's private storage.
 */
export async function exportPackage(
  db: Database,
  store: FileStore,
  outPath: string,
  opts: { kind: 'export' | 'backup'; onProgress?: Progress } = { kind: 'export' },
): Promise<ExportResult> {
  const menu = await loadMenu(db, { includeHidden: true })
  if (!menu) throw new PackageError('There is no menu to export yet.')
  const settings = await loadSettings(db)
  const warnings: string[] = []

  // Which files the menu uses
  const wanted = new Map<string, Asset>()
  const want = (id: string | null | undefined) => {
    const a = id ? menu.assets[id] : undefined
    if (!a) return
    wanted.set(a.id, a)
    const t = a.thumbAssetId ? menu.assets[a.thumbAssetId] : undefined
    if (t) wanted.set(t.id, t)
  }
  want(menu.restaurant.logoAssetId)
  want(menu.restaurant.coverAssetId)
  for (const c of menu.categories) want(c.imageAssetId)
  for (const i of menu.items) {
    i.imageAssetIds.forEach(want)
    want(i.modelAssetId)
  }

  const writer = new ZipWriter(await store.writer(outPath))
  try {
    const paths = new Map<string, string>() // asset id → path in package
    const manifestAssets: ManifestAsset[] = []
    const list = [...wanted.values()].sort((a, b) => (a.kind === 'thumb' ? -1 : 0) - (b.kind === 'thumb' ? -1 : 0))
    for (const [n, a] of list.entries()) {
      opts.onProgress?.('Packing photos and 3D models', n, list.length)
      const folder = a.kind === 'model' ? 'models' : a.kind === 'thumb' ? 'thumbs' : 'images'
      const path = `assets/${folder}/${safeName(a.id)}.${extOf(a.relPath)}`
      let blob: Blob
      try {
        blob = await store.read(a.storage, a.relPath)
      } catch {
        warnings.push(`A ${a.kind === 'model' ? '3D model' : 'photo'} file was missing on this tablet and was left out.`)
        continue
      }
      if (!blob.size) continue
      const hash = sha256.create()
      async function* hashed() {
        for await (const c of blobChunks(blob)) {
          hash.update(c)
          yield c
        }
      }
      await writer.add(path, hashed())
      paths.set(a.id, path)
      const extra = await db.get<{ sha256: string | null; width: number | null; height: number | null; triangle_count: number | null; original_name: string }>(
        'SELECT sha256, width, height, triangle_count, original_name FROM assets WHERE id = ?',
        [a.id],
      )
      manifestAssets.push({
        path, kind: a.kind, size: blob.size, sha256: sha256Hex(hash.digest()), key: extra?.sha256 ?? null,
        width: extra?.width ?? null, height: extra?.height ?? null, triangles: extra?.triangle_count ?? null,
        originalName: extra?.original_name ?? '', thumb: null,
      })
    }
    for (const m of manifestAssets) {
      const a = list.find((x) => paths.get(x.id) === m.path)
      if (a?.thumbAssetId) m.thumb = paths.get(a.thumbAssetId) ?? null
    }

    opts.onProgress?.('Writing menu', list.length, list.length)
    const data = menuToData(menu, paths)
    const parsed = MenuDataSchema.safeParse(data)
    if (!parsed.success) {
      throw new PackageError('Some menu text is too long or invalid, so the package could not be made.', parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(' › ')}: ${i.message}`))
    }
    const menuBytes = new TextEncoder().encode(JSON.stringify(data, null, 1))
    await writer.add('menu.json', menuBytes, true)

    const portable = Object.fromEntries(Object.entries(settings).filter(([k]) => !LOCAL_ONLY_SETTINGS.includes(k)))
    const settingsBytes = new TextEncoder().encode(JSON.stringify(portable, null, 1))
    await writer.add('settings.json', settingsBytes, true)

    const manifest: Manifest = {
      format: PACKAGE_FORMAT,
      version: PACKAGE_VERSION,
      kind: opts.kind,
      createdAt: new Date().toISOString(),
      appVersion: APP_VERSION,
      restaurantName: menu.restaurant.name,
      counts: {
        categories: menu.categories.length,
        items: menu.items.length,
        images: manifestAssets.filter((a) => a.kind === 'image' || a.kind === 'logo').length,
        models: manifestAssets.filter((a) => a.kind === 'model').length,
      },
      menuSha256: sha256Hex(sha256(menuBytes)),
      settingsSha256: sha256Hex(sha256(settingsBytes)),
      assets: manifestAssets,
    }
    await writer.add('manifest.json', new TextEncoder().encode(JSON.stringify(manifest, null, 1)), true)
    const size = await writer.finish()
    return { size, items: menu.items.length, warnings }
  } catch (err) {
    await writer.abort().catch(() => undefined)
    throw err
  }
}

function menuToData(menu: Menu, paths: Map<string, string>): MenuData {
  const p = (id: string | null | undefined) => (id ? paths.get(id) : undefined)
  const r = menu.restaurant
  return {
    restaurant: {
      name: r.name, tagline: r.tagline, logo: p(r.logoAssetId), cover: p(r.coverAssetId), primaryColor: r.primaryColor, accentColor: r.accentColor,
      currencyCode: r.currencyCode, currencySymbol: r.currencySymbol, welcomeTitle: r.welcomeTitle, welcomeMessage: r.welcomeMessage,
      address: r.address, phone: r.phone, i18n: r.i18n,
    },
    categories: menu.categories.map((c) => ({ id: c.id, name: c.name, description: c.description, image: p(c.imageAssetId), isActive: c.isActive, i18n: c.i18n })),
    items: menu.items.map((i) => ({
      id: i.id, categoryId: i.categoryId, name: i.name, shortDesc: i.shortDesc, description: i.description, priceMinor: i.priceMinor, diet: i.diet,
      spiceLevel: i.spiceLevel, prepTimeMin: i.prepTimeMin, serves: i.serves || null, calories: i.calories, isBestseller: i.isBestseller,
      isAvailable: i.isAvailable, isActive: i.isActive,
      images: i.imageAssetIds.map((id) => paths.get(id)).filter((x): x is string => !!x),
      model: p(i.modelAssetId), modelConfig: i.modelConfig,
      ingredients: i.ingredients.map((g) => ({ name: g.name, i18n: g.i18n })),
      allergens: i.allergenIds, i18n: i.i18n,
    })),
  }
}
