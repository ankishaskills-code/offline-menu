import * as THREE from 'three'

/**
 * Rising steam over a hot dish.
 *
 * A few dozen soft point sprites rise from the top of the food, drift and sway,
 * grow and fade out. The wispy look comes from noise in the fragment shader, so no
 * texture file is needed. Cost is tiny (one draw call, < 100 points updated on the CPU),
 * which keeps it smooth on budget tablets.
 */

const VERT = /* glsl */ `
attribute float aAlpha;
attribute float aSize;
attribute float aSeed;
uniform float uScale;
varying float vAlpha;
varying float vSeed;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / -mv.z;
  vAlpha = aAlpha;
  vSeed = aSeed;
}
`

const FRAG = /* glsl */ `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform float uTime;
varying float vAlpha;
varying float vSeed;
// Sine-free hash: stays stable at the lower float precision of budget tablet GPUs
float hash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  vec2 p = gl_PointCoord - 0.5;
  p.x *= 1.25; // a little taller than wide, like a rising wisp
  float d2 = dot(p, p) * 4.0;
  if (d2 > 1.0) discard;
  // Soft gaussian puff, gently broken up by drifting noise
  float soft = clamp((exp(-d2 * 3.2) - 0.04) / 0.96, 0.0, 1.0);
  vec2 q = p * 2.6 + vec2(vSeed * 7.0, vSeed * 3.0 - uTime * 0.22);
  float n = noise(q) * 0.65 + noise(q * 2.1 + 5.0) * 0.35;
  float a = soft * mix(0.45, 1.2, n) * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(mix(vec3(0.9, 0.9, 0.9), vec3(1.0, 0.99, 0.97), soft), a);
}
`

export interface SteamOptions {
  /** 1 light, 2 medium, 3 strong */
  level: 1 | 2 | 3
  /** Fewer particles on low-end tablets */
  lowEnd: boolean
}

interface Particle {
  age: number
  life: number
  x: number
  z: number
  y: number
  speed: number
  sway: number
  seed: number
  size: number
}

export class SteamEffect {
  readonly object: THREE.Points
  private readonly geometry = new THREE.BufferGeometry()
  private readonly material: THREE.ShaderMaterial
  private readonly particles: Particle[] = []
  private readonly positions: Float32Array
  private readonly alphas: Float32Array
  private readonly sizes: Float32Array
  private readonly seeds: Float32Array
  private emitRadiusX = 0.3
  private emitRadiusZ = 0.3
  private emitY = 0.2
  private height = 1
  private strength = 1
  private time = 0

  constructor(opts: SteamOptions) {
    const base = opts.level === 3 ? 70 : opts.level === 2 ? 48 : 28
    const count = opts.lowEnd ? Math.round(base * 0.55) : base
    this.strength = opts.level === 3 ? 1 : opts.level === 2 ? 0.75 : 0.5

    this.positions = new Float32Array(count * 3)
    this.alphas = new Float32Array(count)
    this.sizes = new Float32Array(count)
    this.seeds = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const p = this.spawn({} as Particle)
      p.age = Math.random() * p.life // start mid-flight so steam is visible at once
      this.particles.push(p)
      this.seeds[i] = p.seed
    }

    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage))
    this.geometry.setAttribute('aSeed', new THREE.BufferAttribute(this.seeds, 1))

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uTime: { value: 0 }, uScale: { value: 300 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    })
    this.object = new THREE.Points(this.geometry, this.material)
    this.object.frustumCulled = false
    this.object.renderOrder = 10
  }

  /** Place the emitter over the food, using the fitted model's bounding box (in world units). */
  fitTo(box: THREE.Box3) {
    const size = box.getSize(new THREE.Vector3())
    this.emitRadiusX = size.x * 0.28
    this.emitRadiusZ = size.z * 0.28
    this.emitY = box.max.y * 0.85
    this.height = Math.max(size.x, size.z) * 0.9
    for (const p of this.particles) this.spawn(p, Math.random())
  }

  /** Pixel scale for point size; call on resize. */
  setViewport(heightPx: number) {
    this.material.uniforms.uScale.value = heightPx * 1.4
  }

  private spawn(p: Particle, ageFraction = 0): Particle {
    const a = Math.random() * Math.PI * 2
    const r = Math.sqrt(Math.random())
    p.x = Math.cos(a) * r * this.emitRadiusX
    p.z = Math.sin(a) * r * this.emitRadiusZ
    p.y = this.emitY
    p.life = 2.8 + Math.random() * 2.0
    p.age = ageFraction * p.life
    p.speed = (0.11 + Math.random() * 0.08) * (this.height || 1)
    p.sway = 0.03 + Math.random() * 0.05
    p.seed = Math.random()
    p.size = 0.16 + Math.random() * 0.14
    return p
  }

  update(dt: number) {
    this.time += dt
    this.material.uniforms.uTime.value = this.time
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]
      p.age += dt
      if (p.age >= p.life) this.spawn(p)
      const t = p.age / p.life // 0 → 1 over the particle's life
      const rise = p.age * p.speed
      // Sway grows as the wisp rises; slight drift away from the centre
      const sway = Math.sin(this.time * 0.9 + p.seed * 12) * p.sway * (0.3 + t * 1.4) * this.height
      this.positions[i * 3] = p.x * (1 + t * 0.6) + sway
      this.positions[i * 3 + 1] = p.y + rise
      this.positions[i * 3 + 2] = p.z * (1 + t * 0.6) + Math.cos(this.time * 0.7 + p.seed * 9) * p.sway * 0.5 * this.height
      // Fade in quickly, fade out slowly
      const fade = Math.min(1, t / 0.12) * Math.pow(1 - t, 1.8)
      this.alphas[i] = fade * 0.62 * this.strength
      this.sizes[i] = p.size * (0.5 + t * 1.4) * (this.height || 1)
    }
    this.geometry.attributes.position.needsUpdate = true
    this.geometry.attributes.aAlpha.needsUpdate = true
    this.geometry.attributes.aSize.needsUpdate = true
  }

  dispose() {
    this.geometry.dispose()
    this.material.dispose()
  }
}
