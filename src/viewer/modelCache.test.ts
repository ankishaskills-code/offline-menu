import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { LruCache, disposeObject } from './modelCache'

describe('model cache', () => {
  it('keeps the most recently used models and frees the rest', () => {
    const evicted: string[] = []
    const c = new LruCache<string>(3, 1000, (_v, k) => evicted.push(k))
    c.set('a', 'A', 10)
    c.set('b', 'B', 10)
    c.set('c', 'C', 10)
    c.get('a') // a is now most recent
    c.set('d', 'D', 10)
    expect(evicted).toEqual(['b'])
    expect(c.get('a')).toBe('A')
    expect(c.size).toBe(3)
  })

  it('evicts by size budget but always keeps the newest model', () => {
    const evicted: string[] = []
    const c = new LruCache<string>(10, 100, (_v, k) => evicted.push(k))
    c.set('a', 'A', 60)
    c.set('b', 'B', 60)
    expect(evicted).toEqual(['a'])
    c.set('huge', 'H', 500)
    expect(evicted).toEqual(['a', 'b'])
    expect(c.get('huge')).toBe('H')
    expect(c.bytes).toBe(500)
  })

  it('clear() frees everything', () => {
    const evicted: string[] = []
    const c = new LruCache<string>(3, 1000, (_v, k) => evicted.push(k))
    c.set('a', 'A', 1)
    c.set('b', 'B', 1)
    c.clear()
    expect(evicted.sort()).toEqual(['a', 'b'])
    expect(c.size).toBe(0)
  })

  it('disposeObject frees geometry, materials and textures', () => {
    const geo = new THREE.BoxGeometry()
    const tex = new THREE.Texture()
    const mat = new THREE.MeshStandardMaterial({ map: tex })
    const root = new THREE.Group()
    root.add(new THREE.Mesh(geo, mat))
    const freed: string[] = []
    geo.addEventListener('dispose', () => freed.push('geometry'))
    mat.addEventListener('dispose', () => freed.push('material'))
    tex.addEventListener('dispose', () => freed.push('texture'))
    disposeObject(root)
    expect(freed.sort()).toEqual(['geometry', 'material', 'texture'])
  })
})
