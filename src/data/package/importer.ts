import { sha256 } from '@noble/hashes/sha2.js'
import type { Database } from '../database'
import { checkMenuData, MenuDataSchema, replaceMenu, type ParsedMenuData } from '../menuData'
import { removeUnusedAssets } from '../repos/adminRepo'
import { SettingsSchema } from '../settings'
import { uuid, nowIso } from '../../lib/util'
import type { FileStore } from './fileStore'
import type { Progress } from './exporter'
import {
  ASSET_PATH, LOCAL_ONLY_SETTINGS, MAX_IMAGE_BYTES, MAX_MODEL_BYTES, MAX_PACKAGE_BYTES, ManifestSchema, PACKAGE_FORMAT, PACKAGE_VERSION, PackageError,
  mimeForPath, sha256Hex, type Manifest, type ManifestAsset,
} from './format'
import { readZipEntries, readZipEntry, readZipText, ZipError, type ZipEntry } from './zip'

export interface PackageInfo {
  manifest: Manifest
  menu: ParsedMenuData
  settings: Record<string, unknown> | null
  entries: Map<string, ZipEntry>
  totalBytes: number
  warnings: string[]
}

const parseJson = (text: string, name: string) => {
  try {
    return JSON.parse(text)
  } catch {
    throw new PackageError(`${name} in the package is not valid JSON.`)
  }
}

/**
 * Step 1: reads and checks a package without changing anything on the tablet.
 * Throws PackageError with plain-language problems if it can't be used.
 */
