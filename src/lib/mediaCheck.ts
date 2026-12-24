/**
 * Checks and resizing for photos and 3D models, shared by the tablet Admin and the online
 * dashboard. No database or file storage here.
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

export async function decode(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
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
export async function resize(src: ImageBitmap | HTMLImageElement, max: number, keepAlpha: boolean): Promise<{ blob: Blob; width: number; height: number }> {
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
