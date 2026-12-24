import { useRef, useState } from 'react'
import { Button, Confirm } from '../admin/ui'
import { TEMPLATE_CSV, importRows, menuToCsv, parseCsv, type Cell, type SheetImport } from './draft'
import { sampleMenu } from './sample'
import { useOwner } from './store'

/** Whole menu from Excel / CSV, the same sheet to change rates, and the sample menu. */
export function ImportTab({ onDone }: { onDone: () => void }) {
  const { draft, edit } = useOwner()
  const [result, setResult] = useState<(SheetImport & { file: string }) | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [askSample, setAskSample] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  if (!draft) return null

  const read = async (file?: File) => {
    if (!file) return
    setErr('')
    setResult(null)
    setBusy(true)
    try {
      if (file.size > 5 * 1048576) throw new Error('This file is over 5 MB. A menu sheet is usually much smaller.')
      let rows: Cell[][]
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import('read-excel-file/browser')
        rows = (await readSheet(file)) as Cell[][]
      } else if (/\.(csv|txt)$/i.test(file.name)) {
        rows = parseCsv(await file.text())
      } else if (/\.xls$/i.test(file.name)) {
        throw new Error('Old Excel (.xls) files can’t be read. In Excel use File → Save As → “Excel Workbook (.xlsx)” or CSV.')
      } else throw new Error('Choose an Excel (.xlsx) or CSV file.')
      setResult({ ...importRows(draft.menu, rows), file: file.name })
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <section className="space-y-4 rounded-2xl bg-ink-800 p-5">
        <h2 className="text-lg font-semibold">Upload your menu from Excel</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-muted">
          <li>Download the template and fill one dish per row (or use your own sheet with columns Category, Name, Price, Type).</li>
          <li>Upload it here. Dishes already in your menu are updated (new price etc.), new ones are added. Nothing is deleted.</li>
          <li>Add photos and 3D models in the Menu tab, then Publish.</li>
        </ol>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => input.current?.click()} disabled={busy} data-testid="import-pick">
            {busy ? 'Reading…' : 'Upload Excel / CSV'}
          </Button>
          <Button kind="secondary" onClick={() => download('menu-template.csv', TEMPLATE_CSV)}>
            Download template
          </Button>
        </div>
        <input ref={input} type="file" accept=".xlsx,.csv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => void read(e.target.files?.[0]).finally(() => (e.target.value = ''))} data-testid="import-input" />
        {err && (
          <p className="rounded-xl bg-chili/15 px-4 py-3 text-sm text-chili" role="alert">
            {err}
          </p>
        )}
        {result && (
          <div className="rounded-2xl bg-ink-900 p-4" data-testid="import-result">
            <p className="font-semibold">{result.file}</p>
            <p className="mt-1 text-sm">
              {result.added} new dish{result.added === 1 ? '' : 'es'}, {result.updated} updated
              {result.newCategories ? `, ${result.newCategories} new categor${result.newCategories === 1 ? 'y' : 'ies'}` : ''}.
            </p>
            {result.problems.length > 0 && (
              <ul className="mt-2 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-sm text-gold">
                {result.problems.slice(0, 30).map((p) => (
                  <li key={p}>{p}</li>
                ))}
                {result.problems.length > 30 && <li>…and {result.problems.length - 30} more</li>}
              </ul>
            )}
            <div className="mt-4 flex gap-3">
              <Button
                disabled={!result.added && !result.updated}
                onClick={() => {
                  edit((d) => void (d.menu = result.menu))
                  setResult(null)
                  onDone()
                }}
                data-testid="import-apply"
              >
                Add to my menu
              </Button>
              <Button kind="secondary" onClick={() => setResult(null)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-2xl bg-ink-800 p-5">
        <h2 className="text-lg font-semibold">Change many rates at once</h2>
        <p className="text-sm text-muted">Download your menu as a sheet, change the prices in Excel, save, and upload it above.</p>
        <Button kind="secondary" disabled={!draft.menu.items.length} onClick={() => download(`menu-${new Date().toISOString().slice(0, 10)}.csv`, menuToCsv(draft.menu))} data-testid="export-csv">
          Download my menu (CSV)
        </Button>
      </section>

      <section className="space-y-3 rounded-2xl bg-ink-800 p-5">
        <h2 className="text-lg font-semibold">Sample menu</h2>
        <p className="text-sm text-muted">21 dishes with photos and 3D models, to try things out. Replaces the dishes in your menu.</p>
        <Button kind="secondary" onClick={() => setAskSample(true)}>
          Use sample menu
        </Button>
      </section>

      {askSample && (
        <Confirm
          title="Replace your menu with the sample?"
          message={`Your ${draft.menu.items.length} dish(es) and ${draft.menu.categories.length} categor(ies) will be replaced. Your restaurant name, logo and contact stay.`}
          confirmLabel="Replace"
          onCancel={() => setAskSample(false)}
          onConfirm={() => {
            edit((d) => void (d.menu = sampleMenu(d.menu)))
            setAskSample(false)
            onDone()
          }}
        />
      )}
    </div>
  )
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
