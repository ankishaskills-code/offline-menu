import { create } from 'zustand'
import { loadDraft, publish, renameRestaurant, saveDraft, type PublishStep, type RestaurantRow } from './api'
import type { Draft } from './draft'

type SaveState = 'saved' | 'saving' | 'error'

interface OwnerState {
  restaurant: RestaurantRow | null
  draft: Draft | null
  save: SaveState
  saveError: string
  publishing: PublishStep | null
  open: (r: RestaurantRow) => Promise<void>
  close: () => void
  /** Changes the menu; saved to the cloud a moment later (several quick changes go as one). */
  edit: (fn: (d: Draft) => void) => void
  flush: () => Promise<void>
  publishNow: () => Promise<void>
}

let timer: ReturnType<typeof setTimeout> | null = null
let saving: Promise<void> = Promise.resolve()

export const useOwner = create<OwnerState>((set, get) => {
  const saveNow = async () => {
    timer = null
    const { restaurant, draft } = get()
    if (!restaurant || !draft) return
    set({ save: 'saving' })
    saving = saving.then(async () => {
      try {
        await saveDraft(restaurant.id, draft)
        // A newer change may be waiting; it has its own timer
        if (!timer) set({ save: 'saved', saveError: '' })
      } catch (err) {
        set({ save: 'error', saveError: err instanceof Error ? err.message : String(err) })
      }
    })
    await saving
  }

  return {
    restaurant: null,
    draft: null,
    save: 'saved',
    saveError: '',
    publishing: null,

    open: async (r) => {
      const draft = await loadDraft(r)
      set({ restaurant: r, draft, save: 'saved', saveError: '' })
    },
    close: () => set({ restaurant: null, draft: null }),

    edit: (fn) => {
      const { draft, restaurant } = get()
      if (!draft || !restaurant) return
      const next = structuredClone(draft)
      fn(next)
      // The restaurant list shows the name, so keep it in step
      if (next.menu.restaurant.name !== draft.menu.restaurant.name && next.menu.restaurant.name.trim()) {
        const name = next.menu.restaurant.name.trim()
        set({ restaurant: { ...restaurant, name } })
        void renameRestaurant(restaurant.id, name).catch(() => {})
      }
      set({ draft: next, save: 'saving' })
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => void saveNow(), 700)
    },

    flush: async () => {
      if (timer) {
        clearTimeout(timer)
        await saveNow()
      }
      await saving
    },

    publishNow: async () => {
      const { restaurant } = get()
      if (!restaurant) return
      await get().flush()
      set({ publishing: { stage: 'upload' } })
      try {
        const next = await publish(restaurant, get().draft!, (s) => set({ publishing: s }))
        set({ draft: next, restaurant: { ...restaurant, published_at: new Date().toISOString() }, save: 'saved' })
      } finally {
        set({ publishing: null })
      }
    },
  }
})

// Don't lose the last change when the tab is closed
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (timer || useOwner.getState().save === 'saving') {
      void useOwner.getState().flush()
      e.preventDefault()
    }
  })
}
