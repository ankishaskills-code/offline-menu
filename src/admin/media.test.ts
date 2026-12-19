import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MAX_MODEL_BYTES, checkModelBytes, sniffPhoto } from './media'

const root = join(import.meta.dirname, '..', '..')
const toAb = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer

describe('file checks', () => {
  it('recognises photos by content, not name', () => {
    expect(sniffPhoto(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg')
    expect(sniffPhoto(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe('png')
    expect(sniffPhoto(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp')
    expect(sniffPhoto(new TextEncoder().encode('<svg xmlns='))).toBeNull()
    expect(sniffPhoto(new TextEncoder().encode('MZ executable'))).toBeNull()
  })

  it('accepts a real GLB', () => {
    const glb = toAb(readFileSync(join(root, 'public/demo/models/masala-dosa.glb')))
    expect(checkModelBytes(glb, 'dosa.glb')).toEqual({ format: 'glb', warnings: [] })
  })

  it('rejects truncated GLBs, wrong versions and non-models', () => {
    const glb = readFileSync(join(root, 'public/demo/models/masala-chai.glb'))
    expect(() => checkModelBytes(toAb(glb.subarray(0, 5000)), 'chai.glb')).toThrow(/damaged/)
    const v1 = Buffer.from(glb)
    v1.writeUInt32LE(1, 4)
    expect(() => checkModelBytes(toAb(v1), 'old.glb')).toThrow(/2\.0/)
    expect(() => checkModelBytes(toAb(Buffer.from('hello')), 'x.glb')).toThrow(/not a GLB/)
    expect(() => checkModelBytes(new ArrayBuffer(MAX_MODEL_BYTES + 1), 'big.glb')).toThrow(/limit/)
  })

  it('accepts embedded .gltf, rejects .gltf that needs separate files', () => {
    const enc = (o: unknown) => toAb(Buffer.from(JSON.stringify(o)))
    expect(checkModelBytes(enc({ asset: { version: '2.0' }, buffers: [{ uri: 'data:application/octet-stream;base64,AAAA' }] }), 'a.gltf').format).toBe('gltf')
    expect(() => checkModelBytes(enc({ asset: { version: '2.0' }, buffers: [{ uri: 'scene.bin' }] }), 'a.gltf')).toThrow(/single \.glb/)
    expect(() => checkModelBytes(enc({ asset: { version: '1.0' } }), 'a.gltf')).toThrow(/2\.0/)
  })

  it('warns about large models', () => {
    const big = new ArrayBuffer(12 * 1024 * 1024)
    const v = new DataView(big)
    v.setUint32(0, 0x46546c67, true)
    v.setUint32(4, 2, true)
    v.setUint32(8, big.byteLength, true)
    expect(checkModelBytes(big, 'big.glb').warnings[0]).toMatch(/Large file/)
  })
})
