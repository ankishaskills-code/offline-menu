import type { Asset, ModelConfig } from '../data/types'
import { assetUrl, deviceFileExists, deviceFileUrl, writeDeviceFile } from '../data/storage'
import { disposeObject } from './modelCache'
import { engineCounter, loadModelFresh } from './engine'
import { Studio } from './spinStudio'

/*
 * Turning dishes on the menu cards.
 *
 * A live 3D scene per card would need one WebGL context each (Android allows only a few) and
 * would heat a budget tablet. Instead each 3D model is photographed once, from 24 angles, by a
 * single hidden renderer. The pictures are saved as one sprite sheet in the tablet's storage,
 * and the card steps through them, which costs about as much as showing a photo.
 */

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
        studio ??= new Studio(async () => {
          await sleep(0) // let touches through on slow tablets
          if (busyNow()) await waitQuiet() // someone is using the menu: wait
        })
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

export const spinDebug = { ready: () => ready.size, queued: () => queue.length, busy: () => running }
if (typeof window !== 'undefined') (window as Window & { __spin?: typeof spinDebug }).__spin = spinDebug
