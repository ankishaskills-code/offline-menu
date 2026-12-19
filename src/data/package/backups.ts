import type { Database } from '../database'
import { uuid, nowIso } from '../../lib/util'
import type { FileStore } from './fileStore'
import { exportPackage, type Progress } from './exporter'
import { applyPackage, inspectPackage, type PackageInfo } from './importer'

/** Backups live in the tablet's private storage; the newest ones are kept. */
export const KEEP_BACKUPS = 10

export interface Backup {
  id: string
  fileName: string
  reason: 'manual' | 'pre_import' | 'pre_restore'
  itemCount: number
  sizeBytes: number
  createdAt: string
}

const stamp = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

export async function listBackups(db: Database): Promise<Backup[]> {
  const rows = await db.query<{ id: string; file_name: string; reason: Backup['reason']; item_count: number; size_bytes: number; created_at: string }>(
    'SELECT * FROM backups ORDER BY created_at DESC',
  )
  return rows.map((r) => ({ id: r.id, fileName: r.file_name, reason: r.reason, itemCount: Number(r.item_count), sizeBytes: Number(r.size_bytes), createdAt: r.created_at }))
}

export const backupPath = (b: Pick<Backup, 'fileName'>) => `backups/${b.fileName}`

export async function createBackup(db: Database, store: FileStore, reason: Backup['reason'], onProgress?: Progress): Promise<Backup> {
  const fileName = `menu-backup_${stamp()}_${uuid().slice(0, 4)}.zip`
  const res = await exportPackage(db, store, `backups/${fileName}`, { kind: 'backup', onProgress })
  const b: Backup = { id: uuid(), fileName, reason, itemCount: res.items, sizeBytes: res.size, createdAt: nowIso() }
  await db.transaction((tx) =>
    tx.run('INSERT INTO backups (id, file_name, reason, item_count, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)', [b.id, b.fileName, b.reason, b.itemCount, b.sizeBytes, b.createdAt]),
  )
  // Keep the newest few so storage doesn't fill up
  const all = await listBackups(db)
  for (const old of all.slice(KEEP_BACKUPS)) await deleteBackup(db, store, old.id)
  return b
}

export async function deleteBackup(db: Database, store: FileStore, id: string): Promise<void> {
  const row = await db.get<{ file_name: string }>('SELECT file_name FROM backups WHERE id = ?', [id])
  if (!row) return
  await store.remove(`backups/${row.file_name}`).catch(() => undefined)
  await db.transaction((tx) => tx.run('DELETE FROM backups WHERE id = ?', [id]))
}

/**
 * Imports a package: saves a backup of the current menu first, then replaces it.
 * Used for "Import from USB" and for "Restore" of a backup.
 */
export async function importWithBackup(
  db: Database,
  store: FileStore,
  file: Blob,
  info: PackageInfo,
  opts: { applySettings: boolean; reason: 'pre_import' | 'pre_restore'; onProgress?: Progress },
): Promise<void> {
  await createBackup(db, store, opts.reason, (_s, d, t) => opts.onProgress?.('Backing up the current menu', d, t))
  await applyPackage(db, store, file, info, { applySettings: opts.applySettings, onProgress: opts.onProgress })
}

export async function openBackup(db: Database, store: FileStore, id: string): Promise<{ file: Blob; info: PackageInfo; backup: Backup }> {
  const backup = (await listBackups(db)).find((b) => b.id === id)
  if (!backup) throw new Error('Backup not found')
  const file = await store.read('device', backupPath(backup))
  return { file, info: await inspectPackage(db, file), backup }
}
