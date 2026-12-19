import { useEffect, useRef } from 'react'

/**
 * Calls onIdle once after `seconds` with no touch, key or scroll.
 * Listeners are passive and only reset a timestamp, so they cost nothing while scrolling.
 */
export function useIdle(seconds: number, onIdle: () => void, enabled = true) {
  const cb = useRef(onIdle)
  useEffect(() => {
    cb.current = onIdle
  }, [onIdle])

  useEffect(() => {
    if (!enabled) return
    let last = Date.now()
    let fired = false
    const touch = () => {
      last = Date.now()
      fired = false
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'scroll'] as const
    for (const e of events) window.addEventListener(e, touch, { passive: true, capture: true })
    const timer = window.setInterval(() => {
      if (!fired && Date.now() - last >= seconds * 1000) {
        fired = true
        cb.current()
      }
    }, 1000)
    return () => {
      for (const e of events) window.removeEventListener(e, touch, { capture: true })
      window.clearInterval(timer)
    }
  }, [seconds, enabled])
}
