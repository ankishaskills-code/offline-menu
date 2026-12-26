import { useState } from 'react'
import { Button, Confirm, Toggle } from '../admin/ui'
import { KitchenBoard } from '../kitchenweb/KitchenBoard'
import { kitchenLink } from '../lib/ordersApi'
import { resetKitchenKey } from './api'
import { useOwner } from './store'

/** Orders: switch ordering on, live orders, and the link for the kitchen screen. */
export function OrdersTab() {
  const { restaurant, draft, edit } = useOwner()
  const [copied, setCopied] = useState(false)
  const [askReset, setAskReset] = useState(false)
  const [err, setErr] = useState('')
  if (!restaurant || !draft) return null
  const on = !!draft.settings.ordering
  const link = kitchenLink(restaurant.slug, restaurant.kitchen_key)

  const copy = async () => {
    await navigator.clipboard?.writeText(link).catch(() => undefined)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  const reset = async () => {
    setAskReset(false)
    try {
      const key = await resetKitchenKey(restaurant.id)
      useOwner.setState({ restaurant: { ...restaurant, kitchen_key: key } })
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <div className="space-y-5">
      <section className="space-y-3 rounded-2xl bg-ink-900 p-4">
        <Toggle
          label="Guests can order from their phone"
          hint="Shows “+ Add” on dishes when the menu is opened from a table QR. Press Publish after changing this."
          checked={on}
          onChange={(v) => edit((d) => void (d.settings.ordering = v))}
          testId="ordering-switch"
        />
        <p className="text-sm text-muted">Guests pay at the end as usual. Prices are checked against your published menu, so nobody can change them on their phone.</p>
      </section>

      <section className="space-y-3 rounded-2xl bg-ink-900 p-4">
        <h2 className="font-bold">Kitchen screen</h2>
        <p className="text-sm text-muted">Open this link on the kitchen phone or tablet (no login needed). Keep it private: anyone with it can see and change orders.</p>
        <div className="flex flex-wrap gap-2">
          <input readOnly value={link} className="min-w-0 flex-1 rounded-xl bg-ink-800 px-3 py-2 text-sm" data-testid="kitchen-link" onFocus={(e) => e.target.select()} />
          <Button kind="secondary" onClick={copy}>
            {copied ? 'Copied ✓' : 'Copy'}
          </Button>
          <a href={link} target="_blank" rel="noreferrer" className="rounded-xl bg-ink-700 px-4 py-2.5 text-sm font-semibold">
            Open ↗
          </a>
          <Button kind="ghost" onClick={() => setAskReset(true)} data-testid="kitchen-reset">
            New link
          </Button>
        </div>
        {err && <p className="text-sm text-chili">{err}</p>}
      </section>

      <section>
        <h2 className="mb-3 font-bold">Today’s orders</h2>
        <KitchenBoard key={restaurant.kitchen_key} slug={restaurant.slug} kitchenKey={restaurant.kitchen_key} compact />
      </section>

      {askReset && (
        <Confirm
          title="Make a new kitchen link?"
          message="The old link stops working at once. Open the new link on your kitchen screen."
          confirmLabel="Make new link"
          danger={false}
          onConfirm={() => void reset()}
          onCancel={() => setAskReset(false)}
        />
      )}
    </div>
  )
}
