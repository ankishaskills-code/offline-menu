import { useRef, useState } from 'react'
import { Button, Field, Segmented, TextInput, Toggle } from '../admin/ui'
import { uploadLogo as sendLogo } from './api'
import type { Draft } from './draft'
import { useOwner } from './store'

/** Name, logo, colours and contact details, plus what the menu shows. */
export function RestaurantTab() {
  const { draft, restaurant, edit } = useOwner()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const logoInput = useRef<HTMLInputElement>(null)
  if (!draft || !restaurant) return null
  const r = draft.menu.restaurant
  const s = draft.settings

  const setR = (patch: Partial<Draft['menu']['restaurant']>) => edit((d) => void Object.assign(d.menu.restaurant, patch))
  const setHi = (key: string, v: string) => edit((d) => void (d.menu.restaurant.i18n = { ...d.menu.restaurant.i18n, hi: { ...d.menu.restaurant.i18n.hi, [key]: v } }))
  const setS = (patch: Partial<Draft['settings']>) => edit((d) => void Object.assign(d.settings, patch))

  const uploadLogo = async (file?: File) => {
    if (!file) return
    setBusy(true)
    setErr('')
    try {
      const url = await sendLogo(restaurant.id, file)
      setR({ logo: url })
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <Box title="Name and logo">
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-ink-900">
            {r.logo ? <img src={r.logo} alt="Logo" className="h-full w-full object-contain" data-testid="logo-preview" /> : <span className="text-xs text-muted">No logo</span>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button kind="secondary" className="text-sm" disabled={busy} onClick={() => logoInput.current?.click()} data-testid="upload-logo">
              {busy ? 'Uploading…' : r.logo ? 'Change logo' : 'Upload logo'}
            </Button>
            {r.logo && (
              <Button kind="ghost" className="text-sm !text-chili" onClick={() => setR({ logo: undefined })}>
                Remove
              </Button>
            )}
          </div>
          <input ref={logoInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void uploadLogo(e.target.files?.[0]).finally(() => (e.target.value = ''))} data-testid="logo-input" />
        </div>
        {err && <p className="text-sm text-chili">{err}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Restaurant name">
            <TextInput maxLength={80} value={r.name} onChange={(e) => setR({ name: e.target.value })} data-testid="rest-name" />
          </Field>
          <Field label="Name in Hindi" hint="Optional">
            <TextInput lang="hi" maxLength={80} value={r.i18n.hi?.name ?? ''} onChange={(e) => setHi('name', e.target.value)} />
          </Field>
          <Field label="Tagline" hint="e.g. Pure veg · Since 1985">
            <TextInput maxLength={120} value={r.tagline} onChange={(e) => setR({ tagline: e.target.value })} data-testid="rest-tagline" />
          </Field>
          <Field label="Tagline in Hindi" hint="Optional">
            <TextInput lang="hi" maxLength={120} value={r.i18n.hi?.tagline ?? ''} onChange={(e) => setHi('tagline', e.target.value)} />
          </Field>
        </div>
      </Box>

      <Box title="Colours">
        <div className="flex flex-wrap gap-6">
          <Colour label="Main colour" value={r.primaryColor} onChange={(v) => setR({ primaryColor: v })} />
          <Colour label="Highlight (badges)" value={r.accentColor} onChange={(v) => setR({ accentColor: v })} />
        </div>
      </Box>

      <Box title="Contact">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Address">
            <TextInput maxLength={200} value={r.address} onChange={(e) => setR({ address: e.target.value })} />
          </Field>
          <Field label="Phone" hint="Guests can tap to call">
            <TextInput type="tel" maxLength={40} value={r.phone} onChange={(e) => setR({ phone: e.target.value })} />
          </Field>
        </div>
      </Box>

      <Box title="Menu options">
        <Field label="Languages">
          <Segmented
            value={s.languages.join(',')}
            onChange={(v) => setS({ languages: v.split(',') as ('en' | 'hi')[], defaultLanguage: v === 'en' ? 'en' : s.defaultLanguage })}
            options={[
              { value: 'en,hi', label: 'English + हिंदी' },
              { value: 'en', label: 'English only' },
            ]}
          />
        </Field>
        <Toggle label="Moving dishes on menu cards" hint="3D dishes turn; photos zoom or turn gently" checked={s.spinCards} onChange={(v) => setS({ spinCards: v })} />
        <Toggle label="Show “ready in” time" checked={s.showPrepTime} onChange={(v) => setS({ showPrepTime: v })} />
        <Toggle label="Show allergens" checked={s.showAllergens} onChange={(v) => setS({ showAllergens: v })} />
      </Box>
      <p className="text-center text-sm text-muted">Changes are saved automatically. Press Publish to show them to guests.</p>
    </div>
  )
}

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl bg-ink-800 p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Colour({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const v = value
  return (
    <label className="flex items-center gap-3">
      <input type="color" value={v} onChange={(e) => onChange(e.target.value)} className="h-12 w-16 cursor-pointer rounded-lg border-0 bg-transparent" />
      <span>
        <span className="block font-medium">{label}</span>
        <span className="block text-xs uppercase text-muted">{v}</span>
      </span>
    </label>
  )
}
