import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store/appStore'
import { useAdmin } from './adminStore'
import BrandingPage from './pages/BrandingPage'
import CategoriesPage from './pages/CategoriesPage'
import ItemsPage from './pages/ItemsPage'
import SettingsPage from './pages/SettingsPage'
import TransferPage from './pages/TransferPage'
import { Toast } from './ui'

type Tab = 'items' | 'categories' | 'branding' | 'transfer' | 'settings'

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'items', label: 'Dishes', icon: '🍽' },
  { id: 'categories', label: 'Categories', icon: '🗂' },
  { id: 'branding', label: 'Branding', icon: '🎨' },
  { id: 'transfer', label: 'Backup & USB', icon: '📦' },
  { id: 'settings', label: 'Settings', icon: '⚙' },
]

/** Admin logs itself out after this long without a touch, so customers can't wander in. */
const ADMIN_IDLE_MS = 5 * 60 * 1000

export default function AdminApp() {
  const { lockAdmin, startPreview, menu: liveMenu } = useApp()
  const { menu, toast, refresh } = useAdmin()
  const [tab, setTab] = useState<Tab>('items')
  // Pages with unsaved edits register here so switching tabs can warn.
  const dirtyRef = useRef(false)

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Admin idle auto-logout
  useEffect(() => {
    let timer = window.setTimeout(lockAdmin, ADMIN_IDLE_MS)
    const bump = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(lockAdmin, ADMIN_IDLE_MS)
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    return () => {
      window.clearTimeout(timer)
      events.forEach((e) => window.removeEventListener(e, bump))
    }
  }, [lockAdmin])

  const go = (next: Tab) => {
    if (next === tab) return
    if (dirtyRef.current && !window.confirm('You have unsaved changes. Leave without saving?')) return
    dirtyRef.current = false
    setTab(next)
  }

  const leave = (fn: () => void) => {
    if (dirtyRef.current && !window.confirm('You have unsaved changes. Leave without saving?')) return
    dirtyRef.current = false
    fn()
  }

  return (
    <div className="flex h-full bg-ink-950 text-cream" data-testid="admin">
      <nav className="flex w-56 shrink-0 flex-col border-r border-ink-700 bg-ink-900 p-4">
        <div className="mb-6 px-2">
          <p className="text-xs uppercase tracking-widest text-gold">Admin</p>
          <p className="truncate text-lg font-semibold">{liveMenu?.restaurant.name ?? 'Menu'}</p>
        </div>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => go(t.id)}
            className={`mb-1 flex items-center gap-3 rounded-xl px-4 py-3.5 text-left text-base font-medium ${tab === t.id ? 'bg-ink-700 text-cream' : 'text-cream/70'}`}
            data-testid={`admin-tab-${t.id}`}
          >
            <span aria-hidden>{t.icon}</span>
            {t.label}
          </button>
        ))}
        <div className="flex-1" />
        <button type="button" onClick={() => leave(startPreview)} className="mb-2 rounded-xl bg-ink-700 px-4 py-3.5 text-left font-medium" data-testid="admin-preview">
          👁 Preview menu
        </button>
        <button type="button" onClick={() => leave(lockAdmin)} className="rounded-xl bg-gold px-4 py-3.5 text-left font-semibold text-ink-950" data-testid="admin-lock">
          🔒 Lock &amp; exit
        </button>
        <p className="mt-3 px-2 text-xs text-muted">Locks itself after 5 minutes without a touch.</p>
      </nav>

      <main className="flex min-w-0 flex-1">
        {!menu ? (
          <div className="m-auto h-10 w-10 animate-spin rounded-full border-4 border-ink-600 border-t-gold" />
        ) : tab === 'items' ? (
          <ItemsPage menu={menu} dirtyRef={dirtyRef} />
        ) : tab === 'categories' ? (
          <CategoriesPage menu={menu} dirtyRef={dirtyRef} />
        ) : tab === 'branding' ? (
          <BrandingPage menu={menu} dirtyRef={dirtyRef} />
        ) : tab === 'transfer' ? (
          <TransferPage menu={menu} />
        ) : (
          <SettingsPage />
        )}
      </main>

      {toast && <Toast message={toast.message} kind={toast.kind} />}
    </div>
  )
}