export async function inspectPackage(db: Database, file: Blob): Promise<PackageInfo> {
  if (file.size > MAX_PACKAGE_BYTES) throw new PackageError('The package is larger than 2 GB.')
  let entries: ZipEntry[]
  try {
    entries = await readZipEntries(file)
  } catch (err) {
    throw new PackageError(err instanceof ZipError ? err.message : 'This file could not be read as a ZIP package.')
  }
  const byName = new Map<string, ZipEntry>()
  const warnings: string[] = []
  let ignored = 0
  for (const e of entries) {
    if (e.name.endsWith('/')) continue
    if (byName.has(e.name)) throw new PackageError(`The package contains "${e.name}" twice.`)
    if (['manifest.json', 'menu.json', 'settings.json'].includes(e.name) || ASSET_PATH.test(e.name)) byName.set(e.name, e)
    else ignored++
  }
  if (ignored) warnings.push(`${ignored} unrelated file(s) in the ZIP will be ignored.`)

  const textOf = async (name: string, max: number) => {
    const e = byName.get(name)
    if (!e) return null
    try {
      return await readZipText(file, e, max)
    } catch (err) {
      throw new PackageError(err instanceof ZipError ? err.message : `${name} could not be read.`)
    }
  }

  const manifestText = await textOf('manifest.json', 4 * 1024 * 1024)
  if (manifestText === null) throw new PackageError('This ZIP is not a menu package (manifest.json is missing). Make packages with Export on a tablet.')
  const rawManifest = parseJson(manifestText, 'manifest.json')
  if (rawManifest?.format !== PACKAGE_FORMAT) throw new PackageError('This ZIP is not a menu package from this app.')
  if (Number(rawManifest.version) > PACKAGE_VERSION) throw new PackageError('This package was made by a newer version of the app. Update the app on this tablet first.')
  const m = ManifestSchema.safeParse(rawManifest)
  if (!m.success) throw new PackageError('The package description (manifest.json) is damaged.', m.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`))
  const manifest = m.data

  const menuText = await textOf('menu.json', 8 * 1024 * 1024)
  if (menuText === null) throw new PackageError('menu.json is missing from the package.')
  if (sha256Hex(sha256(new TextEncoder().encode(menuText))) !== manifest.menuSha256) throw new PackageError('menu.json was changed or damaged after the package was made.')
  const parsed = MenuDataSchema.safeParse(parseJson(menuText, 'menu.json'))
  if (!parsed.success) {
    throw new PackageError('The menu inside the package has problems.', parsed.error.issues.slice(0, 10).map((i) => `${i.path.join(' › ')}: ${i.message}`))
  }
  const menu = parsed.data
  const allergens = await db.query<{ id: string }>('SELECT id FROM allergens')
  const problems = checkMenuData(menu, new Set(allergens.map((a) => a.id)))

  // Every file the menu points to must be in the package, with the right size
  const assets = new Map(manifest.assets.map((a) => [a.path, a]))
  if (assets.size !== manifest.assets.length) problems.push('The package lists a file twice.')
  const referenced = [
    menu.restaurant.logo, menu.restaurant.cover, ...menu.categories.map((c) => c.image), ...menu.items.flatMap((i) => [...i.images, i.model]),
  ].filter((x): x is string => !!x)
  for (const p of new Set(referenced)) if (!assets.has(p)) problems.push(`The menu uses "${p}" but it is not in the package.`)
  let totalBytes = 0
  for (const a of manifest.assets) {
    const e = byName.get(a.path)
    if (!e) problems.push(`"${a.path}" is missing from the ZIP.`)
    else if (e.size !== a.size) problems.push(`"${a.path}" has the wrong size.`)
    if (a.thumb && !assets.has(a.thumb)) problems.push(`The small copy of "${a.path}" is missing.`)
    if (a.kind === 'model' && a.size > MAX_MODEL_BYTES) problems.push(`3D model "${a.originalName || a.path}" is over 60 MB.`)
    if (a.kind !== 'model' && a.size > MAX_IMAGE_BYTES) problems.push(`Photo "${a.originalName || a.path}" is over 25 MB.`)
    if ((a.kind === 'model') !== a.path.startsWith('assets/models/')) problems.push(`"${a.path}" is in the wrong folder.`)
    totalBytes += a.size
  }
  if (problems.length) throw new PackageError('The package cannot be used.', problems.slice(0, 12))

  let settings: Record<string, unknown> | null = null
  const settingsText = await textOf('settings.json', 256 * 1024)
  if (settingsText !== null) {
    if (manifest.settingsSha256 && sha256Hex(sha256(new TextEncoder().encode(settingsText))) !== manifest.settingsSha256) {
      warnings.push('The settings in the package were damaged and will not be used.')
    } else {
      settings = cleanSettings(parseJson(settingsText, 'settings.json'))
    }
  }
  return { manifest, menu, settings, entries: byName, totalBytes, warnings }
}

/** Keeps only known, valid settings, never this tablet's own role/table. */
function cleanSettings(raw: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!raw || typeof raw !== 'object') return out
  const shape = SettingsSchema.shape as Record<string, { safeParse(v: unknown): { success: boolean; data?: unknown } }>
  for (const [k, v] of Object.entries(raw)) {
    if (LOCAL_ONLY_SETTINGS.includes(k) || !shape[k]) continue
    const r = shape[k].safeParse(v)
    if (r.success) out[k] = r.data
  }
  return out
}

const startsWith = (b: Uint8Array, s: number[]) => s.every((x, i) => b[i] === x)

/** The first bytes must match the file type (a renamed .exe is not a photo). */
function looksRight(path: string, head: Uint8Array): boolean {
  const ext = path.split('.').pop()!.toLowerCase()
  if (ext === 'jpg' || ext === 'jpeg') return startsWith(head, [0xff, 0xd8, 0xff])
  if (ext === 'png') return startsWith(head, [0x89, 0x50, 0x4e, 0x47])
  if (ext === 'webp') return startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head.subarray(8), [0x57, 0x45, 0x42, 0x50])
  if (ext === 'glb') return startsWith(head, [0x67, 0x6c, 0x54, 0x46]) // "glTF"
  const text = new TextDecoder().decode(head).replace(/^\uFEFF/, '').trimStart()
  if (ext === 'gltf') return text.startsWith('{')
  if (ext === 'svg') return text.startsWith('<')
  return false
}

const defaultKey = (a: ManifestAsset) => (a.kind === 'logo' ? `${a.sha256}:logo` : a.kind === 'thumb' ? `${a.sha256}:thumb` : a.sha256)

export interface ApplyOptions {
  applySettings: boolean
  onProgress?: Progress
}

/**
 * Step 2 (after the person confirmed): copies the files in, then replaces the menu in one
 * database transaction. If anything fails, the current menu stays exactly as it was.
 * The caller makes a backup first.
 */
export async function applyPackage(db: Database, store: FileStore, file: Blob, info: PackageInfo, opts: ApplyOptions): Promise<void> {
  const ids = new Map<string, string>() // package path → asset id
  const newRows: { id: string; a: ManifestAsset; relPath: string; key: string }[] = []
  const staged: string[] = [] // files written so far, removed again on failure
  const byKey = new Map<string, string>()
  const total = info.manifest.assets.length
  // Thumbnails first so photos can point to them
  const order = [...info.manifest.assets].sort((x, y) => Number(y.kind === 'thumb') - Number(x.kind === 'thumb'))

  try {
    for (const [n, a] of order.entries()) {
      opts.onProgress?.('Checking and copying files', n, total)
      const key = a.key ?? defaultKey(a)
      const existing = byKey.get(key) ?? (await db.get<{ id: string }>('SELECT id FROM assets WHERE sha256 = ?', [key]))?.id
      if (existing) {
        ids.set(a.path, existing)
        continue
      }
      const entry = info.entries.get(a.path)!
      const ext = a.path.split('.').pop()!.toLowerCase()
      const folder = a.kind === 'model' ? 'models' : 'images'
      const relPath = `assets/${folder}/${uuid()}.${ext}`
      const out = await store.writer(relPath)
      staged.push(relPath)
      const hash = sha256.create()
      let first = true
      try {
        for await (const c of readZipEntry(file, entry)) {
          if (first && !looksRight(a.path, c.subarray(0, 16))) throw new PackageError(`"${a.originalName || a.path}" is not the kind of file its name says.`)
          first = false
          hash.update(c)
          await out.write(c)
        }
        await out.close()
      } catch (err) {
        await out.abort()
        if (err instanceof ZipError) throw new PackageError(err.message)
        throw err
      }
      if (sha256Hex(hash.digest()) !== a.sha256) throw new PackageError(`"${a.originalName || a.path}" is damaged (checksum mismatch). Copy the package again.`)
      const id = uuid()
      ids.set(a.path, id)
      byKey.set(key, id)
      newRows.push({ id, a, relPath, key })
    }

    opts.onProgress?.('Replacing the menu', total, total)
    await db.transaction(async (tx) => {
      for (const { id, a, relPath, key } of newRows) {
        await tx.run(
          `INSERT INTO assets (id, kind, storage, rel_path, mime, size_bytes, sha256, width, height, triangle_count, original_name, thumb_asset_id, created_at)
           VALUES (?, ?, 'device', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, a.kind, relPath, mimeForPath(a.path), a.size, key, a.width, a.height, a.triangles, a.originalName, a.thumb ? (ids.get(a.thumb) ?? null) : null, nowIso()],
        )
      }
      await replaceMenu(tx, info.menu, async (_tx, path) => {
        const id = ids.get(path)
        if (!id) throw new PackageError(`Missing file ${path}`)
        return id
      })
      // Menu cards use the small copy of the first photo
      await tx.run('UPDATE items SET thumbnail_asset_id = COALESCE((SELECT thumb_asset_id FROM assets WHERE assets.id = items.thumbnail_asset_id), thumbnail_asset_id)')
      if (opts.applySettings && info.settings) {
        for (const [k, v] of Object.entries(info.settings)) {
          await tx.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [k, JSON.stringify(v)])
        }
      }
      await tx.run("INSERT INTO settings (key, value) VALUES ('demo.version', '\"custom\"') ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    })
  } catch (err) {
    for (const p of staged) await store.remove(p).catch(() => undefined)
    throw err
  }
  // Old photos and models that the new menu doesn't use
  await removeUnusedAssets(db).catch(() => undefined)
}
