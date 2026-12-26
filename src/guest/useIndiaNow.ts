import { useSyncExternalStore } from 'react'
import { indiaNow, type Now } from '../lib/offers'

/*
 * The time in India, shared by every card and checked twice a minute, so an offer appears
 * and disappears on its own while the menu is open.
 */
let current: Now = indiaNow()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | null = null

function subscribe(fn: () => void) {
  listeners.add(fn)
  if (!timer)
    timer = setInterval(() => {
      const n = indiaNow()
      if (n.minutes !== current.minutes || n.date !== current.date) {
        current = n
        listeners.forEach((l) => l())
      }
    }, 30_000)
  return () => {
    listeners.delete(fn)
    if (!listeners.size && timer) {
      clearInterval(timer)
      timer = null
    }
  }
}

export const useIndiaNow = () => useSyncExternalStore(subscribe, () => current)
