import { create } from 'zustand'
import { getDatabase } from '../data/db'
import type { Database } from '../data/database'
import { loadMenu } from '../data/repos/menuRepo'
import type { Menu } from '../data/types'
import { useApp } from '../store/appStore'

/** Admin sees every dish and category, hidden ones included. */
interface AdminState {
  menu: Menu | null
  toast: { message: string; kind: 'ok' | 'error' } | null
  refresh(): Promise<void>
  notify(message: string, kind?: 'ok' | 'error'): void
  /** Runs a change, refreshes both menus and shows a message. Returns false when it failed. */
  run(action: (db: Database) => Promise<unknown>, okMessage?: string): Promise<boolean>
}

let toastTimer: number | undefined

export const useAdmin = create<AdminState>((set, get) => ({
  menu: null,
  toast: null,
  async refresh() {
    const db = await getDatabase()
    set({ menu: await loadMenu(db, { includeHidden: true }) })
  },
  notify(message, kind = 'ok') {
    window.clearTimeout(toastTimer)
    set({ toast: { message, kind } })
    toastTimer = window.setTimeout(() => set({ toast: null }), kind === 'ok' ? 2200 : 4500)
  },
  async run(action, okMessage) {
    try {
      const db = await getDatabase()
      await action(db)
      await Promise.all([get().refresh(), useApp.getState().reloadMenu()])
      if (okMessage) get().notify(okMessage)
      return true
    } catch (err) {
      console.error(err)
      get().notify(err instanceof Error ? err.message : String(err), 'error')
      return false
    }
  },
}))

/** Set to true while a page has unsaved edits. */
export type DirtyRef = { current: boolean }
