import { useEffect } from 'react'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { hasPin } from '../data/auth'
import { getDatabase } from '../data/db'
import { kiosk } from '../native/kiosk'
import { useApp } from '../store/appStore'
import { useCustomer } from '../store/customerStore'
import { isOpen } from './hours'

/**
 * Applies Admin → Settings → Kiosk:
 *  - full screen (system bars hidden) unless staff chose "Leave kiosk"
 *  - lock: with device owner the app stays locked, Admin included (Android's file picker is
 *    allowed). With plain screen pinning the pin is lifted while Admin is open, so photo and
 *    file pickers work, and put back on "Lock & exit" (Android then shows its pin notice).
 *  - start on power-up
 * Nothing locks until an Admin PIN has been set, so a fresh install can always be left.
 */
export function useKiosk() {
  const level = useApp((s) => s.settings?.['kiosk.level'] ?? 'off')
  const mode = useApp((s) => s.mode)
  const suspended = useApp((s) => s.kioskSuspended)

  useEffect(() => {
    void kiosk.setImmersive(!suspended).catch(() => undefined)
  }, [suspended])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const st = await kiosk.status()
        if (cancelled) return
        // Never lock before an Admin PIN exists: on a fresh install nobody could get out
        const pinSet = await hasPin(await getDatabase())
        if (cancelled) return
        const want = pinSet && level !== 'off' && !suspended && (st.deviceOwner || mode === 'customer')
        if (want && st.lockTask === 'none') await kiosk.lock()
        else if (!want && st.lockTask !== 'none') await kiosk.unlock()
      } catch (err) {
        console.warn('kiosk', err)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [level, mode, suspended])

  useEffect(() => {
    void kiosk.setAutostart(level !== 'off').catch(() => undefined)
  }, [level])
}

/** Android back button: closes the top layer; never leaves the app. */
export function useBackButton() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const handle = CapApp.addListener('backButton', () => {
      const app = useApp.getState()
      const c = useCustomer.getState()
      if (app.pinOpen) return app.closePin()
      if (app.mode === 'admin') return
      if (c.viewerItemId) return c.closeViewer()
      if (c.openItemId) return c.closeItem()
    })
    return () => {
      void handle.then((h) => h.remove())
    }
  }, [])
}

export const DIM_LEVEL = 0.05

/**
 * Screen modes:
 *  - always_on: the screen never sleeps while the app is open
 *  - business_hours: stays on during opening hours, sleeps normally outside them
 *  - dim_after: stays on but dims after N minutes without a touch; a touch brightens it
 * The kitchen screen always stays on.
 */
export function useScreenMode() {
  const settings = useApp((s) => s.settings)
  const mode = settings?.['screen.mode'] ?? 'always_on'
  const role = settings?.['device.role'] ?? 'table'
  const hours = settings?.['screen.businessHours'] ?? { open: '10:00', close: '23:00' }
  const dimMin = settings?.['screen.dimAfterMin'] ?? 10

  useEffect(() => {
    if (role === 'kitchen' || mode === 'always_on') {
      void kiosk.keepScreenOn(true)
      void kiosk.setBrightness(-1)
      return
    }
    if (mode === 'business_hours') {
      void kiosk.setBrightness(-1)
      const apply = () => void kiosk.keepScreenOn(isOpen(hours.open, hours.close))
      apply()
      const t = window.setInterval(apply, 60_000)
      return () => window.clearInterval(t)
    }
    // dim_after
    void kiosk.keepScreenOn(true)
    let dimmed = false
    let timer = 0
    const arm = () => {
      window.clearTimeout(timer)
      if (dimmed) {
        dimmed = false
        void kiosk.setBrightness(-1)
      }
      timer = window.setTimeout(() => {
        dimmed = true
        void kiosk.setBrightness(DIM_LEVEL)
      }, dimMin * 60_000)
    }
    arm()
    const events = ['pointerdown', 'keydown', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, arm, { passive: true }))
    return () => {
      window.clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, arm))
      void kiosk.setBrightness(-1)
    }
  }, [role, mode, hours.open, hours.close, dimMin])
}
