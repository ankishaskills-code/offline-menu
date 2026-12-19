import { describe, expect, it } from 'vitest'
import { crc32, readZipEntries, readZipEntry, readZipText, ZipError, ZipWriter } from './zip'
import { memoryFileStore } from './fileStore'
import { zipSync, strToU8 } from 'fflate'

async function collect(it: AsyncIterable<Uint8Array>) {
  const parts: Uint8Array[] = []
  for await (const c of it) parts.push(c)
  return new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer())
}

describe('zip', () => {
  it('crc32 matches the standard check value', () => {
    expect(crc32(strToU8('123456789')).toString(16)).toBe('cbf43926')
  })

  it('round-trips stored and deflated entries, streaming', async () => {
    const store = memoryFileStore()
    const w = new ZipWriter(await store.writer('p.zip'))
    const big = new Uint8Array(1_000_000).map((_, i) => (i * 31) % 251)
    async function* chunks() {
      for (let o = 0; o < big.length; o += 300_000) yield big.subarray(o, o + 300_000)
    }
    await w.add('menu.json', strToU8('{"hello":"नमस्ते"}'), true)
    await w.add('assets/models/a.glb', chunks())
    await w.add('empty.txt', new Uint8Array(0))
    const size = await w.finish()
    const blob = store.files.get('p.zip')!
    expect(blob.size).toBe(size)
    const entries = await readZipEntries(blob)
    expect(entries.map((e) => e.name)).toEqual(['menu.json', 'assets/models/a.glb', 'empty.txt'])
    expect(await readZipText(blob, entries[0], 1000)).toBe('{"hello":"नमस्ते"}')
    expect(await collect(readZipEntry(blob, entries[1]))).toEqual(big)
    expect((await collect(readZipEntry(blob, entries[2]))).length).toBe(0)
  })

  it('reads ZIPs made by other tools', async () => {
    const z = zipSync({ 'menu.json': strToU8('{"a":1}'.repeat(100)), 'x/y.png': new Uint8Array([1, 2, 3]) })
    const blob = new Blob([z as BlobPart])
    const entries = await readZipEntries(blob)
    expect(await readZipText(blob, entries.find((e) => e.name === 'menu.json')!, 10000)).toBe('{"a":1}'.repeat(100))
  })

  it('detects damage and non-ZIP files', async () => {
    await expect(readZipEntries(new Blob(['hello world, definitely not a zip file']))).rejects.toThrow(ZipError)
    const z = zipSync({ 'a.bin': new Uint8Array(5000).fill(7) }, { level: 0 })
    await expect(readZipEntries(new Blob([z.slice(0, z.length - 30) as BlobPart]))).rejects.toThrow(/damaged|incomplete/)
    const bad = z.slice()
    bad[100] ^= 0xff // flip a data byte
    const blob = new Blob([bad as BlobPart])
    const [e] = await readZipEntries(blob)
    await expect(collect(readZipEntry(blob, e))).rejects.toThrow(/checksum/)
    // Broken compressed data gets the same plain message
    const d = zipSync({ 'm.json': strToU8('{"a":"' + 'xyz'.repeat(2000) + '"}') }, { level: 6 })
    const nameAt = new TextDecoder().decode(d).indexOf('m.json')
    for (let k = 0; k < 8; k++) d[nameAt + 6 + 2 + k] ^= 0xff
    const db = new Blob([d as BlobPart])
    const [de] = await readZipEntries(db)
    await expect(collect(readZipEntry(db, de))).rejects.toThrow(/damaged/)
  })
})
