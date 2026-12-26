import { useMemo, useState } from 'react'
import { Button, Confirm, Field, Segmented, Select, Switch, TextInput, Toggle, minorToPrice, priceToMinor } from '../admin/ui'
import type { Offer } from '../data/types'
import { toHindiName } from '../lib/hindiName'
import { indiaNow, isLive, isOver, offerPrice, whenText } from '../lib/offers'
import { newId, type DraftMenu } from './draft'
import { Sheet } from './MenuTab'
import { useOwner } from './store'

/*
 * Offers (optional): "Sunday Special — Veg Fried Rice ₹249 → ₹199", "Happy Hours 3–6 pm, 20% off".
 * The guest's phone switches them on and off by day / date / time, without publishing again.
 */

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Dishes and varieties an offer can be on: "itemId" (whole dish) or "itemId:variantId". */
function targets(menu: DraftMenu) {
  const out: { key: string; label: string; price: number; group: string }[] = []
  for (const i of menu.items) {
    if (!i.isActive) continue
    if (!i.variants.length) out.push({ key: i.id, label: i.name, price: i.priceMinor, group: i.id })
    else {
      out.push({ key: i.id, label: `${i.name} (all varieties)`, price: i.priceMinor, group: i.id })
      for (const v of i.variants) out.push({ key: `${i.id}:${v.id}`, label: `${i.name} · ${v.name}`, price: v.priceMinor, group: i.id })
    }
  }
  return out
}

function status(o: Offer) {
  const now = indiaNow()
  if (!o.isActive) return { text: 'Off', cls: 'bg-ink-700 text-muted' }
  if (isOver(o, now)) return { text: 'Ended', cls: 'bg-ink-700 text-muted' }
  if (isLive(o, now)) return { text: 'On now', cls: 'bg-veg/20 text-veg' }
  return { text: 'Scheduled', cls: 'bg-gold/20 text-gold' }
}

