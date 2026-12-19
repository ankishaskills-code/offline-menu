import { lazy, Suspense, useCallback, useEffect, type CSSProperties } from 'react'
import { useApp } from '../store/appStore'
import { useCustomer } from '../store/customerStore'
import { ItemDetail } from './ItemDetail'
import { MenuScreen } from './MenuScreen'
import { WelcomeScreen } from './WelcomeScreen'
import { useIdle } from './useIdle'
import { CartButton, CartPanel, ConfirmScreen, PlacedScreen } from './ordering/OrderPanels'
import { useOrderingOn, useTableSync } from './ordering/useOrdering'
import { hasOpenOrders, useOrder } from '../store/orderStore'

// Three.js is only downloaded into memory the first time a customer opens 3D
const Viewer3D = lazy(() => import('../viewer/Viewer3D'))

/** Customer-facing app: optional welcome screen, the menu, and the item detail view. */
export function CustomerApp() {
  const { menu, settings, setLang } = useApp()
  const { screen, openItemId, viewerItemId, reset } = useCustomer()
  const welcomeEnabled = settings?.['welcome.enabled'] ?? true

  // Start on the menu when the restaurant turned the welcome screen off
  useEffect(() => {
    if (!welcomeEnabled) useCustomer.getState().enterMenu()
  }, [welcomeEnabled])

  const ordering = useOrderingOn()
  useTableSync(ordering)
  const panel = useOrder((s) => s.panel)
  const cartCount = useOrder((s) => Object.keys(s.cart).length)

  const onIdle = useCallback(() => {
    const o = useOrder.getState()
    // An order waiting for the waiter stays on screen; anything else goes back to the start
    if (o.panel === 'confirm') return
    reset(welcomeEnabled)
    if (settings) setLang(settings['ui.defaultLanguage'])
    o.clearCart()
    o.openPanel(null)
    if (o.visitOrders.length && !hasOpenOrders(o.visitOrders)) void o.newVisit()
  }, [reset, welcomeEnabled, settings, setLang])

  const busy = screen === 'menu' || openItemId !== null || viewerItemId !== null || panel !== null
  // Guests choosing dishes get more time before the tablet resets
  const idleSec = (settings?.['kiosk.idleTimeoutSec'] ?? 90) * (cartCount || panel ? 4 : 1)
  useIdle(idleSec, onIdle, busy)

  if (!menu || !settings) return null
  const style = { '--brand': menu.restaurant.primaryColor, '--accent': menu.restaurant.accentColor } as CSSProperties

  return (
    <div className="h-full" style={style}>
      {screen === 'welcome' ? <WelcomeScreen /> : <MenuScreen />}
      {openItemId && <ItemDetail />}
      {ordering && screen === 'menu' && !openItemId && !viewerItemId && <CartButton />}
      {ordering && panel === 'cart' && <CartPanel />}
      {ordering && panel === 'confirm' && <ConfirmScreen />}
      {ordering && panel === 'placed' && <PlacedScreen />}
      {viewerItemId && (
        <Suspense fallback={<div className="fixed inset-0 z-50 bg-ink-950" />}>
          <Viewer3D />
        </Suspense>
      )}
    </div>
  )
}
