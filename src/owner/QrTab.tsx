import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { Button, Field, TextInput } from '../admin/ui'
import { tableLink } from '../lib/cloud'
import { useOwner } from './store'

interface Code {
  label: string
  link: string
  svg: string
}

/** QR codes for every table (and one without a table), to print or download. */
export function QrTab() {
  const { draft, restaurant } = useOwner()
  const [count, setCount] = useState('10')
  const [codes, setCodes] = useState<Code[]>([])
  const [copied, setCopied] = useState(false)
  const tables = Math.max(0, Math.min(100, parseInt(count, 10) || 0))
  const slug = restaurant?.slug ?? ''

  useEffect(() => {
    let live = true
    const make = async () => {
      const list: Code[] = []
      const entries: [string, string][] = [['Menu', tableLink(slug)]]
      for (let t = 1; t <= tables; t++) entries.push([`Table ${t}`, tableLink(slug, t)])
      for (const [label, link] of entries) {
        list.push({ label, link, svg: await QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#17130f', light: '#ffffff' } }) })
      }
      if (live) setCodes(list)
    }
    void make()
    return () => {
      live = false
    }
  }, [slug, tables])

  if (!draft || !restaurant) return null
  const name = draft.menu.restaurant.name

  const png = async (c: Code) => {
    const url = await QRCode.toDataURL(c.link, { width: 1000, margin: 2, errorCorrectionLevel: 'M' })
    const a = document.createElement('a')
    a.href = url
    a.download = `${slug}-${c.label.toLowerCase().replace(/\s+/g, '-')}.png`
    a.click()
  }

  return (
    <div className="space-y-5">
      <section className="space-y-4 rounded-2xl bg-ink-800 p-5 print:hidden">
        <h2 className="text-lg font-semibold">Your menu link</h2>
        <div className="flex flex-wrap items-center gap-3">
          <code className="min-w-0 flex-1 break-all rounded-xl bg-ink-900 px-4 py-3 text-sm" data-testid="menu-link">
            {tableLink(slug)}
          </code>
          <Button
            kind="secondary"
            className="text-sm"
            onClick={() => {
              void navigator.clipboard?.writeText(tableLink(slug)).then(() => {
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              })
            }}
          >
            {copied ? 'Copied ✓' : 'Copy'}
          </Button>
        </div>
        {!restaurant.published_at && <p className="text-sm text-gold">Press Publish first, or guests will see “menu not found”.</p>}
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Number of tables">
            <TextInput inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, '').slice(0, 3))} className="!w-32" data-testid="qr-count" />
          </Field>
          <Button onClick={() => window.print()} data-testid="qr-print">
            Print table cards
          </Button>
        </div>
        <p className="text-xs text-muted">Each table gets its own code, so the waiter knows the table. “Print” can also save a PDF.</p>
      </section>

      <div className="qr-sheet grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" data-testid="qr-grid">
        {codes.map((c) => (
          <div key={c.label} className="qr-card flex flex-col items-center rounded-2xl bg-[#fbf8f2] p-4 text-center text-ink-900">
            <p className="text-sm font-bold text-[#8a6d3b]">{name}</p>
            <p className="mt-1 text-xs leading-tight">
              Scan for our <b>3D menu</b>
              <br />
              <span className="text-[10px] text-ink-600">3D मेन्यू के लिए स्कैन करें</span>
            </p>
            <div className="my-2 w-full max-w-[150px] [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: c.svg }} />
            <p className="text-lg font-extrabold">{c.label}</p>
            <button onClick={() => void png(c)} className="mt-1 text-xs font-semibold text-[#8a6d3b] underline print:hidden">
              Download PNG
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
