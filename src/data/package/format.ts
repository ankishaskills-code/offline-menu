import { z } from 'zod'

/** A menu package is a ZIP: manifest.json + menu.json (+ settings.json) + assets/… */
export const PACKAGE_FORMAT = 'tablet-menu-package'
export const PACKAGE_VERSION = 1

export const MAX_MODEL_BYTES = 60 * 1024 * 1024
export const MAX_IMAGE_BYTES = 25 * 1024 * 1024
export const MAX_PACKAGE_BYTES = 2 * 1024 * 1024 * 1024

export const ASSET_PATH = /^assets\/(images|thumbs|models)\/[A-Za-z0-9_-]{1,100}\.(webp|jpg|jpeg|png|svg|glb|gltf)$/

const Hex = z.string().regex(/^[0-9a-f]{64}$/)

export const ManifestSchema = z.object({
  format: z.literal(PACKAGE_FORMAT),
  version: z.number().int().min(1),
  kind: z.enum(['export', 'backup']),
  createdAt: z.string(),
  appVersion: z.string().default(''),
  restaurantName: z.string().default(''),
  counts: z.object({ categories: z.number().int(), items: z.number().int(), images: z.number().int(), models: z.number().int() }),
  menuSha256: Hex,
  settingsSha256: Hex.optional(),
  assets: z
    .array(
      z.object({
        path: z.string().regex(ASSET_PATH),
        kind: z.enum(['image', 'thumb', 'model', 'logo']),
        size: z.number().int().min(1),
        sha256: Hex,
        /** De-duplication key used on the tablet (same photo imported twice is stored once) */
        key: z.string().max(80).nullable().default(null),
        width: z.number().int().nullable().default(null),
        height: z.number().int().nullable().default(null),
        triangles: z.number().int().nullable().default(null),
        originalName: z.string().max(200).default(''),
        thumb: z.string().regex(ASSET_PATH).nullable().default(null),
      }),
    )
    .max(10000),
})
export type Manifest = z.output<typeof ManifestSchema>
export type ManifestAsset = Manifest['assets'][number]

export const mimeForPath = (p: string): string => {
  const ext = p.split('.').pop()!.toLowerCase()
  return (
    { webp: 'image/webp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', glb: 'model/gltf-binary', gltf: 'model/gltf+json' }[ext] ??
    'application/octet-stream'
  )
}

/** Settings that belong to one tablet and never travel in a package. */
export const LOCAL_ONLY_SETTINGS = ['device.role', 'device.tableLabel', 'device.id', 'lan.key', 'lan.kitchenHost', 'lan.kitchenKey', 'lan.kitchenId', 'lan.kitchenName', 'order.visitId']

export class PackageError extends Error {
  readonly problems: string[]
  constructor(message: string, problems: string[] = []) {
    super(message)
    this.problems = problems
  }
}

export const sha256Hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
