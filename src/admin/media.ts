import type { Database } from '../data/database'
import { findAssetBySha, registerAsset } from '../data/repos/adminRepo'
import { writeDeviceFile } from '../data/storage'
import { uuid } from '../lib/util'
import { MAX_PHOTO_BYTES, MediaError, WARN_TRIANGLES, checkModelBytes, decode, resize, sha256, sniffPhoto } from '../lib/mediaCheck'

export { MAX_PHOTO_BYTES, MAX_MODEL_BYTES, WARN_MODEL_BYTES, WARN_TRIANGLES, MediaError, sha256, sniffPhoto, checkModelBytes } from '../lib/mediaCheck'
export type { PhotoFormat, ModelCheck } from '../lib/mediaCheck'

/**
 * Importing photos and 3D models picked in Admin (from the tablet, a USB drive or SD card).
 * Files are checked by their content, not just their name, before anything is saved.
 */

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
