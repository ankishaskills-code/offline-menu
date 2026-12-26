import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { Button } from '../admin/ui'
import { loadPayments, loadPlans, loadPlatformSettings, reloadRestaurant, sb } from './api'
import { STATE_COLOR, STATE_LABEL, planPeriod, planStatus, rupees, shortDate, upiLink, whatsappLink, type Payment, type Plan, type PlatformSettings } from './plan'
import { useOwner } from './store'

/** The owner's plan: status, paying by UPI, payment history, sign out. */
export function AccountTab({ email, onSwitch }: { email: string; onSwitch?: () => void }) {
  const r = useOwner((s) => s.restaurant)!
  const [plans, setPlans] = useState<Plan[]>([])
  const [payments, setPayments] = useState<Payment[] | null>(null)
  const [settings, setSettings] = useState<PlatformSettings | null>(null)
  const [chosen, setChosen] = useState<Plan | null>(null)
  const [qr, setQr] = useState('')
  const [err, setErr] = useState('')

  useEffect(() => {
    let live = true
    Promise.all([loadPlans(), loadPayments(r.id), loadPlatformSettings(), reloadRestaurant(r.id)])
      .then(([p, pay, s, fresh]) => {
        if (!live) return
        setPlans(p)
        setPayments(pay)
        setSettings(s)
        const cur = useOwner.getState().restaurant
        if (cur?.id === fresh.id) useOwner.setState({ restaurant: { ...cur, ...fresh } })
      })
      .catch((e) => live && setErr(e instanceof Error ? e.message : String(e)))
    return () => {
      live = false
    }
  }, [r.id])

  const note = chosen ? `Menu3D ${r.slug} ${chosen.id}` : ''
  const link = chosen && settings?.upi_id ? upiLink(settings, chosen.price_minor, note) : ''
  useEffect(() => {
    if (!link) return setQr('')
    void QRCode.toString(link, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#17130f', light: '#ffffff' } }).then(setQr)
  }, [link])

  const st = planStatus(r)
  const planName = (id: string | null) => plans.find((p) => p.id === id)?.name ?? id ?? ''
  const current = r.plan === 'trial' ? 'Free trial' : planName(r.plan)
  const daysText = (n: number) => `${n} day${n === 1 ? '' : 's'}`

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-ink-800 p-5" data-testid="plan-card">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Plan</h2>
          <span className="rounded-full px-3 py-1 text-xs font-bold text-ink-950" style={{ background: STATE_COLOR[st.state] }} data-testid="plan-state" data-state={st.state}>
            {STATE_LABEL[st.state]}
          </span>
        </div>
        <p className="mt-2 text-xl font-bold">{current}</p>
        <p className="mt-1 text-muted" data-testid="plan-until">
          {st.state === 'paused' && `Your menu is paused${r.paused_reason ? `: ${r.paused_reason}` : ''}. Guests can’t see it. Contact us to switch it back on.`}
          {st.state === 'expired' && `Ended on ${shortDate(st.until)}. Please pay to keep your menu online.`}
          {st.state === 'trial' && `Free until ${shortDate(st.until)} (${daysText(st.days)} left).`}
          {(st.state === 'paid' || st.state === 'due_soon') && `Paid until ${shortDate(st.until)} (${daysText(st.days)} left).`}
        </p>
        <p className="mt-1 text-sm text-muted">3D dishes: {r.allow_3d ? 'included' : 'not included (3D is an add-on)'}</p>
      </section>

      <section className="rounded-2xl bg-ink-800 p-5">
        <h2 className="text-lg font-semibold">{r.plan === 'trial' ? 'Choose a plan' : 'Pay / renew'}</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {plans.map((p) => (
            <button
              key={p.id}
              onClick={() => setChosen(p)}
              className={`rounded-2xl p-4 text-left ring-2 ${chosen?.id === p.id ? 'bg-ink-700 ring-gold' : 'bg-ink-900 ring-transparent'}`}
              data-testid="plan-option"
            >
              <span className="block font-semibold">{p.name}</span>
              <span className="mt-1 block text-2xl font-bold text-gold">{rupees(p.price_minor)}</span>
              <span className="block text-sm text-muted">per {planPeriod(p)}</span>
              {p.includes_3d && <span className="mt-2 inline-block rounded-full bg-gold/15 px-2 py-0.5 text-xs text-gold">3D dishes included</span>}
            </button>
          ))}
        </div>
        {chosen && settings && (
          <div className="mt-4 rounded-2xl bg-ink-900 p-4" data-testid="pay-box">
            {settings.upi_id ? (
              <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start">
                {qr && <div className="w-48 shrink-0 rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: qr }} data-testid="upi-qr" />}
                <div className="space-y-2 text-sm">
                  <p className="text-base font-semibold">
                    Pay {rupees(chosen.price_minor)} for {chosen.name}
                  </p>
                  <p className="text-muted">Scan with GPay, PhonePe, Paytm or any UPI app, or pay to:</p>
                  <p className="font-mono text-base" data-testid="upi-id">
                    {settings.upi_id}
                  </p>
                  <a href={link} className="inline-block rounded-xl bg-gold px-4 py-2.5 font-semibold text-ink-950 sm:hidden">
                    Open UPI app
                  </a>
                  <p className="text-muted">After paying, send us the screenshot. Your plan is updated within a day.</p>
                  {settings.whatsapp && (
                    <a
                      href={whatsappLink(settings.whatsapp, `Hi, I paid ${rupees(chosen.price_minor)} for ${chosen.name} for my menu "${r.name}" (${r.slug}). Screenshot attached.`)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block rounded-xl bg-veg px-4 py-2.5 font-semibold text-white"
                      data-testid="whatsapp-link"
                    >
                      Send screenshot on WhatsApp
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-muted">
                Online payment details are not set up yet.{' '}
                {settings.whatsapp ? (
                  <a className="text-gold underline" href={whatsappLink(settings.whatsapp, `Hi, I want the ${chosen.name} plan for "${r.name}" (${r.slug}).`)} target="_blank" rel="noreferrer">
                    Message us on WhatsApp
                  </a>
                ) : (
                  'Please contact us to pay.'
                )}
              </p>
            )}
          </div>
        )}
      </section>

      <section className="rounded-2xl bg-ink-800 p-5">
        <h2 className="text-lg font-semibold">Payments</h2>
        {err && <p className="mt-2 text-sm text-chili">{err}</p>}
        {payments && !payments.length && <p className="mt-2 text-muted">No payments yet.</p>}
        <ul className="mt-2 divide-y divide-ink-700">
          {payments?.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-3 text-sm" data-testid="payment-row">
              <span>
                <span className="block font-semibold">
                  {rupees(p.amount_minor)} · {planName(p.plan_id)}
                </span>
                <span className="block text-muted">
                  {shortDate(p.created_at)} · {p.method.toUpperCase()} · covers {shortDate(p.period_start)} – {shortDate(p.period_end)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-2xl bg-ink-800 p-5">
        <h2 className="text-lg font-semibold">Signed in</h2>
        <p className="mt-1 break-all text-muted">{email}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          {onSwitch && (
            <Button kind="secondary" onClick={onSwitch}>
              Switch restaurant
            </Button>
          )}
          <Button
            kind="secondary"
            onClick={async () => {
              await useOwner.getState().flush()
              useOwner.getState().close()
              await sb.auth.signOut()
            }}
            data-testid="sign-out"
          >
            Sign out
          </Button>
        </div>
      </section>
    </div>
  )
}
