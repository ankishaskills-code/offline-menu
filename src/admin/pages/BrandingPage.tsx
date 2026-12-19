import { useRef, useState } from 'react'
import { removeUnusedAssets, saveRestaurant, type RestaurantInput } from '../../data/repos/adminRepo'
import { getDatabase } from '../../data/db'
import { assetUrl } from '../../data/storage'
import type { Menu } from '../../data/types'
import { formatPrice } from '../../lib/util'
import { importPhoto } from '../media'
import { useAdmin, type DirtyRef } from '../adminStore'
import { Bilingual, Button, Field, Page, Section, TextInput } from '../ui'

const CURRENCIES = [
  { code: 'INR', symbol: '₹' },
  { code: 'USD', symbol: '$' },
  { code: 'EUR', symbol: '€' },
  { code: 'GBP', symbol: '£' },
  { code: 'AED', symbol: 'AED' },
  { code: 'NPR', symbol: 'रू' },
]

export default function BrandingPage({ menu, dirtyRef }: { menu: Menu; dirtyRef: DirtyRef }) {
  const { run, notify } = useAdmin()
  const r0 = menu.restaurant
  const [r, setR] = useState<RestaurantInput>(() => ({ ...r0 }))
  const [busy, setBusy] = useState(false)
  const [local, setLocal] = useState<Record<string, string>>({})
  const logoInput = useRef<HTMLInputElement>(null)
  const coverInput = useRef<HTMLInputElement>(null)

  const patch = (p: Partial<RestaurantInput>) => {
    dirtyRef.current = true
    setR((x) => ({ ...x, ...p }))
  }
  const hi = (field: string, v: string) => patch({ i18n: { ...r.i18n, hi: { ...(r.i18n.hi ?? {}), [field]: v } } })
  const url = (id: string | null) => (id ? (local[id] ?? assetUrl(menu.assets[id])) : null)

  async function pick(file: File | undefined, which: 'logo' | 'cover') {
    if (!file) return
    setBusy(true)
    try {
      const id = await importPhoto(await getDatabase(), file, which === 'logo' ? 'logo' : 'image')
      setLocal((l) => ({ ...l, [id]: URL.createObjectURL(file) }))
      patch(which === 'logo' ? { logoAssetId: id } : { coverAssetId: id })
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    const ok = await run(async (db) => {
      await saveRestaurant(db, r)
      await removeUnusedAssets(db)
    }, 'Branding saved')
    if (ok) dirtyRef.current = false
  }

  const logo = url(r.logoAssetId)
  const cover = url(r.coverAssetId)

  return (
    <Page
      title="Branding"
      actions={
        <Button onClick={() => void save()} disabled={busy} data-testid="brand-save">
          Save
        </Button>
      }
    >
      <div className="max-w-4xl">
        <Section title="Restaurant">
          <Bilingual label="Name" max={80} required en={r.name} hi={r.i18n.hi?.name ?? ''} onEn={(v) => patch({ name: v })} onHi={(v) => hi('name', v)} testId="brand-name" />
          <Bilingual label="Tagline" max={120} en={r.tagline} hi={r.i18n.hi?.tagline ?? ''} onEn={(v) => patch({ tagline: v })} onHi={(v) => hi('tagline', v)} />
          <div className="grid grid-cols-2 gap-4">
            <Field label="Address">
              <TextInput value={r.address} onChange={(e) => patch({ address: e.target.value })} />
            </Field>
            <Field label="Phone">
              <TextInput inputMode="tel" value={r.phone} onChange={(e) => patch({ phone: e.target.value })} />
            </Field>
          </div>
        </Section>

        <Section title="Logo and cover photo" hint="Logo: square PNG with a transparent background looks best. Cover: wide photo for the welcome screen.">
          <div className="flex flex-wrap gap-6">
            <ImageSlot label="Logo" url={logo} square onPick={() => logoInput.current?.click()} onRemove={() => patch({ logoAssetId: null })} />
            <ImageSlot label="Cover photo" url={cover} onPick={() => coverInput.current?.click()} onRemove={() => patch({ coverAssetId: null })} />
          </div>
          <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => (void pick(e.target.files?.[0], 'logo'), (e.target.value = ''))} />
          <input ref={coverInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => (void pick(e.target.files?.[0], 'cover'), (e.target.value = ''))} />
        </Section>

        <Section title="Colours">
          <div className="grid grid-cols-2 gap-4">
            <ColourField label="Main colour (buttons, highlights)" value={r.primaryColor} onChange={(v) => patch({ primaryColor: v })} />
            <ColourField label="Accent colour" value={r.accentColor} onChange={(v) => patch({ accentColor: v })} />
          </div>
        </Section>

        <Section title="Currency">
          <div className="flex flex-wrap gap-2">
            {CURRENCIES.map((c) => (
              <button
                type="button"
                key={c.code}
                onClick={() => patch({ currencyCode: c.code, currencySymbol: c.symbol })}
                className={`rounded-xl px-4 py-3 font-medium ${r.currencyCode === c.code ? 'bg-cream text-ink-950' : 'bg-ink-900 text-cream/80'}`}
              >
                {c.symbol} {c.code}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Currency code" hint="3 letters, e.g. INR">
              <TextInput value={r.currencyCode} maxLength={3} onChange={(e) => patch({ currencyCode: e.target.value.toUpperCase() })} />
            </Field>
            <Field label="Symbol" hint={`Example: ${formatPrice(24900, r.currencySymbol || '?', /^[A-Z]{3}$/.test(r.currencyCode) ? r.currencyCode : 'INR')}`}>
              <TextInput value={r.currencySymbol} maxLength={4} onChange={(e) => patch({ currencySymbol: e.target.value })} />
            </Field>
          </div>
        </Section>

        <Section title="Welcome screen">
          <Bilingual label="Welcome title" max={80} en={r.welcomeTitle} hi={r.i18n.hi?.welcomeTitle ?? ''} onEn={(v) => patch({ welcomeTitle: v })} onHi={(v) => hi('welcomeTitle', v)} />
          <Bilingual label="Welcome message" max={200} multiline en={r.welcomeMessage} hi={r.i18n.hi?.welcomeMessage ?? ''} onEn={(v) => patch({ welcomeMessage: v })} onHi={(v) => hi('welcomeMessage', v)} />
        </Section>
      </div>
    </Page>
  )
}

function ImageSlot({ label, url, square, onPick, onRemove }: { label: string; url: string | null; square?: boolean; onPick: () => void; onRemove: () => void }) {
  return (
    <div>
      <p className="mb-2 text-sm font-medium">{label}</p>
      <button type="button" onClick={onPick} className={`flex items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-ink-600 bg-ink-900 ${square ? 'h-40 w-40' : 'h-40 w-72'}`}>
        {url ? <img src={url} alt="" className={`h-full w-full ${square ? 'object-contain p-2' : 'object-cover'}`} /> : <span className="text-muted">+ Choose</span>}
      </button>
      {url && (
        <button type="button" onClick={onRemove} className="mt-1 text-sm text-muted underline">
          Remove
        </button>
      )}
    </div>
  )
}

function ColourField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label} error={/^#[0-9a-fA-F]{6}$/.test(value) ? null : 'Use the form #c8a96a'}>
      <div className="flex gap-3">
        <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value)} className="h-12 w-16 cursor-pointer rounded-lg border border-ink-600 bg-ink-900" />
        <TextInput value={value} onChange={(e) => onChange(e.target.value.trim())} maxLength={7} />
      </div>
    </Field>
  )
}
