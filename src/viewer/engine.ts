import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { DRACO_GLTF_CONFIG, DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { ModelConfig } from '../data/types'
import { LruCache, disposeObject } from './modelCache'
import { SteamEffect } from './steam'

/* ------------------------------------------------------------------ */
/* Model loading (shared across viewer sessions)                       */
/* ------------------------------------------------------------------ */

let loader: GLTFLoader | null = null
function getLoader(): GLTFLoader {
  if (loader) return loader
  const draco = new DRACOLoader()
  // glTF-only decoder that Vite bundles from the three package: in the APK, never from a CDN
  draco.setDecoderPath(DRACO_GLTF_CONFIG)
  loader = new GLTFLoader()
  loader.setDRACOLoader(draco)
  loader.setMeshoptDecoder(MeshoptDecoder)
  return loader
}

/** Last 3 models (up to ~80 MB of files) stay parsed in memory so going back is instant. */
const cache = new LruCache<GLTF>(3, 80 * 1024 * 1024, (gltf) => disposeObject(gltf.scene))
const pending = new Map<string, Promise<GLTF>>()

export function loadModel(url: string, sizeHint = 0, onProgress?: (fraction: number) => void): Promise<GLTF> {
  const hit = cache.get(url)
  if (hit) return Promise.resolve(hit)
  const inFlight = pending.get(url)
  if (inFlight) return inFlight
  const p = new Promise<GLTF>((resolve, reject) => {
    getLoader().load(
      url,
      (gltf) => {
        cache.set(url, gltf, sizeHint || 1)
        resolve(gltf)
      },
      (e) => {
        if (onProgress && e.total) onProgress(e.loaded / e.total)
      },
      reject,
    )
  }).finally(() => pending.delete(url))
  pending.set(url, p)
  return p
}

/** Warm the cache for the next dish while the customer looks at this one. */
/** Loads a model outside the viewer's cache; the caller disposes it. */
/** Screens narrower than this (width / height) move the camera back so the whole plate fits. */
const NARROW_ASPECT = 1.3

export function loadModelFresh(url: string): Promise<GLTF> {
  return getLoader().loadAsync(url)
}

export function preloadModel(url: string, sizeHint = 0) {
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 400))
  idle(() => void loadModel(url, sizeHint).catch(() => undefined))
}

/** Parses a model file without showing it; returns its triangle count. Used to check imports. */
export async function inspectModel(data: ArrayBuffer): Promise<number> {
  const gltf = await getLoader().parseAsync(data, './')
  let tris = 0
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || !m.geometry) return
    const g = m.geometry
    tris += (g.index ? g.index.count : (g.attributes.position?.count ?? 0)) / 3
  })
  disposeObject(gltf.scene)
  return Math.round(tris)
}

export function clearModelCache() {
  cache.clear()
}

/* ------------------------------------------------------------------ */
/* Viewer engine                                                       */
/* ------------------------------------------------------------------ */

export interface EngineOptions {
  autoRotate: boolean
  rotateSpeed: number
  lowEnd: boolean
  reducedMotion: boolean
}

export interface EngineStats {
  geometries: number
  textures: number
  calls: number
  triangles: number
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3)
const easeOutBack = (t: number) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2)

/** Live engine count, read by the automated memory test. */
export const engineCounter = { live: 0 }

/**
 * One full-screen 3D scene: studio lighting (generated, no HDR file), soft floor shadow,
 * turntable auto-rotate, touch rotate + pinch zoom, entrance motion, optional steam.
 * Everything it creates is freed in dispose().
 */
