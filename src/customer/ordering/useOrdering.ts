import { useEffect } from 'react'
import { getDatabase } from '../../data/db'
import { syncWithKitchen } from '../../ordering/tableSync'
import { useApp } from '../../store/appStore'
import { useOrder } from '../../store/orderStore'

/** Ordering is shown when the owner switched it on and this is a customer (table) tablet. */
export function useOrderingOn(): boolean {
  return useApp((s) => !!s.settings?.['ordering.enabled'] && s.settings['device.role'] === 'table')
}

/** Every 10 s: resend orders that didn't reach the kitchen, and fetch the status of sent ones. */
export function useTableSync(on: boolean) {
  const viaKitchen = useApp((s) => s.settings?.['ordering.mode'] !== 'waiter')
  useEffect(() => {
    if (!on) return
    void useOrder.getState().refresh()
    if (!viaKitchen) return
    let running = false
    const tick = async () => {
      const s = useApp.getState().settings
      if (running || !s) return
      running = true
      try {
        if (await syncWithKitchen(await getDatabase(), s)) await useOrder.getState().refresh()
      } finally {
        running = false
      }
    }
    const t = window.setInterval(() => void tick(), 10_000)
    return () => window.clearInterval(t)
  }, [on, viaKitchen])
}
