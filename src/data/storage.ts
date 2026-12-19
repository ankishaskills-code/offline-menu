import { Capacitor } from '@capacitor/core'
import type { Asset } from './types'

/**
 * Where files live:
 *  - bundled: inside the APK (demo menu), served from the app's own origin
 *  - device:  app-private storage on the tablet (photos and 3D models the restaurant adds)
 * Both are served from https://localhost, so nothing touches the network.
 *
 * In browser development, "device" files are kept in IndexedDB instead.
 */
let dataDirUri: string | null = null
const webUrls = new Map<string, string>() // relPath → blob: URL (browser only)
const native = () => Capacitor.isNativePlatform()

export async function initStorage(): Promise<void> {
  if (native()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem')
    for (const dir of ['assets/images', 'assets/models', 'backups', 'staging']) {
      await Filesystem.mkdir({ path: dir, directory: Directory.Data, recursive: true }).catch(() => undefined)
    }
    dataDirUri = (await Filesystem.getUri({ path: '', directory: Directory.Data })).uri
    return
  }
  if (typeof indexedDB === 'undefined') return
  for (const [path, blob] of await idbAll()) webUrls.set(path, URL.createObjectURL(blob))
}

export function assetUrl(asset: Asset | undefined | null): string | null {
  if (!asset) return null
  if (asset.storage === 'bundled') return asset.relPath
  if (!native()) return webUrls.get(asset.relPath) ?? null
  if (!dataDirUri) return null
  return Capacitor.convertFileSrc(`${dataDirUri.replace(/\/$/, '')}/${asset.relPath}`)
}

/** Saves a file into the tablet's private storage. Large files are written in chunks to keep memory low. */
export async function writeDeviceFile(relPath: string, blob: Blob): Promise<void> {
  if (!native()) {
    await idbPut(relPath, blob)
    const old = webUrls.get(relPath)
    if (old) URL.revokeObjectURL(old)
    webUrls.set(relPath, URL.createObjectURL(blob))
    return
  }
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const CHUNK = 3 * 1024 * 1024 // multiple of 3 so base64 chunks join cleanly
  for (let offset = 0; offset < blob.size || offset === 0; offset += CHUNK) {
    const data = await blobToBase64(blob.slice(offset, offset + CHUNK))
    if (offset === 0) await Filesystem.writeFile({ path: relPath, data, directory: Directory.Data, recursive: true })
    else await Filesystem.appendFile({ path: relPath, data, directory: Directory.Data })
    if (blob.size === 0) break
  }
}

export async function deleteDeviceFile(relPath: string): Promise<void> {
  if (!native()) {
    if (typeof indexedDB === 'undefined') return // unit tests
    await idbDelete(relPath)
    const url = webUrls.get(relPath)
    if (url) URL.revokeObjectURL(url)
    webUrls.delete(relPath)
    return
  }
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  await Filesystem.deleteFile({ path: relPath, directory: Directory.Data }).catch(() => undefined)
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).slice(String(r.result).indexOf(',') + 1))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })
}

/* ---- IndexedDB (browser development only) ---- */

function idb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('tablet-menu-files', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('files')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
async function idbPut(key: string, blob: Blob) {
  const db = await idb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite')
    tx.objectStore('files').put(blob, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
async function idbDelete(key: string) {
  const db = await idb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('files', 'readwrite')
    tx.objectStore('files').delete(key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
async function idbAll(): Promise<[string, Blob][]> {
  const db = await idb()
  return new Promise((resolve, reject) => {
    const out: [string, Blob][] = []
    const req = db.transaction('files').objectStore('files').openCursor()
    req.onsuccess = () => {
      const c = req.result
      if (!c) return resolve(out)
      out.push([String(c.key), c.value as Blob])
      c.continue()
    }
    req.onerror = () => reject(req.error)
  })
}
