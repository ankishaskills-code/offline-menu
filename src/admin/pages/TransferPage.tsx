import { useCallback, useEffect, useRef, useState } from 'react'
import { getDatabase } from '../../data/db'
import { deviceFiles } from '../../data/storage'
import { exportPackage } from '../../data/package/exporter'
import { inspectPackage, type PackageInfo } from '../../data/package/importer'
import { backupPath, createBackup, deleteBackup, importWithBackup, KEEP_BACKUPS, listBackups, openBackup, type Backup } from '../../data/package/backups'
import { PackageError } from '../../data/package/format'
import { saveCopy } from '../../data/package/share'
import type { Menu } from '../../data/types'
import { useApp } from '../../store/appStore'
import { useAdmin } from '../adminStore'
import { Button, Confirm, Page, Section, Toggle } from '../ui'

type Busy = { stage: string; done: number; total: number } | null
type Pending = { file: Blob; info: PackageInfo; source: 'usb' | 'backup'; label: string } | null

const mb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const REASON: Record<Backup['reason'], string> = { manual: 'Manual', pre_import: 'Before an import', pre_restore: 'Before a restore' }
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'menu'
const today = () => new Date().toISOString().slice(0, 10)

export default function TransferPage({ menu }: { menu: Menu }) {
  const { notify, refresh } = useAdmin()
  const [busy, setBusy] = useState<Busy>(null)
  const [backups, setBackups] = useState<Backup[]>([])
  const [pending, setPending] = useState<Pending>(null)
  const [applySettings, setApplySettings] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<{ message: string; problems: string[] } | null>(null)
  const [deleting, setDeleting] = useState<Backup | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const progress = (stage: string, done: number, total: number) => setBusy({ stage, done, total })
  const reloadBackups = useCallback(async () => setBackups(await listBackups(await getDatabase())), [])
  useEffect(() => {
    void reloadBackups()
  }, [reloadBackups])

  const showError = (err: unknown) => {
    if (!(err instanceof PackageError)) console.error(err)
    setError(err instanceof PackageError ? { message: err.message, problems: err.problems } : { message: err instanceof Error ? err.message : String(err), problems: [] })
  }

  async function exportMenu() {
    setError(null)
    const path = `exports/${slug(menu.restaurant.name)}_${today()}.zip`
    try {
      progress('Packing the menu', 0, 1)
      const res = await exportPackage(await getDatabase(), deviceFiles, path, { kind: 'export', onProgress: progress })
      setBusy(null)
      res.warnings.forEach((w) => notify(w, 'error'))
      const saved = await saveCopy(deviceFiles, path, path.split('/')[1])
      notify(saved.saved ? `Saved ${saved.name ?? ''} (${mb(res.size)})` : 'Not saved', saved.saved ? 'ok' : 'error')
    } catch (err) {
      showError(err)
    } finally {
      setBusy(null)
      await deviceFiles.remove(path).catch(() => undefined)
    }
  }

  async function pickPackage(file: File | undefined) {
    if (!file) return
    setError(null)
    setPending(null)
    try {
      progress('Checking the package', 0, 1)
      const info = await inspectPackage(await getDatabase(), file)
      setApplySettings(false)
      setPending({ file, info, source: 'usb', label: file.name })
    } catch (err) {
      showError(err)
    } finally {
      setBusy(null)
    }
  }

  async function pickBackup(b: Backup) {
    setError(null)
    try {
      progress('Checking the backup', 0, 1)
      const { file, info } = await openBackup(await getDatabase(), deviceFiles, b.id)
      setApplySettings(true)
      setPending({ file, info, source: 'backup', label: `Backup of ${when(b.createdAt)}` })
    } catch (err) {
      showError(err)
    } finally {
      setBusy(null)
    }
  }

  async function apply() {
    if (!pending) return
    setConfirming(false)
    try {
      await importWithBackup(await getDatabase(), deviceFiles, pending.file, pending.info, {
        applySettings,
        reason: pending.source === 'backup' ? 'pre_restore' : 'pre_import',
        onProgress: progress,
      })
      setPending(null)
      await Promise.all([refresh(), useApp.getState().reloadMenu(), reloadBackups()])
      notify(pending.source === 'backup' ? 'Backup restored' : 'Menu imported')
    } catch (err) {
      showError(err)
      await reloadBackups()
    } finally {
      setBusy(null)
    }
  }

  async function backupNow() {
    setError(null)
    try {
      await createBackup(await getDatabase(), deviceFiles, 'manual', (_s, d, t) => progress('Backing up', d, t))
      await reloadBackups()
      notify('Backup saved on this tablet')
    } catch (err) {
      showError(err)
    } finally {
      setBusy(null)
    }
  }

  async function copyBackup(b: Backup) {
    try {
      const r = await saveCopy(deviceFiles, backupPath(b), b.fileName)
      if (r.saved) notify(`Saved ${r.name ?? b.fileName}`)
    } catch (err) {
      showError(err)
    }
  }

  const m = pending?.info.manifest

  return (
    <Page title="Backup & USB">
      <div className="max-w-4xl">
        {error && (
          <div className="mb-6 rounded-2xl border border-chili/60 bg-chili/10 p-5" data-testid="transfer-error">
            <p className="font-semibold text-chili">{error.message}</p>
            {error.problems.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-sm text-cream/80">
                {error.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-sm text-muted">Nothing was changed on this tablet.</p>
          </div>
        )}

        {pending && m ? (
          <Section title={pending.source === 'backup' ? 'Restore this backup?' : 'Package checked'}>
            <div className="rounded-xl bg-ink-900 p-5" data-testid="package-report">
              <p className="text-xl font-semibold">{m.restaurantName}</p>
              <p className="text-sm text-muted">
                {pending.label} · made {when(m.createdAt)}
                {m.appVersion ? ` · app ${m.appVersion}` : ''}
              </p>
              <div className="mt-4 grid grid-cols-4 gap-3 text-center">
                {[
                  ['Categories', m.counts.categories],
                  ['Dishes', m.counts.items],
                  ['Photos', m.counts.images],
                  ['3D models', m.counts.models],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-xl bg-ink-800 py-3">
                    <p className="text-2xl font-semibold text-gold">{v}</p>
                    <p className="text-xs text-muted">{k}</p>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-sm text-muted">{mb(pending.info.totalBytes)} of photos and models · every file checked ✓</p>
              {pending.info.warnings.map((w) => (
                <p key={w} className="mt-2 text-sm text-gold">
                  ⚠ {w}
                </p>
              ))}
            </div>
            {pending.info.settings && (
              <Toggle
                label="Also use the settings from the package"
                hint="Languages, ordering on/off, idle time, 3D rotation. This tablet's role and table name are never changed."
                checked={applySettings}
                onChange={setApplySettings}
                testId="apply-settings"
              />
            )}
            <p className="text-sm text-muted">
              Your current menu ({menu.items.length} dishes) will be replaced. A backup of it is saved first, so you can go back from the list below.
            </p>
            <div className="flex gap-3">
              <Button kind="danger" onClick={() => setConfirming(true)} data-testid="package-apply">
                {pending.source === 'backup' ? 'Restore' : 'Replace my menu'}
              </Button>
              <Button kind="secondary" onClick={() => setPending(null)}>
                Cancel
              </Button>
            </div>
          </Section>
        ) : (
          <>
            <Section title="Export the menu" hint="One .zip file with every dish, photo, 3D model and setting. Use it to set up another tablet or to keep a safe copy.">
              <Button onClick={() => void exportMenu()} disabled={!!busy} data-testid="export-menu">
                ⬇ Export menu (.zip)
              </Button>
              <p className="text-sm text-muted">
                Android asks where to save: choose <b>Downloads</b> to copy it to a computer with a USB cable, or choose your <b>USB pendrive</b>.
              </p>
            </Section>

            <Section title="Import a menu" hint="A .zip made with Export on any tablet running this app. It is checked completely before anything changes.">
              <Button kind="secondary" onClick={() => fileInput.current?.click()} disabled={!!busy} data-testid="import-menu">
                ⬆ Choose a menu package…
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  void pickPackage(f)
                }}
                data-testid="import-input"
              />
            </Section>
          </>
        )}

        <Section title="Backups on this tablet" hint={`Made automatically before every import or restore. The newest ${KEEP_BACKUPS} are kept. If the tablet is lost or reset these are lost too, so save a copy to USB now and then.`}>
          <Button kind="secondary" onClick={() => void backupNow()} disabled={!!busy} data-testid="backup-now">
            Back up now
          </Button>
          {!backups.length && <p className="text-sm text-muted">No backups yet.</p>}
          <ul className="space-y-2" data-testid="backup-list">
            {backups.map((b) => (
              <li key={b.id} className="flex items-center gap-3 rounded-xl bg-ink-900 px-4 py-3" data-testid="backup-row">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{when(b.createdAt)}</p>
                  <p className="text-sm text-muted">
                    {REASON[b.reason]} · {b.itemCount} dishes · {mb(b.sizeBytes)}
                  </p>
                </div>
                <Button kind="secondary" onClick={() => void pickBackup(b)} disabled={!!busy} data-testid="backup-restore">
                  Restore
                </Button>
                <Button kind="ghost" onClick={() => void copyBackup(b)} disabled={!!busy}>
                  Save copy
                </Button>
                <Button kind="ghost" onClick={() => setDeleting(b)} aria-label="Delete backup">
                  🗑
                </Button>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      {confirming && pending && m && (
        <Confirm
          title={pending.source === 'backup' ? 'Restore this backup?' : `Replace your menu with "${m.restaurantName}"?`}
          message={`Your ${menu.items.length} current dishes will be replaced by ${m.counts.items} dishes. A backup of the current menu is saved first.`}
          confirmLabel={pending.source === 'backup' ? 'Restore' : 'Replace'}
          onCancel={() => setConfirming(false)}
          onConfirm={() => void apply()}
        />
      )}
      {deleting && (
        <Confirm
          title="Delete this backup?"
          message={`${when(deleting.createdAt)} · ${deleting.itemCount} dishes. This cannot be undone.`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const b = deleting
            setDeleting(null)
            void (async () => {
              await deleteBackup(await getDatabase(), deviceFiles, b.id)
              await reloadBackups()
            })()
          }}
        />
      )}
      {busy && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/70" data-testid="transfer-busy">
          <div className="w-96 rounded-2xl bg-ink-800 p-6">
            <p className="font-medium">{busy.stage}…</p>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-ink-600">
              <div className="h-full bg-gold transition-[width]" style={{ width: `${busy.total ? Math.round((busy.done / busy.total) * 100) : 0}%` }} />
            </div>
            <p className="mt-3 text-xs text-muted">Keep the app open. Large menus with 3D models can take a minute.</p>
          </div>
        </div>
      )}
    </Page>
  )
}
