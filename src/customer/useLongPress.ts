import { useRef, type PointerEvent } from 'react'

/**
 * Hidden gesture: hold for `ms` to fire. Used to open the Admin PIN pad from the logo,
 * so customers don't find it by accident. Returns props to spread on the element and
 * `fired()` to tell a click apart from the end of a long press.
 */
export function useLongPress(onLongPress: () => void, ms = 3000) {
  const timer = useRef<number | undefined>(undefined)
  const start = useRef<{ x: number; y: number } | null>(null)
  const didFire = useRef(false)
  const cancel = () => {
    window.clearTimeout(timer.current)
    start.current = null
  }
  return {
    props: {
      onPointerDown: (e: PointerEvent) => {
        didFire.current = false
        start.current = { x: e.clientX, y: e.clientY }
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => {
          didFire.current = true
          onLongPress()
        }, ms)
      },
      onPointerMove: (e: PointerEvent) => {
        if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 15) cancel()
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
    },
    fired: () => didFire.current,
  }
}