export class ViewerEngine {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100)
  private readonly controls: OrbitControls
  private readonly envTexture: THREE.Texture
  private readonly shadow: THREE.Mesh
  private readonly stage = new THREE.Group()
  private model: THREE.Object3D | null = null
  private steam: SteamEffect | null = null
  private readonly clock = new THREE.Clock()
  private readonly resizeObserver: ResizeObserver
  private resumeTimer: number | undefined
  private intro = { t: 1, from: 1, to: 1 }
  private pop = { t: 1 }
  private disposed = false
  private readonly opts: EngineOptions
  private readonly canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement, opts: EngineOptions) {
    this.canvas = canvas
    this.opts = opts
    engineCounter.live++

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !opts.lowEnd, alpha: true, powerPreference: 'default' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.lowEnd ? 1.25 : 1.75))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05

    // Studio light generated in code: nothing to download or bundle
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.envTexture = pmrem.fromScene(room, 0.04).texture
    room.traverse((o) => disposeObject(o))
    pmrem.dispose()
    this.scene.environment = this.envTexture

    const key = new THREE.DirectionalLight(0xfff1e0, 1.6)
    key.position.set(2, 4, 3)
    const rim = new THREE.DirectionalLight(0xffd9a8, 0.8)
    rim.position.set(-3, 2, -3)
    this.scene.add(key, rim, new THREE.HemisphereLight(0xfff4e6, 0x1a120c, 0.35))

    // Soft contact shadow: a pre-drawn gradient, far cheaper than real-time shadows
    const shadowTex = makeShadowTexture()
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.85 }),
    )
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.position.y = 0.001
    this.scene.add(this.stage, this.shadow)

    this.camera.position.set(0, 1.1, 2.6)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08
    this.controls.enablePan = false
    this.controls.rotateSpeed = 0.7
    this.controls.zoomSpeed = 0.8
    this.controls.minPolarAngle = 0.15
    this.controls.maxPolarAngle = Math.PI / 2 - 0.08 // never look from under the table
    this.controls.autoRotate = opts.autoRotate && !opts.reducedMotion
    this.controls.autoRotateSpeed = 1.6 * opts.rotateSpeed
    // Stop the turntable while the customer touches; resume 3 s after they let go
    this.controls.addEventListener('start', this.onInteractStart)
    this.controls.addEventListener('end', this.onInteractEnd)

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(canvas)
    this.resize()
    this.renderer.setAnimationLoop(this.frame)
  }

  private onInteractStart = () => {
    window.clearTimeout(this.resumeTimer)
    this.controls.autoRotate = false
  }

  private onInteractEnd = () => {
    window.clearTimeout(this.resumeTimer)
    if (this.opts.autoRotate && !this.opts.reducedMotion) {
      this.resumeTimer = window.setTimeout(() => (this.controls.autoRotate = true), 3000)
    }
  }

  private fitAspect = 0
  private narrowFactor() {
    return Math.max(1, NARROW_ASPECT / (this.camera.aspect || NARROW_ASPECT))
  }

  private resize() {
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    // Screen turned: keep the dish fitted
    if (this.model && this.fitAspect && Math.abs(this.fitAspect - this.camera.aspect) > 0.01) {
      const before = Math.max(1, NARROW_ASPECT / this.fitAspect)
      const k = this.narrowFactor() / before
      this.fitAspect = this.camera.aspect
      const off = this.camera.position.clone().sub(this.controls.target).multiplyScalar(k)
      this.camera.position.copy(this.controls.target).add(off)
      this.controls.minDistance *= k
      this.controls.maxDistance *= k
      this.intro.from *= k
      this.intro.to *= k
    }
    this.steam?.setViewport(h * this.renderer.getPixelRatio())
  }

  /** Shows a model: fitted to a standard size, centred on the plate, with entrance motion. */
  setModel(gltf: GLTF, config: ModelConfig, steamLevel: 0 | 1 | 2 | 3) {
    if (this.model) this.stage.remove(this.model)
    this.clearSteam()

    // Share geometry/materials with the cached original; only the node tree is cloned
    const model = gltf.scene.clone(true)
    const box = new THREE.Box3().setFromObject(model)
    const size = box.getSize(new THREE.Vector3())
    const maxDim = Math.max(size.x, size.y, size.z) || 1
    const scale = (1 / maxDim) * (config.scale ?? 1)
    model.scale.setScalar(scale)
    const center = box.getCenter(new THREE.Vector3())
    model.position.set(-center.x * scale, -box.min.y * scale + (config.yOffset ?? 0), -center.z * scale)
    model.rotation.y = config.rotationY ?? 0
    this.stage.add(model)
    this.model = model

    const fitted = new THREE.Box3().setFromObject(model)
    const fs = fitted.getSize(new THREE.Vector3())
    this.shadow.scale.set(fs.x * 1.5, fs.z * 1.5, 1)

    const target = new THREE.Vector3(0, fs.y * 0.35, 0)
    this.controls.target.copy(target)
    // Framed for a landscape tablet; on a narrow (portrait phone) screen step back so the plate fits
    const dist = (config.cameraDistance ?? 1.75 + fs.y * 0.6) * this.narrowFactor()
    this.fitAspect = this.camera.aspect
    this.controls.minDistance = dist * 0.45
    this.controls.maxDistance = dist * 1.8

    // Camera: slightly above, looking down at the food like a diner would
    const dir = new THREE.Vector3(0, 0.62, 1).normalize()
    this.camera.position.copy(target).addScaledVector(dir, dist)
    this.controls.update()

    if (!this.opts.reducedMotion) {
      // Entrance: camera glides in, dish settles onto the table
      this.intro = { t: 0, from: dist * 1.45, to: dist }
      this.pop = { t: 0 }
      this.stage.scale.setScalar(0.82)
    } else {
      this.stage.scale.setScalar(1)
    }

    if (steamLevel > 0) {
      this.steam = new SteamEffect({ level: steamLevel as 1 | 2 | 3, lowEnd: this.opts.lowEnd })
      this.steam.fitTo(fitted)
      this.steam.setViewport(this.canvas.clientHeight * this.renderer.getPixelRatio())
      this.scene.add(this.steam.object)
    }
  }

  private clearSteam() {
    if (!this.steam) return
    this.scene.remove(this.steam.object)
    this.steam.dispose()
    this.steam = null
  }

  private frame = () => {
    if (this.disposed) return
    const dt = Math.min(this.clock.getDelta(), 0.05)

    if (this.intro.t < 1) {
      this.intro.t = Math.min(1, this.intro.t + dt / 1.1)
      const d = this.intro.from + (this.intro.to - this.intro.from) * easeOutCubic(this.intro.t)
      const off = this.camera.position.clone().sub(this.controls.target).setLength(d)
      this.camera.position.copy(this.controls.target).add(off)
    }
    if (this.pop.t < 1) {
      this.pop.t = Math.min(1, this.pop.t + dt / 0.55)
      this.stage.scale.setScalar(0.82 + 0.18 * easeOutBack(this.pop.t))
    }

    this.controls.update(dt)
    this.steam?.update(dt)
    this.renderer.render(this.scene, this.camera)
  }

  stats(): EngineStats {
    const i = this.renderer.info
    return { geometries: i.memory.geometries, textures: i.memory.textures, calls: i.render.calls, triangles: i.render.triangles }
  }

  /** Frees everything this viewer created, including the GPU context. Cached models stay in RAM. */
  dispose() {
    if (this.disposed) return
    this.disposed = true
    engineCounter.live--
    window.clearTimeout(this.resumeTimer)
    this.renderer.setAnimationLoop(null)
    this.resizeObserver.disconnect()
    this.controls.removeEventListener('start', this.onInteractStart)
    this.controls.removeEventListener('end', this.onInteractEnd)
    this.controls.dispose()
    this.clearSteam()
    if (this.model) this.stage.remove(this.model)
    this.shadow.geometry.dispose()
    const sm = this.shadow.material as THREE.MeshBasicMaterial
    sm.map?.dispose()
    sm.dispose()
    this.envTexture.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss() // give GPU memory back right away on low-RAM tablets
  }
}

function makeShadowTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(0,0,0,0.75)')
  grad.addColorStop(0.55, 'rgba(0,0,0,0.35)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