export function OffersTab() {
  const { draft, edit } = useOwner()
  const [editing, setEditing] = useState<{ offer: Offer; isNew: boolean } | null>(null)
  if (!draft) return null
  const menu = draft.menu
  const offers = (menu.offers ?? []) as Offer[]
  const all = targets(menu)
  const byKey = new Map(all.map((t) => [t.key, t]))
  const catName = new Map(menu.categories.map((c) => [c.id, c.name]))

  const blank = (): Offer => ({ id: newId('o'), label: '', scope: 'items', itemKeys: [], kind: 'price', value: 0, days: [], teaser: false, isActive: true, i18n: {} })
  const onText = (o: Offer) =>
    o.scope === 'all'
      ? 'Whole menu'
      : o.scope === 'category'
        ? `All of ${catName.get(o.categoryId ?? '') ?? '(removed category)'}`
        : o.itemKeys.map((k) => byKey.get(k)?.label ?? '(removed dish)').join(', ')
  const dealText = (o: Offer) => {
    if (o.kind === 'percent') return `${o.value}% off`
    const t = byKey.get(o.itemKeys[0])
    return t ? `₹${minorToPrice(t.price)} → ₹${minorToPrice(offerPrice(o, t.price))}` : `₹${minorToPrice(o.value)}`
  }
  const save = (o: Offer) => {
    edit((d) => {
      const list = (d.menu.offers ??= [])
      const at = list.findIndex((x) => x.id === o.id)
      if (at >= 0) list[at] = o
      else list.push(o)
    })
    setEditing(null)
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Offers</h2>
          <p className="text-sm text-muted">Optional. Discounts that switch on by themselves on the days and hours you choose.</p>
        </div>
        <Button onClick={() => setEditing({ offer: blank(), isNew: true })} data-testid="offer-new" disabled={!all.length}>
          + New offer
        </Button>
      </div>

      {!offers.length ? (
        <div className="rounded-3xl bg-ink-800 p-6 text-sm text-muted" data-testid="offers-empty">
          <p className="text-base font-semibold text-cream">No offers. Your menu shows normal prices.</p>
          <p className="mt-2">Examples: “Sunday Special — Veg Fried Rice ₹199 every Sunday”, “Happy Hours 3–6 pm, 20% off all Chinese”, “Diwali Offer 10% off the whole menu, 20–25 Oct”.</p>
          <p className="mt-2">Guests see the offer price with the old price crossed out, a badge on the dish, and a “Today’s offers” strip at the top of the menu.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {offers.map((o) => {
            const st = status(o)
            return (
              <li key={o.id} className="flex items-center gap-3 rounded-2xl bg-ink-800 p-4" data-testid="offer-row">
                <button onClick={() => setEditing({ offer: structuredClone(o), isNew: false })} className="min-w-0 flex-1 text-left">
                  <span className="flex items-center gap-2">
                    <b className="truncate">🔥 {o.label}</b>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${st.cls}`} data-testid="offer-status">
                      {st.text}
                    </span>
                  </span>
                  <span className="block truncate text-sm">
                    {onText(o)} · <b>{dealText(o)}</b>
                  </span>
                  <span className="block text-xs text-muted">{whenText(o, 'en')}</span>
                </button>
                <button
                  onClick={() => edit((d) => void ((d.menu.offers ?? []).find((x) => x.id === o.id)!.isActive = !o.isActive))}
                  role="switch"
                  aria-checked={o.isActive}
                  aria-label={`${o.label} on or off`}
                  data-testid="offer-toggle"
                >
                  <Switch on={o.isActive} />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {offers.length > 0 && (
        <p className="rounded-2xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm">
          🧾 The QR menu shows prices only; your staff makes the bill. While an offer is on, tell them to bill the offer price. Press <b>Publish</b> after adding or changing an offer.
        </p>
      )}

      {editing && (
        <OfferForm
          offer={editing.offer}
          isNew={editing.isNew}
          menu={menu}
          all={all}
          onSave={save}
          onDelete={() => {
            edit((d) => void (d.menu.offers = (d.menu.offers ?? []).filter((x) => x.id !== editing.offer.id)))
            setEditing(null)
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function OfferForm({ offer, isNew, menu, all, onSave, onDelete, onClose }: {
  offer: Offer; isNew: boolean; menu: DraftMenu; all: ReturnType<typeof targets>; onSave: (o: Offer) => void; onDelete: () => void; onClose: () => void
}) {
  const [o, setO] = useState<Offer>(offer)
  const [value, setValue] = useState(offer.kind === 'price' ? (offer.value ? minorToPrice(offer.value) : '') : offer.value ? String(offer.value) : '')
  const [hiAuto, setHiAuto] = useState(() => !offer.i18n.hi?.label || offer.i18n.hi.label === toHindiName(offer.label))
  const [find, setFind] = useState('')
  const [err, setErr] = useState('')
  const [askDelete, setAskDelete] = useState(false)
  const set = (p: Partial<Offer>) => setO((x) => ({ ...x, ...p }))
  const setHi = (label: string) => setO((x) => ({ ...x, i18n: { ...x.i18n, hi: { ...x.i18n.hi, label } } }))

  // A new price only makes sense for one dish or variety; several, a category or the menu get % off
  const single = o.scope === 'items' && o.itemKeys.length === 1 ? all.find((t) => t.key === o.itemKeys[0]) : undefined
  const kind = single ? o.kind : 'percent'
  const shown = useMemo(() => {
    const q = find.trim().toLowerCase()
    return q ? all.filter((t) => t.label.toLowerCase().includes(q) || o.itemKeys.includes(t.key)) : all
  }, [all, find, o.itemKeys])

  const toggleKey = (key: string) => set({ itemKeys: o.itemKeys.includes(key) ? o.itemKeys.filter((k) => k !== key) : [...o.itemKeys, key] })
  const toggleDay = (d: number) => set({ days: o.days.includes(d) ? o.days.filter((x) => x !== d) : [...o.days, d].sort() })

  const submit = () => {
    setErr('')
    if (!o.label.trim()) return setErr('Give the offer a name guests will see, e.g. “Sunday Special”.')
    if (o.scope === 'items' && !o.itemKeys.length) return setErr('Choose at least one dish.')
    if (o.scope === 'category' && !o.categoryId) return setErr('Choose a category.')
    let v: number
    if (kind === 'price') {
      const p = priceToMinor(value)
      if (p === null) return setErr('Enter the offer price in rupees, e.g. 199.')
      if (single && p >= single.price) return setErr(`The offer price must be lower than the normal price (₹${minorToPrice(single.price)}).`)
      v = p
    } else {
      v = Number(value)
      if (!Number.isInteger(v) || v < 1 || v > 90) return setErr('Enter the discount as a whole number from 1 to 90, e.g. 20 for 20% off.')
    }
    if (o.startDate && o.endDate && o.endDate < o.startDate) return setErr('The last day is before the first day.')
    if (!!o.startTime !== !!o.endTime) return setErr('Give both a start and an end time, or neither.')
    onSave({
      ...o,
      label: o.label.trim(),
      kind,
      value: v,
      itemKeys: o.scope === 'items' ? o.itemKeys : [],
      categoryId: o.scope === 'category' ? o.categoryId : undefined,
      startDate: o.startDate || undefined,
      endDate: o.endDate || undefined,
      startTime: o.startTime || undefined,
      endTime: o.endTime || undefined,
    })
  }

  const preview = single && kind === 'price' && priceToMinor(value) !== null ? `₹${minorToPrice(single.price)} → ₹${value}` : ''

  return (
    <Sheet title={isNew ? 'New offer' : 'Edit offer'} onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Offer name (guests see it) *">
          <TextInput
            autoFocus={isNew}
            maxLength={40}
            value={o.label}
            onChange={(e) => {
              const label = e.target.value
              set({ label })
              if (hiAuto) setHi(toHindiName(label))
            }}
            placeholder="Sunday Special"
            data-testid="offer-label"
          />
        </Field>
        <Field label="Name in Hindi" hint={hiAuto && o.i18n.hi?.label ? '✨ Written for you · change it if it’s wrong' : undefined}>
          <TextInput
            lang="hi"
            maxLength={40}
            value={o.i18n.hi?.label ?? ''}
            onChange={(e) => {
              setHi(e.target.value)
              setHiAuto(!e.target.value)
            }}
            placeholder="संडे स्पेशल"
            data-testid="offer-label-hi"
          />
        </Field>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">On what</p>
        <Segmented
          value={o.scope}
          onChange={(scope) => set({ scope })}
          options={[
            { value: 'items', label: 'Dishes' },
            { value: 'category', label: 'A category' },
            { value: 'all', label: 'Whole menu' },
          ]}
          testId="offer-scope"
        />
        {o.scope === 'items' && (
          <div className="rounded-2xl bg-ink-900 p-3">
            <TextInput type="search" placeholder="Find a dish" value={find} onChange={(e) => setFind(e.target.value)} className="!py-2" />
            <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto">
              {shown.map((t) => {
                const on = o.itemKeys.includes(t.key)
                const isVariety = t.key.includes(':')
                return (
                  <li key={t.key}>
                    <button
                      onClick={() => toggleKey(t.key)}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${on ? 'bg-gold/15' : ''} ${isVariety ? 'pl-8' : ''}`}
                      aria-pressed={on}
                      data-testid="offer-pick"
                      data-key={t.key}
                    >
                      <span className={`grid h-5 w-5 place-items-center rounded border ${on ? 'border-gold bg-gold text-ink-950' : 'border-ink-600'}`}>{on ? '✓' : ''}</span>
                      <span className="flex-1 truncate">{t.label}</span>
                      <span className="text-muted">₹{minorToPrice(t.price)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
        {o.scope === 'category' && (
          <Select
            value={o.categoryId ?? ''}
            onChange={(categoryId) => set({ categoryId })}
            options={[{ value: '', label: 'Choose a category' }, ...menu.categories.map((c) => ({ value: c.id, label: c.name }))]}
            testId="offer-category"
          />
        )}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Discount *</p>
        {single ? (
          <Segmented
            value={o.kind}
            onChange={(k) => {
              set({ kind: k })
              setValue('')
            }}
            options={[
              { value: 'price', label: 'New price' },
              { value: 'percent', label: '% off' },
            ]}
            testId="offer-kind"
          />
        ) : (
          <p className="text-xs text-muted">For several dishes, a category or the whole menu the discount is a % off.</p>
        )}
        <div className="flex items-center gap-3">
          <TextInput inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder={kind === 'price' ? '₹ 199' : '20'} className="!w-32" data-testid="offer-value" />
          <span className="text-sm text-muted">{kind === 'price' ? preview || 'rupees' : '% off'}</span>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">Days</p>
        <div className="flex flex-wrap gap-2">
          {DAYS.map((d, k) => (
            <button
              key={d}
              onClick={() => toggleDay(k)}
              aria-pressed={o.days.includes(k)}
              className={`rounded-full border px-3 py-1.5 text-sm ${o.days.includes(k) ? 'border-gold bg-gold text-ink-950' : 'border-ink-600'}`}
              data-testid={`offer-day-${k}`}
            >
              {d}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">{o.days.length ? whenText({ ...o, startDate: undefined, endDate: undefined, startTime: undefined, endTime: undefined }, 'en') : 'None chosen: every day.'}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="From date" hint="Optional">
          <TextInput type="date" value={o.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value || undefined })} data-testid="offer-start-date" />
        </Field>
        <Field label="Till date" hint="Optional · the offer ends after this day">
          <TextInput type="date" value={o.endDate ?? ''} onChange={(e) => set({ endDate: e.target.value || undefined })} data-testid="offer-end-date" />
        </Field>
        <Field label="From time" hint="Optional · e.g. Happy Hours">
          <TextInput type="time" value={o.startTime ?? ''} onChange={(e) => set({ startTime: e.target.value || undefined })} data-testid="offer-start-time" />
        </Field>
        <Field label="Till time" hint="Optional">
          <TextInput type="time" value={o.endTime ?? ''} onChange={(e) => set({ endTime: e.target.value || undefined })} data-testid="offer-end-time" />
        </Field>
      </div>

      <Toggle
        label="Show it on other days too"
        hint="Guests see “Every Sunday: ₹199” on the dish, so they come back for it"
        checked={o.teaser}
        onChange={(teaser) => set({ teaser })}
        testId="offer-teaser"
      />
      <Toggle label="Offer on" hint="Off keeps it saved but hidden from guests" checked={o.isActive} onChange={(isActive) => set({ isActive })} testId="offer-active" />

      <p className="rounded-xl bg-ink-900 px-4 py-3 text-sm">
        <b>Guests will see:</b> {whenText(o, 'en')}
      </p>
      {err && (
        <p className="text-sm text-chili" data-testid="offer-error">
          {err}
        </p>
      )}
      <div className="flex flex-wrap justify-between gap-3 pt-2">
        {!isNew ? (
          <Button kind="ghost" className="!text-chili" onClick={() => setAskDelete(true)} data-testid="offer-delete">
            Delete
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-3">
          <Button kind="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} data-testid="offer-save">
            Save
          </Button>
        </div>
      </div>
      {askDelete && <Confirm title="Delete this offer?" message={`“${o.label}” will be removed. Guests stop seeing it after you publish.`} onConfirm={onDelete} onCancel={() => setAskDelete(false)} />}
    </Sheet>
  )
}
