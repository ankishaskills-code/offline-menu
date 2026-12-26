import type { Session } from '@supabase/supabase-js'
import { useCallback, useEffect, useState } from 'react'
import { Button, Field, TextInput } from '../admin/ui'
import { tableLink } from '../lib/cloud'
import { SLUG_RE, createRestaurant, isPlatformAdmin, myRestaurants, sb, slugAvailable, slugFrom, type RestaurantRow } from './api'
import { emptyDraft, hasUnpublished, publishProblems } from './draft'
import { ImportTab } from './ImportTab'
import { MenuTab } from './MenuTab'
import { AccountTab } from './AccountTab'
import { STATE_COLOR, planStatus } from './plan'
import { QrTab } from './QrTab'
import { OffersTab } from './OffersTab'
import { RestaurantTab } from './RestaurantTab'
import { useOwner } from './store'
import { SuperAdmin } from '../super/SuperAdmin'

/** The restaurant owner's dashboard (SaaS): sign in, edit the menu, publish, print QR codes. */
export function OwnerApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    void sb.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = sb.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(s)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <Spinner />
  if (recovery && session) return <NewPassword onDone={() => setRecovery(false)} />
  if (!session) return <Login />
  return <SignedIn key={session.user.id} email={session.user.email ?? ''} />
}

/** The platform owner gets Super Admin first; everyone else goes to their restaurants. */
function SignedIn({ email }: { email: string }) {
  const [admin, setAdmin] = useState<boolean | null>(null)
  // ?view=restaurant opens the restaurant dashboard first, even for a platform admin
  const [superMode, setSuperMode] = useState(() => new URLSearchParams(location.search).get('view') !== 'restaurant')
  useEffect(() => {
    void isPlatformAdmin().then(setAdmin)
  }, [])
  if (admin === null) return <Spinner />
  if (admin && superMode) return <SuperAdmin onExit={() => setSuperMode(false)} />
  return (
    <>
      {admin && (
        <button onClick={() => setSuperMode(true)} className="fixed bottom-4 right-4 z-[70] rounded-full bg-cream px-4 py-2 text-sm font-semibold text-ink-950 shadow-xl" data-testid="open-super">
          Super Admin
        </button>
      )}
      <Restaurants email={email} />
    </>
  )
}

function Spinner() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/15 border-t-gold" />
    </div>
  )
}

function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-ink-800 p-6 shadow-2xl sm:p-8">
        <p className="text-sm font-semibold uppercase tracking-widest text-gold">Menu3D</p>
        <h1 className="mt-1 text-2xl font-bold">{title}</h1>
        {sub && <p className="mt-1 text-muted">{sub}</p>}
        <div className="mt-6 space-y-4">{children}</div>
      </div>
    </div>
  )
}

function ErrorText({ text }: { text: string }) {
  return text ? (
    <p className="rounded-xl bg-chili/15 px-4 py-3 text-sm text-chili" role="alert" data-testid="error">
      {text}
    </p>
  ) : null
}

function Login() {
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr('')
    setNote('')
    setBusy(true)
    try {
      const redirect = window.location.href.split('#')[0].split('?')[0]
      if (mode === 'in') {
        const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Wrong email or password.' : error.message)
      } else if (mode === 'up') {
        if (password.length < 8) throw new Error('Use at least 8 characters for the password.')
        const { data, error } = await sb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirect } })
        if (error) throw error
        if (!data.session) setNote('Almost done: open the email we sent you and tap the link, then sign in here.')
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect })
        if (error) throw error
        setNote('If this email has an account, a link to set a new password is on its way.')
      }
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : String(e2))
    } finally {
      setBusy(false)
    }
  }

  const title = mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create your account' : 'Reset password'
  return (
    <Card title={title} sub={mode === 'up' ? '14 days free. No card needed.' : 'Your restaurant’s 3D menu dashboard'}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <TextInput type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="login-email" />
        </Field>
        {mode !== 'forgot' && (
          <Field label="Password">
            <TextInput type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} required value={password} onChange={(e) => setPassword(e.target.value)} data-testid="login-password" />
          </Field>
        )}
        <ErrorText text={err} />
        {note && <p className="rounded-xl bg-veg/15 px-4 py-3 text-sm text-cream">{note}</p>}
        <Button type="submit" disabled={busy} className="w-full" data-testid="login-submit">
          {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send link'}
        </Button>
      </form>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        {mode === 'in' ? (
          <>
            <button className="text-gold" onClick={() => setMode('up')}>
              New here? Create account
            </button>
            <button className="text-muted" onClick={() => setMode('forgot')}>
              Forgot password?
            </button>
          </>
        ) : (
          <button className="text-gold" onClick={() => setMode('in')}>
            ← Back to sign in
          </button>
        )}
      </div>
    </Card>
  )
}

