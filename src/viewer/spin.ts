import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Asset, ModelConfig } from '../data/types'
import { assetUrl, deviceFileExists, deviceFileUrl, writeDeviceFile } from '../data/storage'
import { disposeObject } from './modelCache'
import { engineCounter, loadModelFresh } from './engine'
import { SPIN_COLS, SPIN_FRAMES, SPIN_ROWS } from './spinTicker'

/*
 * Turning dishes on the menu cards.
 *
 * A live 3D scene per card would need one WebGL context each (Android allows only a few) and
 * would heat a budget tablet. Instead each 3D model is photographed once, from 24 angles, by a
 * single hidden renderer. The pictures are saved as one sprite sheet in the tablet's storage,
 * and the card steps through them, which costs about as much as showing a photo.
 */

const FRAME_W = 320
const FRAME_H = 240
const VERSION = 1

const spinPath = (asset: Asset, cfg: ModelConfig) =>
  `spins/${`${asset.id}-${asset.sizeBytes}-${cfg.rotationY ?? 0}-${cfg.scale ?? 1}`.replace(/[^a-zA-Z0-9_.-]/g, '_')}-v${VERSION}.webp`

const ready = new Map<string, string>() // spin path → URL
const waiting = new Map<string, Promise<string | null>>()
const queue: { path: string; asset: Asset; cfg: ModelConfig; resolve: (url: string | null) => void }[] = []
let running = false

/** URL of a dish's turning sprite sheet, made on first request (in the background, one at a time). */
export function requestSpin(asset: Asset, cfg: ModelConfig): Promise<string | null> {
  const path = spinPath(asset, cfg)
  const done = ready.get(path)
  if (done) return Promise.resolve(done)
  const w = waiting.get(path)
  if (w) return w
  const p = (async () => {
    if (await deviceFileExists(path)) {
      const url = deviceFileUrl(path)
      if (url) {
        ready.set(path, url)
        return url
      }
    }
    return new Promise<string | null>((resolve) => {
      queue.push({ path, asset, cfg, resolve })
      void pump()
    })
  })()
  waiting.set(path, p)
  void p.finally(() => waiting.delete(path))
  return p
}

/** Moves a dish to the front of the queue (it just scrolled into view). */
export function prioritiseSpin(asset: Asset, cfg: ModelConfig) {
  const path = spinPath(asset, cfg)
  const i = queue.findIndex((q) => q.path === path)
  if (i > 0) queue.unshift(...queue.splice(i, 1))
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/*
 * The pictures are made only while nobody is touching the tablet, so scrolling and tapping
 * stay smooth even on the first day. Any touch, scroll or wheel pauses the work.
 */
const QUIET_MS = 1500
let lastActivity = Date.now()
let pressing = false // a finger is on the screen (e.g. holding the logo for Admin)
if (typeof document !== 'undefined') {
  const mark = () => (lastActivity = Date.now())
  for (const ev of ['touchstart', 'wheel', 'scroll', 'keydown']) document.addEventListener(ev, mark, { capture: true, passive: true })
  document.addEventListener('pointerdown', () => ((pressing = true), mark()), { capture: true, passive: true })
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => ((pressing = false), mark()), { capture: true, passive: true })
}
const busyNow = () => pressing || Date.now() - lastActivity < QUIET_MS
async function waitQuiet() {
  for (;;) {
    const wait = lastActivity + QUIET_MS - Date.now()
    if (wait <= 0 && !pressing && !document.hidden && engineCounter.live === 0) return
    await sleep(Math.max(wait, 300))
  }
}

async function pump() {
  if (running) return
  running = true
  let studio: Studio | null = null
  try {
    while (queue.length) {
      // Never compete with the full-screen 3D viewer for the GPU
      if (engineCounter.live > 0) {
        studio?.dispose()
        studio = null
      }
      await waitQuiet()
      if (!queue.length) break
      const job = queue.shift()!
      try {
        const url = assetUrl(job.asset)
        if (!url) throw new Error('model file missing')
        studio ??= new Studio()
        const gltf = await loadModelFresh(url)
        let blob: Blob
        try {
          blob = await studio.shoot(gltf, job.cfg)
        } finally {
          disposeObject(gltf.scene)
        }
        await writeDeviceFile(job.path, blob)
        const saved = deviceFileUrl(job.path)
        if (saved) ready.set(job.path, saved)
        job.resolve(saved)
      } catch (err) {
        console.warn('spin', job.path, err)
        job.resolve(null) // the card keeps its photo
      }
      await sleep(50)
    }
  } finally {
    studio?.dispose()
    running = false
  }
}

