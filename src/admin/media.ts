import type { Database } from '../data/database'
import { findAssetBySha, registerAsset } from '../data/repos/adminRepo'
import { writeDeviceFile } from '../data/storage'
import { uuid } from '../lib/util'

/**
 * Importing photos and 3D models picked in Admin (from the tablet, a USB drive or SD card).
 * Files are checked by their content, not just their name, before anything is saved.
 */

export const MAX_PHOTO_BYTES = 25 * 1024 * 1024
export const MAX_MODEL_BYTES = 60 * 1024 * 1024
export const WARN_MODEL_BYTES = 10 * 1024 * 1024
export const WARN_TRIANGLES = 100_000

export class MediaError extends Error {}

export async function sha256(data: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', data)
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export type PhotoFormat = 'jpeg' | 'png' | 'webp'

/** Identifies a photo by its first bytes. */
export function sniffPhoto(bytes: Uint8Array): PhotoFormat | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'png'
  const ascii = (a: number, b: number) => String.fromCharCode(...bytes.slice(a, b))
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  return null
}

export interface ModelCheck {
  format: 'glb' | 'gltf'
  warnings: string[]
}

/**
 * Checks a 3D model file: a binary GLB (glTF 2.0), or a .gltf with everything embedded.
 * A .gltf that points to separate .bin or texture files can't work as a single file.
 */
export function checkModelBytes(buf: ArrayBuffer, fileName: string): ModelCheck {
  const warnings: string[] = []
  if (buf.byteLength > MAX_MODEL_BYTES) throw new MediaError(`Model is ${(buf.byteLength / 1048576).toFixed(0)} MB. The limit is ${MAX_MODEL_BYTES / 1048576} MB; compress it first (see README).`)
  if (buf.byteLength > WARN_MODEL_BYTES) warnings.push(`Large file (${(buf.byteLength / 1048576).toFixed(1)} MB): it may open slowly on budget tablets. Under 8 MB is best.`)
  const v = new DataView(buf)
  if (buf.byteLength >= 12 && v.getUint32(0, true) === 0x46546c67 /* 'glTF' */) {
    if (v.getUint32(4, true) !== 2) throw new MediaError('Only glTF 2.0 models are supported.')
    if (v.getUint32(8, true) !== buf.byteLength) throw new MediaError('The GLB file is damaged or incomplete.')
    return { format: 'glb', warnings }
  }
  if (!/\.gltf$/i.test(fileName)) throw new MediaError('This is not a GLB/GLTF 3D model.')
  let json: { asset?: { version?: string }; buffers?: { uri?: string }[]; images?: { uri?: string }[] }
  try {
    json = JSON.parse(new TextDecoder().decode(buf))
  } catch {
    throw new MediaError('The .gltf file is not valid.')
  }
  if (!json.asset?.version?.startsWith('2')) throw new MediaError('Only glTF 2.0 models are supported.')
  const external = [...(json.buffers ?? []), ...(json.images ?? [])].filter((x) => x.uri && !x.uri.startsWith('data:'))
  if (external.length) throw new MediaError('This .gltf needs separate files (.bin / textures). Export it as a single .glb instead.')
  return { format: 'gltf', warnings }
}

/* ---------------- Photos ---------------- */