function NewPassword({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < 8) return setErr('Use at least 8 characters.')
    const { error } = await sb.auth.updateUser({ password })
    if (error) return setErr(error.message)
    onDone()
  }
  return (
    <Card title="Set a new password">
      <form onSubmit={submit} className="space-y-4">
        <Field label="New password">
          <TextInput type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <ErrorText text={err} />
        <Button type="submit" className="w-full">
          Save password
        </Button>
      </form>
    </Card>
  )
}

/* ---------------- Restaurants ---------------- */

function Restaurants({ email }: { email: string }) {
  const [list, setList] = useState<RestaurantRow[] | null>(null)
  const [err, setErr] = useState('')
  const [adding, setAdding] = useState(false)
  const { restaurant, open, close } = useOwner()

  const reload = useCallback(async () => {
    try {
      setErr('')
      const rows = await myRestaurants()
      setList(rows)
      // One restaurant (the usual case): straight to its menu
      if (rows.length === 1 && !useOwner.getState().restaurant) await open(rows[0])
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }, [open])

  useEffect(() => {
    void reload()
  }, [reload])

  if (err)
    return (
      <Card title="Could not connect">
        <ErrorText text={err} />
        <Button onClick={reload}>Try again</Button>
      </Card>
    )
  if (!list) return <Spinner />
  if (restaurant) return <Dashboard email={email} onSwitch={list.length > 1 ? close : undefined} />
  if (!list.length || adding)
    return (
      <CreateRestaurant
        onCancel={list.length ? () => setAdding(false) : undefined}
        onCreated={async (r) => {
          setAdding(false)
          setList([...list, r])
          await open(r)
        }}
      />
    )
  return (
    <Card title="Your restaurants">
      {list.map((r) => (
        <button key={r.id} onClick={() => void open(r)} className="flex w-full items-center justify-between rounded-2xl bg-ink-900 px-5 py-4 text-left">
          <span>
            <span className="block font-semibold">{r.name}</span>
            <span className="block text-sm text-muted">/{r.slug}</span>
          </span>
          <span className="text-gold">Open →</span>
        </button>
      ))}
      <Button kind="secondary" className="w-full" onClick={() => setAdding(true)}>
        + Add another restaurant
      </Button>
      <button className="text-sm text-muted" onClick={() => void sb.auth.signOut()}>
        Sign out
      </button>
    </Card>
  )
}

function CreateRestaurant({ onCreated, onCancel }: { onCreated: (r: RestaurantRow) => Promise<void>; onCancel?: () => void }) {
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [free, setFree] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const link = slugTouched ? slug : slugFrom(name)
  const valid = SLUG_RE.test(link)

  useEffect(() => {
    setFree(null)
    if (!valid) return
    const t = setTimeout(() => void slugAvailable(link).then(setFree).catch(() => setFree(null)), 400)
    return () => clearTimeout(t)
  }, [link, valid])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      const r = await createRestaurant(name.trim(), link, emptyDraft(name.trim()))
      await onCreated(r)
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : String(e2))
      setBusy(false)
    }
  }

  return (
    <Card title="Your restaurant" sub="Two things to start. You can change everything else later.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Restaurant name">
          <TextInput required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Sharma Dhaba" data-testid="new-name" />
        </Field>
        <Field
          label="Menu link"
          hint="Printed in your QR codes, so it can't be changed later. Small letters, numbers and -."
          error={link && !valid ? 'Use 3–40 small letters, numbers or -.' : free === false ? 'Taken. Try another.' : null}
        >
          <TextInput
            required
            value={link}
            onChange={(e) => {
              setSlugTouched(true)
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))
            }}
            data-testid="new-slug"
          />
        </Field>
        {valid && <p className="break-all text-xs text-muted">{tableLink(link)}</p>}
        <ErrorText text={err} />
        <Button type="submit" disabled={busy || !name.trim() || !valid || free === false} className="w-full" data-testid="new-create">
          {busy ? 'Creating…' : 'Create'}
        </Button>
        {onCancel && (
          <Button kind="ghost" className="w-full" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </form>
    </Card>
  )
}

/* ---------------- Dashboard ---------------- */

type Tab = 'menu' | 'offers' | 'restaurant' | 'import' | 'qr' | 'account'
const TABS: { id: Tab; label: string }[] = [
  { id: 'menu', label: 'Menu' },
  { id: 'offers', label: 'Offers' },
  { id: 'restaurant', label: 'Restaurant' },
  { id: 'import', label: 'Excel upload' },
  { id: 'qr', label: 'QR codes' },
  { id: 'account', label: 'Account' },
]

