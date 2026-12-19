import type * as THREE from 'three'

/**
 * Least-recently-used cache with a size budget. Evicted entries are passed to onEvict
 * so their geometry, materials and textures can be freed.
 */
export class LruCache<T> {
  private readonly map = new Map<string, { value: T; size: number }>()
  private total = 0
  private readonly maxEntries: number
  private readonly maxSize: number
  private readonly onEvict: (value: T, key: string) => void

  constructor(maxEntries: number, maxSize: number, onEvict: (value: T, key: string) => void) {
    this.maxEntries = maxEntries
    this.maxSize = maxSize
    this.onEvict = onEvict
  }

  get(key: string): T | undefined {
    const e = this.map.get(key)
    if (!e) return undefined
    this.map.delete(key)
    this.map.set(key, e) // most recently used goes last
    return e.value
  }

  set(key: string, value: T, size: number) {
    const old = this.map.get(key)
    if (old) {
      this.total -= old.size
      this.map.delete(key)
      if (old.value !== value) this.onEvict(old.value, key)
    }
    this.map.set(key, { value, size })
    this.total += size
    // Always keep the newest entry, even if it alone is over budget
    for (const [k, e] of this.map) {
      if (this.map.size <= 1 || (this.map.size <= this.maxEntries && this.total <= this.maxSize)) break
      this.map.delete(k)
      this.total -= e.size
      this.onEvict(e.value, k)
    }
  }

  clear() {
    for (const [k, e] of this.map) this.onEvict(e.value, k)
    this.map.clear()
    this.total = 0
  }

  get size() {
    return this.map.size
  }
  get bytes() {
    return this.total
  }
}

/** Frees every geometry, material and texture inside an object tree. */
export function disposeObject(root: THREE.Object3D) {
  const textures = new Set<THREE.Texture>()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : []
    for (const m of mats) {
      for (const v of Object.values(m)) if (v && (v as THREE.Texture).isTexture) textures.add(v as THREE.Texture)
      m.dispose()
    }
  })
  for (const t of textures) t.dispose()
}
