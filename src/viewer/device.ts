/**
 * Device checks used to adapt the 3D viewer to budget tablets.
 * (Approach from ECC's motion-foundations skill: detect low-end devices and reduced motion,
 * then cut non-essential motion instead of letting it stutter.)
 */

let webgl: boolean | null = null

export function hasWebGL(): boolean {
  if (webgl !== null) return webgl
  try {
    const c = document.createElement('canvas')
    webgl = !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    webgl = false
  }
  return webgl
}

export function isLowEnd(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number }
  return (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 3
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
}