/** One hidden renderer with the same studio light as the 3D viewer. */
class Studio {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(30, FRAME_W / FRAME_H, 0.01, 100)
  private readonly env: THREE.Texture
  private readonly shadow: THREE.Mesh
  private readonly sheet: HTMLCanvasElement

  constructor() {
    const canvas = document.createElement('canvas')
    canvas.width = FRAME_W
    canvas.height = FRAME_H
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(FRAME_W, FRAME_H, false)
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.env = pmrem.fromScene(room, 0.04).texture
    room.traverse((o) => disposeObject(o))
    pmrem.dispose()
    this.scene.environment = this.env
    const key = new THREE.DirectionalLight(0xfff1e0, 1.6)
    key.position.set(2, 4, 3)
    const rim = new THREE.DirectionalLight(0xffd9a8, 0.8)
    rim.position.set(-3, 2, -3)
    this.scene.add(key, rim, new THREE.HemisphereLight(0xfff4e6, 0x1a120c, 0.35))
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false, opacity: 0.85 }))
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.position.y = 0.001
    this.scene.add(this.shadow)
    this.sheet = document.createElement('canvas')
    this.sheet.width = FRAME_W * SPIN_COLS
    this.sheet.height = FRAME_H * SPIN_ROWS
  }

  async shoot(gltf: GLTF, cfg: ModelConfig): Promise<Blob> {
    const model = gltf.scene
    const box = new THREE.Box3().setFromObject(model)
    const size = box.getSize(new THREE.Vector3())
    const scale = (1 / (Math.max(size.x, size.y, size.z) || 1)) * (cfg.scale ?? 1)
    const center = box.getCenter(new THREE.Vector3())
    const holder = new THREE.Group() // turns around the dish's centre
    model.scale.setScalar(scale)
    model.position.set(-center.x * scale, -box.min.y * scale + (cfg.yOffset ?? 0), -center.z * scale)
    holder.add(model)
    this.scene.add(holder)
    const fs = new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3())
    this.shadow.scale.set(fs.x * 1.5, fs.z * 1.5, 1)

    // Same view as a diner: a little above, looking down; framed tighter than the full-screen viewer
    const target = new THREE.Vector3(0, fs.y * 0.3, 0)
    const dist = 1.8 + fs.y * 0.55
    this.camera.position.copy(target).addScaledVector(new THREE.Vector3(0, 0.62, 1).normalize(), dist)
    this.camera.lookAt(target)

    const ctx = this.sheet.getContext('2d')!
    ctx.clearRect(0, 0, this.sheet.width, this.sheet.height)
    for (let f = 0; f < SPIN_FRAMES; f++) {
      holder.rotation.y = (cfg.rotationY ?? 0) + (f / SPIN_FRAMES) * Math.PI * 2
      this.renderer.render(this.scene, this.camera)
      ctx.drawImage(this.renderer.domElement, (f % SPIN_COLS) * FRAME_W, Math.floor(f / SPIN_COLS) * FRAME_H)
      await sleep(0) // let touches through on slow tablets
      if (busyNow()) await waitQuiet() // someone is using the menu: wait
    }
    this.scene.remove(holder)
    holder.remove(model)
    const blob = await new Promise<Blob | null>((r) => this.sheet.toBlob(r, 'image/webp', 0.82))
    if (!blob || blob.type !== 'image/webp') throw new Error('this WebView cannot save WebP pictures')
    return blob
  }

  dispose() {
    this.shadow.geometry.dispose()
    const m = this.shadow.material as THREE.MeshBasicMaterial
    m.map?.dispose()
    m.dispose()
    this.env.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.sheet.width = this.sheet.height = 0
  }
}

function shadowTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(0,0,0,0.55)')
  grad.addColorStop(0.6, 'rgba(0,0,0,0.18)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(c)
}

export const spinDebug = { ready: () => ready.size, queued: () => queue.length, busy: () => running }
if (typeof window !== 'undefined') (window as Window & { __spin?: typeof spinDebug }).__spin = spinDebug
