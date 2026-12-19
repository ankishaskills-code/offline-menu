import { useCallback, useEffect, type CSSProperties } from 'react'
import { useApp } from '../store/appStore'
import { useCustomer } from '../store/customerStore'
import { ItemDetail } from './ItemDetail'
import { MenuScreen } from './MenuScreen'
import { WelcomeScreen } from './WelcomeScreen'
import { useIdle } from './useIdle'

/** Customer-facing app: optional welcome screen, the menu, and the item detail view. */
export function CustomerApp() {
  const { menu, settings, setLang } = useApp()
  const { screen, openItemId, reset } = useCustomer()
  const welcomeEnabled = settings?.['welcome.enabled'] ?? true

  // Start on the menu when the restaurant turned the welcome screen off
  useEffect(() => {
    if (!welcomeEnabled) useCustomer.getState().enterMenu()
  }, [welcomeEnabled])

  const onIdle = useCallback(() => {
    reset(welcomeEnabled)
    if (settings) setLang(settings['ui.defaultLanguage'])
  }, [reset, welcomeEnabled, settings, setLang])

  const busy = screen === 'menu' || openItemId !== null
  useIdle(settings?.['kiosk.idleTimeoutSec'] ?? 90, onIdle, busy)

  if (!menu || !settings) return null
  const style = { '--brand': menu.restaurant.primaryColor, '--accent': menu.restaurant.accentColor } as CSSProperties

  return (
    <div className="h-full" style={style}>
      {screen === 'welcome' ? <WelcomeScreen /> : <MenuScreen />}
      {openItemId && <ItemDetail />}
    </div>
  )
}
