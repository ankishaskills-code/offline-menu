import { Capacitor, registerPlugin } from '@capacitor/core'
import type { FileStore } from './fileStore'

interface MenuFilesPlugin {
  saveAs(options: { path: string; fileName: string }): Promise<{ saved: boolean; name?: string }>
}
const MenuFiles = registerPlugin<MenuFilesPlugin>('MenuFiles')

/**
 * Lets the owner save a package from private storage to Downloads or a USB pendrive,
 * using Android's own "Save to" screen. In browser development it downloads the file.
 */
export async function saveCopy(store: FileStore, relPath: string, fileName: string): Promise<{ saved: boolean; name?: string }> {
  if (Capacitor.isNativePlatform()) return MenuFiles.saveAs({ path: relPath, fileName })
  const blob = await store.read('device', relPath)
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return { saved: true, name: fileName }
}
