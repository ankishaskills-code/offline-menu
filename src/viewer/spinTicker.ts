// Light part of the turning menu cards (no Three.js): the shared clock that steps every
// visible card through its 24 pictures. The heavy part that makes the pictures is spin.ts.
//
// Each card shows one picture of the sheet (CSS background position); only the small card
// area is repainted, 8 times a second. While the menu scrolls the dishes hold still, so
// scrolling stays as smooth as without them.

export const SPIN_FRAMES = 24
export const SPIN_COLS = 6
export const SPIN_ROWS = 4

const turning = new Set<HTMLElement>()
let frame = 0
let timer: number | undefined
let stillUntil = 0
const FPS = 8 // 24 pictures → one turn every 3 seconds

export const framePosition = (f: number) =>
  `${((f % SPIN_COLS) / (SPIN_COLS - 1)) * 100}% ${(Math.floor(f / SPIN_COLS) / (SPIN_ROWS - 1)) * 100}%`

const waiting = new Set<() => void>()
let settleTimer: number | undefined
function flushWaiting() {
  settleTimer = undefined
  const list = [...waiting]
  waiting.clear()
  for (const cb of list) cb()
}

if (typeof document !== 'undefined') {
  document.addEventListener(
    'scroll',
    () => {
      stillUntil = performance.now() + 250
      if (settleTimer !== undefined) window.clearTimeout(settleTimer)
      if (waiting.size) settleTimer = window.setTimeout(flushWaiting, 250)
    },
    { capture: true, passive: true },
  )
}

/**
 * Runs `cb` once the menu is not scrolling. Cards wait for this before they decode their big
 * picture sheet, so scrolling only ever shows the plain photos. Returns a cancel function.
 */
export function whenStill(cb: () => void): () => void {
  if (performance.now() >= stillUntil) {
    cb()
    return () => {}
  }
  waiting.add(cb)
  if (settleTimer === undefined) settleTimer = window.setTimeout(flushWaiting, Math.max(0, stillUntil - performance.now()))
  return () => waiting.delete(cb)
}

function tick() {
  if (document.hidden || performance.now() < stillUntil) return
  frame = (frame + 1) % SPIN_FRAMES
  const p = framePosition(frame)
  for (const el of turning) el.style.backgroundPosition = p
}

/** Starts (or stops) a card turning. Only cards on screen are registered. */
export function setTurning(el: HTMLElement, on: boolean) {
  if (on) {
    turning.add(el)
    el.style.backgroundPosition = framePosition(frame)
  } else turning.delete(el)
  if (turning.size && timer === undefined) timer = window.setInterval(tick, 1000 / FPS)
  if (!turning.size && timer !== undefined) {
    window.clearInterval(timer)
    timer = undefined
  }
}

export const turningCount = () => turning.size