async function decode(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(blob)
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Resizes to fit `max` pixels and encodes as WebP (JPEG if the WebView can't make WebP). */
async function resize(src: ImageBitmap | HTMLImageElement, max: number, keepAlpha: boolean): Promise<{ blob: Blob; width: number; height: number }> {
  const w0 = 'naturalWidth' in src ? src.naturalWidth : src.width
  const h0 = 'naturalHeight' in src ? src.naturalHeight : src.height
  const scale = Math.min(1, max / Math.max(w0, h0))
  const width = Math.max(1, Math.round(w0 * scale))
  const height = Math.max(1, Math.round(h0 * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(src, 0, 0, width, height)
  const toBlob = (type: string, q: number) => new Promise<Blob | null>((res) => canvas.toBlob(res, type, q))
  let blob = await toBlob('image/webp', 0.85)
  if (!blob || blob.type !== 'image/webp') blob = await toBlob(keepAlpha ? 'image/png' : 'image/jpeg', 0.86)
  if (!blob) throw new MediaError('Could not process this photo.')
  canvas.width = canvas.height = 0 // free the bitmap memory now
  return { blob, width, height }
}

const ext = (mime: string) => (mime === 'image/webp' ? 'webp' : mime === 'image/png' ? 'png' : 'jpg')

/**
 * Saves a photo: a full-size copy (max 1600 px) for the dish view and a small copy (640 px)
 * for menu cards. The same photo picked twice is stored once.
 */
export async function importPhoto(db: Database, file: File, kind: 'image' | 'logo' = 'image'): Promise<string> {
  if (file.size > MAX_PHOTO_BYTES) throw new MediaError(`Photo is too large (${(file.size / 1048576).toFixed(0)} MB). The limit is 25 MB.`)
  const buf = await file.arrayBuffer()
  const format = sniffPhoto(new Uint8Array(buf, 0, Math.min(16, buf.byteLength)))
  if (!format) throw new MediaError(`"${file.name}" is not a JPEG, PNG or WebP photo.`)
  const hash = await sha256(buf)
  const existing = await findAssetBySha(db, kind === 'logo' ? `${hash}:logo` : hash)
  if (existing) return existing.id

  const bitmap = await decode(new Blob([buf], { type: `image/${format}` }))
  try {
    const keepAlpha = format !== 'jpeg'
    const big = await resize(bitmap, kind === 'logo' ? 512 : 1600, keepAlpha)
    const bigPath = `assets/images/${uuid()}.${ext(big.blob.type)}`
    let thumbId: string | null = null
    if (kind === 'image') {
      const small = await resize(bitmap, 640, keepAlpha)
      const smallPath = `assets/images/${uuid()}.${ext(small.blob.type)}`
      await writeDeviceFile(smallPath, small.blob)
      thumbId = await registerAsset(db, { kind: 'thumb', relPath: smallPath, mime: small.blob.type, sizeBytes: small.blob.size, sha256: `${hash}:thumb`, width: small.width, height: small.height, originalName: file.name })
    }
    await writeDeviceFile(bigPath, big.blob)
    return registerAsset(db, {
      kind, relPath: bigPath, mime: big.blob.type, sizeBytes: big.blob.size, sha256: kind === 'logo' ? `${hash}:logo` : hash,
      width: big.width, height: big.height, originalName: file.name, thumbAssetId: thumbId,
    })
  } finally {
    if ('close' in bitmap) bitmap.close()
  }
}

/* ---------------- 3D models ---------------- */

export interface ImportedModel {
  id: string
  triangles: number
  warnings: string[]
}

/** Checks, test-loads (to count triangles and catch broken files) and saves a 3D model. */
export async function importModel(db: Database, file: File): Promise<ImportedModel> {
  const buf = await file.arrayBuffer()
  const { format, warnings } = checkModelBytes(buf, file.name)
  const { inspectModel } = await import('../viewer/engine')
  let triangles = 0
  try {
    triangles = await inspectModel(buf)
  } catch (err) {
    throw new MediaError(`The 3D model could not be opened: ${err instanceof Error ? err.message : String(err)}`)
  }
  if (triangles === 0) throw new MediaError('The 3D model has no visible surfaces.')
  if (triangles > WARN_TRIANGLES) warnings.push(`${triangles.toLocaleString()} triangles: heavy for budget tablets. Under 50,000 is best.`)

  const hash = await sha256(buf)
  const existing = await findAssetBySha(db, hash)
  if (existing) return { id: existing.id, triangles, warnings }
  const mime = format === 'glb' ? 'model/gltf-binary' : 'model/gltf+json'
  const relPath = `assets/models/${uuid()}.${format}`
  await writeDeviceFile(relPath, new Blob([buf], { type: mime }))
  const id = await registerAsset(db, { kind: 'model', relPath, mime, sizeBytes: buf.byteLength, sha256: hash, triangleCount: triangles, originalName: file.name })
  return { id, triangles, warnings }
}
