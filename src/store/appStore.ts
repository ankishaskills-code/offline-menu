import { create } from 'zustand'
import type { Settings } from '../data/settings'
import { uuid } from '../lib/util'
import type { Lang, Menu } from '../data/types'

interface AppState {
  status: 'booting' | 'ready' | 'error'
  error: string | null
  menu: Menu | null
  settings: Settings | null
  lang: Lang
  /** customer = the menu; admin = Admin panel (after PIN); preview = menu opened from Admin */
  mode: 'customer' | 'admin' | 'preview'
  pinOpen: boolean
  /** Staff chose "Leave kiosk" in Admin: lock and full screen are off until "Lock & exit" */
  kioskSuspended: boolean
  suspendKiosk(): void
  openPin(): void
  closePin(): void
  enterAdmin(): void
  lockAdmin(): void
  startPreview(): void
  endPreview(): void
  boot(): Promise<void>
  /** QR menu on a guest's phone: the menu comes from the published file, not the tablet database. */
  loadGuest(menu: Menu, settings: Settings): void
  reloadMenu(): Promise<void>
  setLang(lang: Lang): void
}

export const useApp = create<AppState>((set, get) => ({
  status: 'booting',
  error: null,
  menu: null,
  settings: null,
  lang: 'en',
  mode: 'customer',
  pinOpen: false,
  kioskSuspended: false,
  suspendKiosk: () => set({ kioskSuspended: true }),
  openPin: () => set({ pinOpen: true }),
  closePin: () => set({ pinOpen: false }),
  enterAdmin: () => set({ pinOpen: false, mode: 'admin' }),
  lockAdmin: () => set({ mode: 'customer', pinOpen: false, kioskSuspended: false }),
  startPreview: () => set({ mode: 'preview' }),
  endPreview: () => set({ mode: 'admin' }),

  async boot() {
    set({ status: 'booting', error: null })
    try {
      // Loaded on demand so the QR web menu (which never opens the database) stays small
      const [{ getDatabase }, { loadMenu }, { loadSettings, saveSetting }, { initStorage }, { pruneOrders }] = await Promise.all([
        import('../data/db'),
        import('../data/repos/menuRepo'),
        import('../data/settings'),
        import('../data/storage'),
        import('../ordering/orders'),
      ])
      await initStorage()
      const db = await getDatabase()
      const [menu, settings] = await Promise.all([loadMenu(db), loadSettings(db)])
      // Identity of this tablet and the current group of guests, made once
      for (const key of ['device.id', 'order.visitId'] as const) {
        if (!settings[key]) {
          settings[key] = uuid()
          await saveSetting(db, key, settings[key])
        }
      }
      // Orders older than 30 days are cleared so the tablet stays fast for years
      await pruneOrders(db).catch((err) => console.warn('Could not clear old orders', err))
      document.documentElement.lang = settings['ui.defaultLanguage']
      set({ menu, settings, lang: settings['ui.defaultLanguage'], status: 'ready' })
    } catch (err) {
      console.error(err)
      set({ status: 'error', error: err instanceof Error ? err.message : String(err) })
    }
  },

  loadGuest(menu, settings) {
    document.documentElement.lang = settings['ui.defaultLanguage']
    set({ menu, settings, lang: settings['ui.defaultLanguage'], status: 'ready', error: null })
  },

  async reloadMenu() {
    const [{ getDatabase }, { loadMenu }, { loadSettings }] = await Promise.all([import('../data/db'), import('../data/repos/menuRepo'), import('../data/settings')])
    const db = await getDatabase()
    const [menu, settings] = await Promise.all([loadMenu(db), loadSettings(db)])
    set({ menu, settings })
  },

  setLang(lang) {
    const allowed = get().settings?.['ui.languages'] ?? ['en']
    if (allowed.includes(lang)) {
      document.documentElement.lang = lang
      set({ lang })
    }
  },
}))
