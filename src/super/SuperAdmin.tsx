import { useCallback, useEffect, useMemo, useState } from 'react'
import { Button, Confirm, Field, Segmented, TextInput, Toggle, minorToPrice, priceToMinor } from '../admin/ui'
import { tableLink } from '../lib/cloud'
import { Sheet } from '../owner/MenuTab'
import { STATE_COLOR, STATE_LABEL, incomeByMonth, planPeriod, planStatus, rupees, shortDate, type Payment, type Plan, type PlanState, type PlatformSettings } from '../owner/plan'
import {
  adminRestaurants, allPayments, allPlans, deletePayment, loadSettings, pauseRestaurant, recordPayment, resumeRestaurant, savePlan, saveSettings, updateRestaurant,
  type AdminRestaurant,
} from './superApi'

/*
 * Super Admin: the platform owner's screen. Every restaurant with its plan status, payments
 * entered by hand (UPI / cash / bank), pause / resume, 3D add-on, plans and prices, UPI details.
 */

type Tab = 'restaurants' | 'payments' | 'plans'

export function SuperAdmin({ onExit }: { onExit: () => void }) {
  const [tab, setTab] = useState<Tab>('restaurants')
  const [list, setList] = useState<AdminRestaurant[] | null>(null)
  const [plans, setPlans] = useState<Plan[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [err, setErr] = useState('')
  const [toast, setToast] = useState('')

  const reload = useCallback(async () => {
    try {
      setErr('')
      const [r, p, pay] = await Promise.all([adminRestaurants(), allPlans(), allPayments()])
      setList(r)
      setPlans(p)
      setPayments(pay)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => {
    void reload()
  }, [reload])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 3500)
    return () => clearTimeout(t)
  }, [toast])

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      await fn()
      setToast(ok)
      await reload()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="min-h-screen pb-24" data-testid="super-admin">
      <header className="sticky top-0 z-30 border-b border-ink-700 bg-ink-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <p className="flex-1 text-lg font-bold">
            Super Admin <span className="text-sm font-normal text-muted">· all restaurants</span>
          </p>
          <Button kind="secondary" className="!px-4 !py-2 text-sm" onClick={onExit} data-testid="super-exit">
            My restaurants
          </Button>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2">
          {(
            [
              ['restaurants', 'Restaurants'],
              ['payments', 'Payments'],
              ['plans', 'Plans & UPI'],
            ] as [Tab, string][]
          ).map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium ${tab === id ? 'bg-cream text-ink-950' : 'text-cream/75'}`} data-testid={`super-tab-${id}`}>
              {label}
            </button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-4 py-5">
        {err && (
          <p className="rounded-xl bg-chili/15 px-4 py-3 text-sm text-chili" role="alert">
            {err}
          </p>
        )}
        {!list ? (
          <p className="text-muted">Loading…</p>
        ) : tab === 'restaurants' ? (
          <RestaurantsView list={list} plans={plans} payments={payments} run={run} />
        ) : tab === 'payments' ? (
          <PaymentsView payments={payments} list={list} plans={plans} run={run} />
        ) : (
          <PlansView plans={plans} run={run} />
        )}
      </main>
      {toast && (
        <div className="fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-2xl bg-veg px-6 py-3 text-sm font-semibold text-white shadow-xl" data-testid="super-toast">
          {toast}
        </div>
      )}
    </div>
  )
}

type Run = (fn: () => Promise<unknown>, ok: string) => Promise<void>

/* ---------------- Restaurants ---------------- */

function RestaurantsView({ list, plans, payments, run }: { list: AdminRestaurant[]; plans: Plan[]; payments: Payment[]; run: Run }) {
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<'all' | PlanState>('all')
  const [paying, setPaying] = useState<AdminRestaurant | null>(null)
  const [pausing, setPausing] = useState<AdminRestaurant | null>(null)

  const rows = useMemo(() => list.map((r) => ({ r, st: planStatus(r) })), [list])
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length }
    for (const { st } of rows) c[st.state] = (c[st.state] ?? 0) + 1
    return c
  }, [rows])
  const thisMonth = incomeByMonth(payments)[0]
  const monthKey = new Date().toISOString().slice(0, 7)
  const shown = rows.filter(({ r, st }) => (filter === 'all' || st.state === filter) && `${r.name} ${r.slug} ${r.owner_email ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()))
  const planName = (id: string) => (id === 'trial' ? 'Trial' : (plans.find((p) => p.id === id)?.name ?? id))

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Restaurants" value={String(counts.all)} />
        <Stat label="Paying" value={String((counts.paid ?? 0) + (counts.due_soon ?? 0))} />
        <Stat label="Need attention" value={String((counts.expired ?? 0) + (counts.due_soon ?? 0))} tone={(counts.expired ?? 0) + (counts.due_soon ?? 0) ? '#e0a100' : undefined} />
        <Stat label="Income this month" value={rupees(thisMonth?.month === monthKey ? thisMonth.total : 0)} testId="stat-income" />
      </div>

      <div className="flex flex-wrap gap-2">
        <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, link or email" className="min-w-0 flex-1" data-testid="super-search" />
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {(['all', 'trial', 'paid', 'due_soon', 'expired', 'paused'] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${filter === f ? 'bg-cream text-ink-950' : 'bg-ink-800 text-cream/80'}`} data-testid={`filter-${f}`}>
            {f === 'all' ? 'All' : STATE_LABEL[f]} {counts[f] ?? 0}
          </button>
        ))}
      </div>

      {!shown.length && <p className="py-8 text-center text-muted">No restaurants here.</p>}
      <div className="space-y-3">
        {shown.map(({ r, st }) => (
          <article key={r.id} className="rounded-2xl bg-ink-800 p-4" data-testid="super-row" data-slug={r.slug}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-lg font-bold">{r.name}</p>
                <p className="truncate text-sm text-muted">
                  /{r.slug} · {r.owner_email ?? 'no email'}
                </p>
              </div>
              <span className="rounded-full px-3 py-1 text-xs font-bold text-ink-950" style={{ background: STATE_COLOR[st.state] }} data-testid="super-state" data-state={st.state}>
                {STATE_LABEL[st.state]}
              </span>
            </div>
            <p className="mt-2 text-sm text-cream/85" data-testid="super-until">
              {planName(r.plan)} · {st.days >= 0 ? `until ${shortDate(st.until)} (${st.days} d)` : `ended ${shortDate(st.until)}`}
              {r.paused_reason && ` · paused: ${r.paused_reason}`}
            </p>
            <p className="mt-1 text-xs text-muted">
              {r.items} dishes · {r.published_at ? `published ${shortDate(r.published_at)}` : 'not published'} · joined {shortDate(r.created_at)} · paid in total {rupees(r.paid_total)}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button className="!px-4 !py-2 text-sm" onClick={() => setPaying(r)} data-testid="record-payment">
                ₹ Record payment
              </Button>
              {r.is_active ? (
                <Button kind="secondary" className="!px-4 !py-2 text-sm" onClick={() => setPausing(r)} data-testid="pause">
                  Pause menu
                </Button>
              ) : (
                <Button kind="secondary" className="!px-4 !py-2 text-sm" onClick={() => void run(() => resumeRestaurant(r), `${r.name}: menu is back online`)} data-testid="resume">
                  Resume menu
                </Button>
              )}
              {r.plan === 'trial' && (
                <Button
                  kind="ghost"
                  className="!px-3 !py-2 text-sm"
                  onClick={() => void run(() => updateRestaurant(r.id, { trial_ends_at: new Date(Math.max(Date.now(), Date.parse(r.trial_ends_at)) + 7 * 86400000).toISOString() }), `${r.name}: trial +7 days`)}
                  data-testid="extend-trial"
                >
                  Trial +7 days
                </Button>
              )}
              <button
                onClick={() => void run(() => updateRestaurant(r.id, { allow_3d: !r.allow_3d }), `${r.name}: 3D ${r.allow_3d ? 'off' : 'on'}`)}
                className={`rounded-xl px-3 py-2 text-sm ${r.allow_3d ? 'bg-gold/20 text-gold' : 'bg-ink-700 text-muted'}`}
                data-testid="toggle-3d"
                data-on={r.allow_3d ? 'yes' : 'no'}
              >
                3D {r.allow_3d ? 'on' : 'off'}
              </button>
              {r.published_at && r.is_active && (
                <a href={tableLink(r.slug)} target="_blank" rel="noreferrer" className="rounded-xl px-3 py-2 text-sm text-cream/80">
                  View menu ↗
                </a>
              )}
            </div>
          </article>
        ))}
      </div>

      {paying && <PaymentSheet r={paying} plans={plans.filter((p) => p.is_active)} onClose={() => setPaying(null)} run={run} />}
      {pausing && <PauseSheet r={pausing} onClose={() => setPausing(null)} run={run} />}
    </>
  )
}

function Stat({ label, value, tone, testId }: { label: string; value: string; tone?: string; testId?: string }) {
  return (
    <div className="rounded-2xl bg-ink-800 p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold" style={tone ? { color: tone } : undefined} data-testid={testId}>
        {value}
      </p>
    </div>
  )
}

function PaymentSheet({ r, plans, onClose, run }: { r: AdminRestaurant; plans: Plan[]; onClose: () => void; run: Run }) {
  const [planId, setPlanId] = useState(plans.find((p) => p.id === r.plan)?.id ?? plans[0]?.id ?? '')
  const plan = plans.find((p) => p.id === planId)
  const [amount, setAmount] = useState(plan ? minorToPrice(plan.price_minor) : '')
  const [method, setMethod] = useState<Payment['method']>('upi')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const minor = priceToMinor(amount)
  const start = new Date(Math.max(Date.now(), r.paid_until ? Date.parse(r.paid_until) : 0))
  const end = plan ? new Date(new Date(start).setMonth(start.getMonth() + plan.months)) : null

  const save = async () => {
    if (!plan || !minor) return
    setBusy(true)
    await run(() => recordPayment({ restaurant: r.id, plan: plan.id, amount: minor, method, reference: reference.trim(), note: note.trim() }), `Payment saved: ${r.name} paid until ${end ? shortDate(end) : ''}`)
    setBusy(false)
    onClose()
  }

  return (
    <Sheet title={`Payment from ${r.name}`} onClose={onClose}>
      <div className="space-y-4" data-testid="payment-sheet">
        <Field label="Plan">
          <select
            value={planId}
            onChange={(e) => {
              setPlanId(e.target.value)
              const p = plans.find((x) => x.id === e.target.value)
              if (p) setAmount(minorToPrice(p.price_minor))
            }}
            className="w-full rounded-xl bg-ink-900 px-4 py-3"
            data-testid="pay-plan"
          >
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {rupees(p.price_minor)} / {planPeriod(p)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Amount received (₹)" error={amount && !minor ? 'Enter an amount' : null}>
          <TextInput value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" data-testid="pay-amount" />
        </Field>
        <Field label="Paid by">
          <Segmented
            value={method}
            onChange={setMethod}
            options={[
              { value: 'upi', label: 'UPI' },
              { value: 'cash', label: 'Cash' },
              { value: 'bank', label: 'Bank' },
              { value: 'other', label: 'Other' },
            ]}
          />
        </Field>
        <Field label="UPI / transaction ID (optional)">
          <TextInput value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} data-testid="pay-ref" />
        </Field>
        <Field label="Note (optional)">
          <TextInput value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
        </Field>
        {end && (
          <p className="rounded-xl bg-ink-900 px-4 py-3 text-sm" data-testid="pay-period">
            Covers {shortDate(start)} – {shortDate(end)}
            {plan?.includes_3d && ' · turns on 3D'}
          </p>
        )}
        <Button className="w-full" disabled={!plan || !minor || busy} onClick={() => void save()} data-testid="pay-save">
          {busy ? 'Saving…' : 'Save payment'}
        </Button>
      </div>
    </Sheet>
  )
}

function PauseSheet({ r, onClose, run }: { r: AdminRestaurant; onClose: () => void; run: Run }) {
  const [reason, setReason] = useState(planStatus(r).state === 'expired' ? 'Payment due' : '')
  return (
    <Sheet title={`Pause ${r.name}?`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-muted">Guests will see “This menu is not available right now”. The owner can still sign in and edit, but cannot publish. Resume puts the same menu back at once.</p>
        <Field label="Reason (the owner sees this)">
          <TextInput value={reason} onChange={(e) => setReason(e.target.value)} maxLength={120} data-testid="pause-reason" />
        </Field>
        <Button
          kind="danger"
          className="w-full"
          onClick={() => {
            onClose()
            void run(() => pauseRestaurant(r, reason.trim()), `${r.name}: menu paused`)
          }}
          data-testid="pause-confirm"
        >
          Pause menu
        </Button>
      </div>
    </Sheet>
  )
}

/* ---------------- Payments ---------------- */

function PaymentsView({ payments, list, plans, run }: { payments: Payment[]; list: AdminRestaurant[]; plans: Plan[]; run: Run }) {
  const [undo, setUndo] = useState<Payment | null>(null)
  const names = new Map(list.map((r) => [r.id, r.name]))
  const months = incomeByMonth(payments)
  const monthName = (k: string) => new Date(`${k}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  return (
    <>
      <section className="rounded-2xl bg-ink-800 p-4">
        <h2 className="mb-2 font-bold">Income by month</h2>
        {!months.length && <p className="text-muted">No payments yet.</p>}
        <ul className="divide-y divide-ink-700">
          {months.map((m) => (
            <li key={m.month} className="flex justify-between py-2 text-sm" data-testid="income-month">
              <span>{monthName(m.month)}</span>
              <span>
                <span className="font-bold">{rupees(m.total)}</span> <span className="text-muted">· {m.count} payments</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-2xl bg-ink-800 p-4">
        <h2 className="mb-2 font-bold">All payments</h2>
        <ul className="divide-y divide-ink-700">
          {payments.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-3 text-sm" data-testid="super-payment">
              <span className="min-w-0">
                <span className="block font-semibold">
                  {rupees(p.amount_minor)} · {names.get(p.restaurant_id) ?? 'deleted restaurant'}
                </span>
                <span className="block text-muted">
                  {shortDate(p.created_at)} · {p.method.toUpperCase()}
                  {p.reference && ` · ${p.reference}`} · {plans.find((x) => x.id === p.plan_id)?.name ?? p.plan_id} · until {shortDate(p.period_end)}
                </span>
              </span>
              <button onClick={() => setUndo(p)} className="shrink-0 text-xs text-chili" data-testid="payment-delete">
                Delete
              </button>
            </li>
          ))}
        </ul>
      </section>
      {undo && (
        <Confirm
          title="Delete this payment?"
          message={`${rupees(undo.amount_minor)} from ${names.get(undo.restaurant_id) ?? 'this restaurant'}. Their paid-until date goes back to the last payment left.`}
          onConfirm={() => {
            const p = undo
            setUndo(null)
            void run(() => deletePayment(p.id), 'Payment deleted')
          }}
          onCancel={() => setUndo(null)}
        />
      )}
    </>
  )
}

/* ---------------- Plans & UPI ---------------- */

function PlansView({ plans, run }: { plans: Plan[]; run: Run }) {
  const [editing, setEditing] = useState<{ plan: Plan; isNew: boolean } | null>(null)
  const [settings, setSettings] = useState<PlatformSettings | null>(null)
  useEffect(() => {
    void loadSettings().then(setSettings)
  }, [])

  return (
    <>
      <section className="rounded-2xl bg-ink-800 p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-bold">Plans and prices</h2>
          <Button
            kind="secondary"
            className="!px-4 !py-2 text-sm"
            onClick={() => setEditing({ plan: { id: '', name: '', price_minor: 0, months: 1, includes_3d: false, is_active: true, sort: plans.length + 1 }, isNew: true })}
            data-testid="plan-add"
          >
            + New plan
          </Button>
        </div>
        <ul className="divide-y divide-ink-700">
          {plans.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-3" data-testid="plan-row">
              <span>
                <span className={`block font-semibold ${p.is_active ? '' : 'text-muted line-through'}`}>{p.name}</span>
                <span className="block text-sm text-muted">
                  {rupees(p.price_minor)} / {planPeriod(p)}
                  {p.includes_3d && ' · 3D'} · id {p.id}
                </span>
              </span>
              <Button kind="ghost" className="!px-3 !py-2 text-sm" onClick={() => setEditing({ plan: p, isNew: false })} data-testid="plan-edit">
                Edit
              </Button>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">Owners see active plans in their Account tab. Changing a price does not change payments already made.</p>
      </section>

      {settings && (
        <section className="space-y-3 rounded-2xl bg-ink-800 p-4">
          <h2 className="font-bold">How owners pay you</h2>
          <Field label="UPI ID" hint="Shown to owners with a QR code for the plan amount">
            <TextInput value={settings.upi_id} onChange={(e) => setSettings({ ...settings, upi_id: e.target.value })} placeholder="yourname@okaxis" data-testid="set-upi" />
          </Field>
          <Field label="Name on UPI">
            <TextInput value={settings.payee_name} onChange={(e) => setSettings({ ...settings, payee_name: e.target.value })} data-testid="set-payee" />
          </Field>
          <Field label="WhatsApp number" hint="Owners send the payment screenshot here">
            <TextInput value={settings.whatsapp} onChange={(e) => setSettings({ ...settings, whatsapp: e.target.value })} inputMode="tel" placeholder="98765 43210" data-testid="set-whatsapp" />
          </Field>
          <Button onClick={() => void run(() => saveSettings(settings), 'Payment details saved')} data-testid="set-save">
            Save
          </Button>
        </section>
      )}

      {editing && <PlanSheet {...editing} onClose={() => setEditing(null)} run={run} />}
    </>
  )
}

function PlanSheet({ plan, isNew, onClose, run }: { plan: Plan; isNew: boolean; onClose: () => void; run: Run }) {
  const [p, setP] = useState(plan)
  const [price, setPrice] = useState(isNew ? '' : minorToPrice(plan.price_minor))
  const minor = priceToMinor(price)
  const idOk = /^[a-z0-9][a-z0-9-]{1,19}$/.test(p.id) && p.id !== 'trial'
  const ok = idOk && p.name.trim() && minor !== null
  return (
    <Sheet title={isNew ? 'New plan' : `Edit ${plan.name}`} onClose={onClose}>
      <div className="space-y-4" data-testid="plan-sheet">
        <Field label="Name">
          <TextInput
            value={p.name}
            onChange={(e) => setP({ ...p, name: e.target.value, id: isNew ? e.target.value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) : p.id })}
            maxLength={40}
            data-testid="plan-name"
          />
        </Field>
        {isNew && (
          <Field label="Short id (fixed later)" error={p.id && !idOk ? 'Small letters, numbers and - only' : null}>
            <TextInput value={p.id} onChange={(e) => setP({ ...p, id: e.target.value.toLowerCase() })} maxLength={20} data-testid="plan-id" />
          </Field>
        )}
        <Field label="Price (₹)">
          <TextInput value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" data-testid="plan-price" />
        </Field>
        <Field label="Paid period">
          <Segmented
            value={p.months}
            onChange={(m) => setP({ ...p, months: m })}
            options={[
              { value: 1, label: '1 month' },
              { value: 3, label: '3 months' },
              { value: 6, label: '6 months' },
              { value: 12, label: '1 year' },
            ]}
          />
        </Field>
        <Toggle label="Includes 3D dishes" checked={p.includes_3d} onChange={(v) => setP({ ...p, includes_3d: v })} />
        <Toggle label="Owners can choose this plan" checked={p.is_active} onChange={(v) => setP({ ...p, is_active: v })} />
        <Button
          className="w-full"
          disabled={!ok}
          onClick={() => {
            onClose()
            void run(() => savePlan({ ...p, name: p.name.trim(), price_minor: minor ?? 0 }, isNew), 'Plan saved')
          }}
          data-testid="plan-save"
        >
          Save plan
        </Button>
      </div>
    </Sheet>
  )
}
