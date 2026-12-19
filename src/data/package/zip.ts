import { Inflate, Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import type { FileWriter } from './fileStore'

/**
 * Minimal streaming ZIP support for menu packages.
 * Reading uses the central directory at the end of the file and reads each entry in
 * slices, so a 300 MB package never has to fit in memory. CRC-32 and sizes are checked.
 */

export class ZipError extends Error {}

const SLICE = 256 * 1024

/* ---------------- CRC-32 ---------------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(data: Uint8Array, prev = 0): number {
  let c = ~prev >>> 0
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return ~c >>> 0
}

/* ---------------- Reading ---------------- */

export interface ZipEntry {
  name: string
  method: number
  crc: number
  compressedSize: number
  size: number
  localOffset: number
  encrypted: boolean
}

const bytes = async (blob: Blob, start: number, end: number) => new Uint8Array(await blob.slice(start, end).arrayBuffer())

export async function readZipEntries(blob: Blob, maxEntries = 10000): Promise<ZipEntry[]> {
  if (blob.size < 22) throw new ZipError('The file is too small to be a ZIP package.')
  const head = await bytes(blob, 0, 4)
  if (!(head[0] === 0x50 && head[1] === 0x4b)) throw new ZipError('This is not a ZIP file.')
  const tailStart = Math.max(0, blob.size - 65557)
  const tail = await bytes(blob, tailStart, blob.size)
  const tv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength)
  let eocd = -1
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tv.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new ZipError('The ZIP file is damaged or incomplete (no end record). Copy it again.')
  const count = tv.getUint16(eocd + 10, true)
  const cdSize = tv.getUint32(eocd + 12, true)
  const cdOffset = tv.getUint32(eocd + 16, true)
  if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new ZipError('ZIP64 packages (over 4 GB) are not supported.')
  if (count > maxEntries) throw new ZipError(`The package has too many files (${count}).`)
  if (cdOffset + cdSize > blob.size) throw new ZipError('The ZIP file is damaged or incomplete. Copy it again.')

  const cd = await bytes(blob, cdOffset, cdOffset + cdSize)
  const v = new DataView(cd.buffer, cd.byteOffset, cd.byteLength)
  const dec = new TextDecoder()
  const out: ZipEntry[] = []
  let p = 0
  for (let k = 0; k < count; k++) {
    if (p + 46 > cd.length || v.getUint32(p, true) !== 0x02014b50) throw new ZipError('The ZIP file list is damaged.')
    const flags = v.getUint16(p + 8, true)
    const nameLen = v.getUint16(p + 28, true)
    const extraLen = v.getUint16(p + 30, true)
    const commentLen = v.getUint16(p + 32, true)
    out.push({
      method: v.getUint16(p + 10, true),
      crc: v.getUint32(p + 16, true),
      compressedSize: v.getUint32(p + 20, true),
      size: v.getUint32(p + 24, true),
      localOffset: v.getUint32(p + 42, true),
      encrypted: (flags & 1) === 1,
      name: dec.decode(cd.subarray(p + 46, p + 46 + nameLen)),
    })
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

/** Streams one entry's bytes, checking size and CRC-32 at the end. */
export async function* readZipEntry(blob: Blob, e: ZipEntry): AsyncGenerator<Uint8Array> {
  if (e.encrypted) throw new ZipError(`"${e.name}" is password-protected.`)
  if (e.method !== 0 && e.method !== 8) throw new ZipError(`"${e.name}" uses an unsupported compression method.`)
  const lh = await bytes(blob, e.localOffset, e.localOffset + 30)
  const lv = new DataView(lh.buffer, lh.byteOffset, lh.byteLength)
  if (lh.length < 30 || lv.getUint32(0, true) !== 0x04034b50) throw new ZipError(`"${e.name}" is damaged.`)
  const start = e.localOffset + 30 + lv.getUint16(26, true) + lv.getUint16(28, true)
  const end = start + e.compressedSize
  if (end > blob.size) throw new ZipError(`"${e.name}" is cut off. Copy the package again.`)

  let crc = 0
  let size = 0
  const check = (c: Uint8Array) => {
    size += c.length
    if (size > e.size) throw new ZipError(`"${e.name}" is larger than the package says.`)
    crc = crc32(c, crc)
  }

  if (e.method === 0) {
    for (let o = start; o < end; o += SLICE) {
      const c = await bytes(blob, o, Math.min(end, o + SLICE))
      check(c)
      yield c
    }
  } else {
    let pending: Uint8Array[] = []
    const inflate = new Inflate((chunk) => {
      check(chunk)
      pending.push(chunk)
    })
    // Small input slices keep the worst-case output of one step small (zip-bomb safety)
    const step = 64 * 1024
    for (let o = start; o < end; o += step) {
      const last = o + step >= end
      const input = await bytes(blob, o, Math.min(end, o + step))
      try {
        inflate.push(input, last)
      } catch (err) {
        if (err instanceof ZipError) throw err
        throw new ZipError(`"${e.name}" is damaged. Copy the package again.`)
      }
      for (const c of pending) yield c
      pending = []
    }
    if (start === end) inflate.push(new Uint8Array(0), true)
    for (const c of pending) yield c
  }
  if (size !== e.size || crc !== e.crc) throw new ZipError(`"${e.name}" is damaged (checksum mismatch). Copy the package again.`)
}

export async function readZipText(blob: Blob, e: ZipEntry, maxBytes: number): Promise<string> {
  if (e.size > maxBytes) throw new ZipError(`"${e.name}" is too large.`)
  const parts: Uint8Array[] = []
  for await (const c of readZipEntry(blob, e)) parts.push(c)
  return new TextDecoder().decode(await new Blob(parts as BlobPart[]).arrayBuffer())
}

/* ---------------- Writing ---------------- */

/** Writes a ZIP straight into a file. Photos and models are stored as-is (already compressed). */
export class ZipWriter {
  private zip: Zip
  private queue: Promise<void> = Promise.resolve()
  private failed: unknown = null
  private done: Promise<void>
  private resolveDone!: () => void

  private out: FileWriter

  constructor(out: FileWriter) {
    this.out = out
    this.done = new Promise((r) => (this.resolveDone = r))
    this.zip = new Zip((err, data, final) => {
      if (err) this.failed = err
      else this.queue = this.queue.then(() => this.out.write(data)).catch((e) => void (this.failed = e))
      if (final) this.resolveDone()
    })
  }

  private async drain() {
    await this.queue
    if (this.failed) throw this.failed
  }

  async add(name: string, source: AsyncIterable<Uint8Array> | Uint8Array, compress = false) {
    const f = compress ? new ZipDeflate(name, { level: 6 }) : new ZipPassThrough(name)
    this.zip.add(f)
    if (source instanceof Uint8Array) {
      f.push(source, true)
    } else {
      let prev: Uint8Array | null = null
      for await (const c of source) {
        if (prev) f.push(prev)
        prev = c
        await this.drain()
      }
      f.push(prev ?? new Uint8Array(0), true)
    }
    await this.drain()
  }

  async finish(): Promise<number> {
    this.zip.end()
    await this.done
    await this.drain()
    return this.out.close()
  }

  async abort() {
    this.zip.terminate()
    await this.queue.catch(() => undefined)
    await this.out.abort()
  }
}

/** A Blob as a stream of slices. */
export async function* blobChunks(blob: Blob): AsyncGenerator<Uint8Array> {
  for (let o = 0; o < blob.size; o += SLICE) yield await bytes(blob, o, Math.min(blob.size, o + SLICE))
}