function Dashboard({ email, onSwitch }: { email: string; onSwitch?: () => void }) {
  const { restaurant, draft, save, saveError, publishing, publishNow } = useOwner()
  const [tab, setTab] = useState<Tab>('menu')
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'error' } | null>(null)
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), msg.kind === 'ok' ? 3000 : 7000)
    return () => clearTimeout(t)
  }, [msg])
  if (!restaurant || !draft) return <Spinner />

  const unpublished = hasUnpublished(draft)
  const doPublish = async () => {
    const problems = publishProblems(draft)
    if (problems.length) return setMsg({ text: problems[0], kind: 'error' })
    try {
      await publishNow()
      setMsg({ text: 'Live! Guests now see this menu.', kind: 'ok' })
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : String(e), kind: 'error' })
    }
  }

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-30 border-b border-ink-700 bg-ink-950/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-lg font-bold" data-testid="dash-name">
              {restaurant.name}
            </p>
            <p className="truncate text-xs text-muted" data-testid="save-state">
              {save === 'saving' ? 'Saving…' : save === 'error' ? `Not saved: ${saveError}` : 'All changes saved'}
              {' · '}
              {restaurant.published_at ? (unpublished ? <span className="text-gold">changes not live yet</span> : 'live') : <span className="text-gold">not published yet</span>}
            </p>
          </div>
          {restaurant.published_at && (
            <a href={tableLink(restaurant.slug)} target="_blank" rel="noreferrer" className="hidden rounded-xl bg-ink-700 px-4 py-2.5 text-sm font-semibold sm:block">
              View menu ↗
            </a>
          )}
          <Button onClick={doPublish} disabled={!!publishing || (!unpublished && !!restaurant.published_at)} className="!px-4 !py-2.5 text-sm" data-testid="publish">
            {publishing ? (publishing.stage === 'spins' ? `3D ${publishing.done}/${publishing.total}…` : 'Publishing…') : 'Publish'}
          </Button>
        </div>
        <nav className="scroll-x mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2 pb-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-medium ${tab === t.id ? 'bg-cream text-ink-950' : 'text-cream/75'}`}
              data-testid={`tab-${t.id}`}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <PlanBanner onOpen={() => setTab('account')} />
      </header>
      {publishing?.stage === 'spins' && (
        <div className="mx-auto max-w-5xl px-4 pt-3 text-sm text-muted">
          Making turning 3D pictures{publishing.name ? ` of ${publishing.name}` : ''}… keep this tab open.
        </div>
      )}
      <main className="mx-auto max-w-5xl px-4 py-5">
        {tab === 'menu' && <MenuTab onGoImport={() => setTab('import')} />}
        {tab === 'offers' && <OffersTab />}
        {tab === 'restaurant' && <RestaurantTab />}
        {tab === 'import' && <ImportTab onDone={() => setTab('menu')} />}
        {tab === 'qr' && <QrTab />}
        {tab === 'account' && <AccountTab email={email} onSwitch={onSwitch} />}
      </main>
      {msg && (
        <div
          className={`fixed bottom-6 left-1/2 z-[80] max-w-[90vw] -translate-x-1/2 rounded-2xl px-6 py-3 text-center text-sm font-semibold shadow-xl ${msg.kind === 'ok' ? 'bg-veg text-white' : 'bg-chili text-white'}`}
          data-testid="toast"
        >
          {msg.text}
        </div>
      )}
    </div>
  )
}

/** A line under the header when the plan needs attention (trial ending, expired, paused). */
function PlanBanner({ onOpen }: { onOpen: () => void }) {
  const r = useOwner((s) => s.restaurant)
  if (!r) return null
  const st = planStatus(r)
  const text =
    st.state === 'paused' ? 'Your menu is paused: guests can’t see it.'
    : st.state === 'expired' ? 'Your plan has ended. Pay to keep your menu online.'
    : st.state === 'due_soon' ? `Your plan ends in ${st.days} day${st.days === 1 ? '' : 's'}.`
    : st.state === 'trial' && st.days <= 3 ? `Free trial ends in ${st.days} day${st.days === 1 ? '' : 's'}.`
    : ''
  if (!text) return null
  return (
    <button onClick={onOpen} className="block w-full px-4 py-2 text-center text-sm font-semibold text-ink-950" style={{ background: STATE_COLOR[st.state] }} data-testid="plan-banner">
      {text} <span className="underline">See plan</span>
    </button>
  )
}
