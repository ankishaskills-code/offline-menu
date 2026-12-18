import { Capacitor } from '@capacitor/core'
import type { Asset } from './types'

/**
 * Where files live:
 *  - bundled: inside the APK (demo menu), served from the app's own origin
 *  - device:  app-private storage on the tablet (imported photos and 3D models)
 * Both are served from https://localhost, so nothing touches the network.
 */
let dataDirUri: string | null = null

export async function initStorage(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  for (const dir of ['assets/images', 'assets/models', 'backups', 'staging']) {
    await Filesystem.mkdir({ path: dir, directory: Directory.Data, recursive: true }).catch(() => undefined)
  }
  dataDirUri = (await Filesystem.getUri({ path: '', directory: Directory.Data })).uri
}

export function assetUrl(asset: Asset | undefined | null): string | null {
  if (!asset) return null
  if (asset.storage === 'bundled') return asset.relPath
  if (!dataDirUri) return null
  return Capacitor.convertFileSrc(`${dataDirUri.replace(/\/$/, '')}/${asset.relPath}`)
}
