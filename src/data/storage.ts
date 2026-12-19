import { Capacitor } from '@capacitor/core'
import type { Asset } from './types'
import type { FileStore, FileWriter } from './package/fileStore'
import { mimeForPath } from './package/format'

/** Browser only: a blob needs its type (an SVG without one does not show in <img>). */
const typedUrl = (path: string, blob: Blob) => URL.createObjectURL(blob.type ? blob : new Blob([blob], { type: mimeForPath(path) }))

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
    for (const dir of ['assets/images', 'assets/models', 'backups', 'exports', 'spins']) {
      await Filesystem.mkdir({ path: dir, directory: Directory.Data, recursive: true }).catch(() => undefined)
    }
    dataDirUri = (await Filesystem.getUri({ path: '', directory: Directory.Data })).uri
    return
  }
  if (typeof indexedDB === 'undefined') return
  for (const [path, blob] of await idbAll()) webUrls.set(path, typedUrl(path, blob))
}

export function assetUrl(asset: Asset | undefined | null): string | null {
  if (!asset) return null
  if (asset.storage === 'bundled') return asset.relPath
  if (!native()) return webUrls.get(asset.relPath) ?? null
  if (!dataDirUri) return null
  return Capacitor.convertFileSrc(`${dataDirUri.replace(/\/$/, '')}/${asset.relPath}`)
}

/** URL of a file in the tablet's private storage (for <img> or CSS). */
export function deviceFileUrl(relPath: string): string | null {
  if (!native()) return webUrls.get(relPath) ?? null
  return dataDirUri ? Capacitor.convertFileSrc(`${dataDirUri.replace(/\/$/, '')}/${relPath}`) : null
}

export async function deviceFileExists(relPath: string): Promise<boolean> {
  if (!native()) return webUrls.has(relPath)
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  return Filesystem.stat({ path: relPath, directory: Directory.Data }).then(
    (s) => s.size > 0,
    () => false,
  )
}

/** Saves a file into the tablet's private storage. Large files are written in chunks to keep memory low. */
export async function writeDeviceFile(relPath: string, blob: Blob): Promise<void> {
  if (!native()) {
    await idbPut(relPath, blob)
    const old = webUrls.get(relPath)
    if (old) URL.revokeObjectURL(old)
    webUrls.set(relPath, typedUrl(relPath, blob))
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

/** Reads a file as a Blob without converting it to base64 (large models and packages stay off the JS heap where possible). */
export async function readFile(storage: 'bundled' | 'device', relPath: string): Promise<Blob> {
  let url: string | null
  if (storage === 'bundled') url = relPath
  else if (!native()) {
    const b = await idbGet(relPath)
    if (!b) throw new Error(`File not found: ${relPath}`)
    return b
  } else url = dataDirUri ? Capacitor.convertFileSrc(`${dataDirUri.replace(/\/$/, '')}/${relPath}`) : null
  if (!url) throw new Error('Storage is not ready')
  const res = await fetch(url)
  if (!res.ok) throw new Error(`File not found: ${relPath}`)
  return res.blob()
}

const WRITE_CHUNK = 3 * 1024 * 1024 // multiple of 3 so base64 pieces join cleanly

/** Streams bytes into a file in private storage, a few MB at a time. */
export async function openWriter(relPath: string): Promise<FileWriter> {
  let parts: Uint8Array[] = []
  let buffered = 0
  let size = 0
  let started = false
  if (!native()) {
    return {
      async write(c) {
        parts.push(c.slice())
        size += c.byteLength
      },
      async close() {
        await writeDeviceFile(relPath, new Blob(parts as BlobPart[]))
        parts = []
        return size
      },
      async abort() {
        parts = []
      },
    }
  }
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const flush = async (all: boolean) => {
    while (buffered >= WRITE_CHUNK || (all && (buffered > 0 || !started))) {
      const joined = new Blob(parts as BlobPart[])
      const take = all ? Math.min(buffered, WRITE_CHUNK) : WRITE_CHUNK
      const data = await blobToBase64(joined.slice(0, take))
      const rest = new Uint8Array(await joined.slice(take).arrayBuffer())
      parts = rest.byteLength ? [rest] : []
      buffered = rest.byteLength
      if (!started) await Filesystem.writeFile({ path: relPath, data, directory: Directory.Data, recursive: true })
      else await Filesystem.appendFile({ path: relPath, data, directory: Directory.Data })
      started = true
      if (all && buffered === 0) break
    }
  }
  return {
    async write(c) {
      parts.push(c.slice())
      buffered += c.byteLength
      size += c.byteLength
      if (buffered >= WRITE_CHUNK) await flush(false)
    },
    async close() {
      await flush(true)
      return size
    },
    async abort() {
      parts = []
      buffered = 0
      if (started) await Filesystem.deleteFile({ path: relPath, directory: Directory.Data }).catch(() => undefined)
    },
  }
}

export async function moveDeviceFile(from: string, to: string): Promise<void> {
  if (!native()) {
    const b = await idbGet(from)
    if (!b) throw new Error(`File not found: ${from}`)
    await writeDeviceFile(to, b)
    await deleteDeviceFile(from)
    return
  }
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  await Filesystem.rename({ from, to, directory: Directory.Data, toDirectory: Directory.Data })
}

/** The tablet's files, for menu packages and backups. */
export const deviceFiles: FileStore = { read: readFile, writer: openWriter, move: moveDeviceFile, remove: deleteDeviceFile }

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
async function idbGet(key: string): Promise<Blob | undefined> {
  const db = await idb()
  return new Promise((resolve, reject) => {
    const req = db.transaction('files').objectStore('files').get(key)
    req.onsuccess = () => resolve(req.result as Blob | undefined)
    req.onerror = () => reject(req.error)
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
