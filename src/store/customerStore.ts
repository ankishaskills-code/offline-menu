import { create } from 'zustand'
import { EMPTY_FILTERS, type MenuFilters } from '../lib/menuFilter'

/** Customer browsing state. Cleared when the tablet is left idle. */
interface CustomerState {
  screen: 'welcome' | 'menu'
  filters: MenuFilters
  openItemId: string | null
  /** Items the detail view can step through (the list the customer opened it from). */
  browseList: string[]
  /** Increments on every reset so the menu can scroll back to the top. */
  resetCount: number
  enterMenu(): void
  setFilters(patch: Partial<MenuFilters>): void
  clearFilters(): void
  openItem(id: string, list: string[]): void
  closeItem(): void
  step(delta: 1 | -1): void
  reset(showWelcome: boolean): void
}

export const useCustomer = create<CustomerState>((set, get) => ({
  screen: 'welcome',
  filters: EMPTY_FILTERS,
  openItemId: null,
  browseList: [],
  resetCount: 0,
  enterMenu: () => set({ screen: 'menu' }),
  setFilters: (patch) => set({ filters: { ...get().filters, ...patch } }),
  clearFilters: () => set({ filters: EMPTY_FILTERS }),
  openItem: (id, list) => set({ openItemId: id, browseList: list }),
  closeItem: () => set({ openItemId: null }),
  step(delta) {
    const { openItemId, browseList } = get()
    if (!openItemId || browseList.length < 2) return
    const idx = browseList.indexOf(openItemId)
    const next = browseList[(idx + delta + browseList.length) % browseList.length]
    set({ openItemId: next })
  },
  reset: (showWelcome) =>
    set((s) => ({
      screen: showWelcome ? 'welcome' : 'menu',
      filters: EMPTY_FILTERS,
      openItemId: null,
      browseList: [],
      resetCount: s.resetCount + 1,
    })),
}))
