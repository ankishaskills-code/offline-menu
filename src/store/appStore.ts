import { create } from 'zustand'
import { getDatabase } from '../data/db'
import { loadMenu } from '../data/repos/menuRepo'
import { loadSettings, type Settings } from '../data/settings'
import { initStorage } from '../data/storage'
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
  openPin(): void
  closePin(): void
  enterAdmin(): void
  lockAdmin(): void
  startPreview(): void
  endPreview(): void
  boot(): Promise<void>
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
  openPin: () => set({ pinOpen: true }),
  closePin: () => set({ pinOpen: false }),
  enterAdmin: () => set({ pinOpen: false, mode: 'admin' }),
  lockAdmin: () => set({ mode: 'customer', pinOpen: false }),
  startPreview: () => set({ mode: 'preview' }),
  endPreview: () => set({ mode: 'admin' }),

  async boot() {
    set({ status: 'booting', error: null })
    try {
      await initStorage()
      const db = await getDatabase()
      const [menu, settings] = await Promise.all([loadMenu(db), loadSettings(db)])
      document.documentElement.lang = settings['ui.defaultLanguage']
      set({ menu, settings, lang: settings['ui.defaultLanguage'], status: 'ready' })
    } catch (err) {
      console.error(err)
      set({ status: 'error', error: err instanceof Error ? err.message : String(err) })
    }
  },

  async reloadMenu() {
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
