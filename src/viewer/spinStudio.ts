import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { ModelConfig } from '../data/types'
import { disposeObject } from './modelCache'
import { SPIN_COLS, SPIN_FRAMES, SPIN_ROWS } from './spinTicker'

/*
 * Photographs a 3D dish from 24 angles into one WebP sprite sheet (6 × 4 pictures of 320 × 240).
 * Used by the tablet (in the background, spin.ts), by the build tool that prepares the QR menu's
 * sheets, and later by the web dashboard when a restaurant uploads a model.
 */

export const FRAME_W = 320
export const FRAME_H = 240

/** One hidden renderer with the same studio light as the 3D viewer. */
export class Studio {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(30, FRAME_W / FRAME_H, 0.01, 100)
  private readonly env: THREE.Texture
  private readonly shadow: THREE.Mesh
  private readonly sheet: HTMLCanvasElement

  /** `between` runs after every picture, so the caller can pause the work (e.g. while the menu is touched). */
  private readonly between: () => Promise<void>

  constructor(between: () => Promise<void> = () => Promise.resolve()) {
    this.between = between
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
      await this.between()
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
