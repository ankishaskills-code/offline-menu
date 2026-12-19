import { lazy, Suspense, useEffect } from 'react'
import { useApp } from './store/appStore'
import { BootScreen, ErrorScreen } from './system/SystemScreens'
import { CustomerApp } from './customer/CustomerApp'
import { KitchenApp } from './kitchen/KitchenApp'
import { useBackButton, useKiosk, useScreenMode } from './kiosk/useKiosk'

// Admin code is only loaded after the hidden long-press, never for customers
const AdminApp = lazy(() => import('./admin/AdminApp'))
const AdminGate = lazy(() => import('./admin/AdminGate'))

export default function App() {
  const { status, boot, mode, pinOpen, endPreview, lockAdmin, settings } = useApp()

  useEffect(() => {
    void boot()
  }, [boot])
  useKiosk()
  useScreenMode()
  useBackButton()

  // A preview left alone must not leave the Admin panel one tap away: it locks when the menu goes idle.
  const idleSec = settings?.['kiosk.idleTimeoutSec'] ?? 90
  useEffect(() => {
    if (mode !== 'preview') return
    let timer = window.setTimeout(lockAdmin, idleSec * 1000)
    const bump = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(lockAdmin, idleSec * 1000)
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    return () => {
      window.clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, bump))
    }
  }, [mode, idleSec, lockAdmin])

  if (status === 'booting') return <BootScreen />
  if (status === 'error') return <ErrorScreen />
  return (
    <>
      <Suspense fallback={<BootScreen />}>
        {mode === 'admin' ? <AdminApp /> : mode === 'customer' && settings?.['device.role'] === 'kitchen' ? <KitchenApp /> : <CustomerApp />}
        {mode === 'preview' && (
          <button
            onClick={endPreview}
            className="fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-gold px-6 py-3 font-semibold text-ink-950 shadow-2xl"
            data-testid="end-preview"
          >
            ← Back to Admin (preview)
          </button>
        )}
      </Suspense>
      {pinOpen && (
        <Suspense fallback={null}>
          <AdminGate />
        </Suspense>
      )}
    </>
  )
}
