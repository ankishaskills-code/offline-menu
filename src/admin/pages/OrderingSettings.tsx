import { useEffect, useState } from 'react'
import { getDatabase } from '../../data/db'
import { PIN_MAX, PIN_MIN, isValidPin, staffPin } from '../../data/auth'
import { saveSetting, type SettingKey, type Settings } from '../../data/settings'
import { lan } from '../../native/lan'
import { makePairingKey } from '../../ordering/protocol'
import { pingKitchen, KitchenLinkError } from '../../ordering/tableSync'
import { useAdmin } from '../adminStore'
import { Button, Confirm, Field, Section, Segmented, TextInput, Toggle } from '../ui'

type Set = <K extends SettingKey>(key: K, value: Settings[K], msg?: string) => void

/** Admin → Settings: ordering switcher, this tablet's role, waiter PIN and the kitchen link. */
export function OrderingSettings({ settings, set }: { settings: Settings; set: Set }) {
  const on = settings['ordering.enabled']
  const mode = settings['ordering.mode']
  const role = settings['device.role']
  return (
    <Section title="Ordering" hint="Off = menu only. On = guests can choose dishes and place an order from the table.">
      <Field label="This tablet is">
        <Segmented
          value={role}
          onChange={(v) => set('device.role', v, v === 'kitchen' ? 'This tablet is now the kitchen screen' : 'This tablet now shows the menu')}
          options={[
            { value: 'table', label: 'Customer menu (table)' },
            { value: 'kitchen', label: 'Kitchen screen' },
          ]}
          testId="set-role"
        />
      </Field>
      {role === 'kitchen' ? (
        <KitchenPairing settings={settings} />
      ) : (
        <>
          <Toggle label="Allow ordering from this tablet" checked={on} onChange={(v) => set('ordering.enabled', v, v ? 'Ordering turned on' : 'Menu only')} testId="set-ordering" />
          {on && (
            <>
              <Field label="How orders reach the kitchen">
                <Segmented
                  value={mode}
                  onChange={(v) => set('ordering.mode', v)}
                  options={[
                    { value: 'waiter', label: 'Waiter confirms (PIN)' },
                    { value: 'kitchen', label: 'Straight to kitchen tablet' },
                    { value: 'both', label: 'Waiter confirms, then kitchen tablet' },
                  ]}
                  testId="set-order-mode"
                />
              </Field>
              <Field label="Table name or number" hint="Shown on the kitchen ticket, e.g. T4 or Window 2">
                <TableLabel value={settings['device.tableLabel']} onSave={(v) => set('device.tableLabel', v, 'Table name saved')} />
              </Field>
              {mode !== 'kitchen' && <WaiterPin />}
              {mode !== 'waiter' && <KitchenLink settings={settings} />}
            </>
          )}
        </>
      )}
    </Section>
  )
}

function TableLabel({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value)
  return <TextInput value={v} maxLength={20} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== value && onSave(v.trim())} data-testid="set-table-label" />
}

function WaiterPin() {
  const { notify } = useAdmin()
  const [has, setHas] = useState<boolean | null>(null)
  const [pin, setPinText] = useState('')
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    void (async () => setHas(await staffPin.has(await getDatabase())))()
  }, [])

  async function save() {
    if (!isValidPin(pin)) return setErr(`Use ${PIN_MIN}–${PIN_MAX} digits`)
    await staffPin.set(await getDatabase(), pin)
    setPinText('')
    setErr(null)
    setHas(true)
    notify('Waiter PIN saved')
  }

  return (
    <div className="rounded-xl bg-ink-900 p-4">
      <p className="font-medium">Waiter PIN</p>
      <p className="mb-3 text-sm text-muted">
        {has ? 'Set. Waiters type it on the table tablet to confirm an order.' : 'Not set yet: until you set one, the Admin PIN confirms orders. Give waiters their own PIN instead.'}
      </p>
      <div className="flex gap-3">
        <TextInput
          type="password"
          inputMode="numeric"
          placeholder={has ? 'New waiter PIN' : 'Waiter PIN'}
          value={pin}
          onChange={(e) => setPinText(e.target.value.replace(/\D/g, '').slice(0, PIN_MAX))}
          className="max-w-xs"
          data-testid="waiter-pin-input"
        />
        <Button kind="secondary" onClick={() => void save()} disabled={!pin} data-testid="waiter-pin-save">
          {has ? 'Change' : 'Set PIN'}
        </Button>
      </div>
      {err && <p className="mt-2 text-sm text-chili">{err}</p>}
    </div>
  )
}

/** Table tablet → kitchen tablet: find it on the Wi-Fi, enter its pairing key, test. */
function KitchenLink({ settings }: { settings: Settings }) {
  const { notify } = useAdmin()
  const [found, setFound] = useState<{ host: string; name: string }[] | null>(null)
  const [host, setHost] = useState(settings['lan.kitchenHost'])
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const paired = !!settings['lan.kitchenHost'] && !!settings['lan.kitchenKey']

  async function find() {
    setErr(null)
    setBusy('Looking for the kitchen tablet…')
    try {
      const list = await lan.discover()
      setFound(list.filter((k) => k.info.role === 'kitchen').map((k) => ({ host: k.host, name: String(k.info.name ?? 'Kitchen') })))
      if (list.length === 1) setHost(list[0].host)
    } finally {
      setBusy(null)
    }
  }

  async function connect(keyToUse = key, hostToUse = host) {
    setErr(null)
    setBusy('Connecting…')
    try {
      const r = await pingKitchen(hostToUse.trim(), keyToUse)
      const db = await getDatabase()
      await saveSetting(db, 'lan.kitchenHost', hostToUse.trim())
      await saveSetting(db, 'lan.kitchenKey', keyToUse.trim().toUpperCase())
      await saveSetting(db, 'lan.kitchenId', r.kitchenId)
      await saveSetting(db, 'lan.kitchenName', r.name)
      await useAdmin.getState().run(async () => undefined)
      setKey('')
      notify(`Connected to ${r.name}`)
    } catch (e) {
      setErr(e instanceof KitchenLinkError ? e.message : e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="rounded-xl bg-ink-900 p-4" data-testid="kitchen-link">
      <p className="font-medium">Kitchen tablet</p>
      <p className="mb-3 text-sm" data-testid="kitchen-link-status">
        {paired ? (
          <span className="text-veg">
            ✓ Connected to {settings['lan.kitchenName'] || 'kitchen'} ({settings['lan.kitchenHost']})
          </span>
        ) : (
          <span className="text-muted">Not connected. Both tablets must be on the same Wi-Fi. On the kitchen tablet, set "This tablet is" to Kitchen screen.</span>
        )}
      </p>
      {!lan.available && <p className="mb-3 text-sm text-gold">Wi-Fi ordering works in the tablet app (not in a web browser).</p>}
      <div className="flex flex-wrap gap-3">
        <Button kind="secondary" onClick={() => void find()} disabled={!!busy || !lan.available} data-testid="find-kitchen">
          🔍 Find kitchen
        </Button>
        {paired && (
          <Button kind="ghost" onClick={() => void connect(settings['lan.kitchenKey'], settings['lan.kitchenHost'])} disabled={!!busy}>
            Test connection
          </Button>
        )}
      </div>
      {found && (
        <div className="mt-3 space-y-2">
          {!found.length && <p className="text-sm text-muted">No kitchen tablet found. Check it is switched on, on the same Wi-Fi, with the kitchen screen open. Or type its address below.</p>}
          {found.map((k) => (
            <button
              key={k.host}
              type="button"
              onClick={() => setHost(k.host)}
              className={`block w-full rounded-xl px-4 py-3 text-left ${host === k.host ? 'bg-cream text-ink-950' : 'bg-ink-800'}`}
              data-testid="found-kitchen"
            >
              👨‍🍳 {k.name} <span className="text-sm opacity-70">({k.host})</span>
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Field label="Kitchen address">
          <TextInput value={host} onChange={(e) => setHost(e.target.value)} placeholder="192.168.1.20" inputMode="decimal" data-testid="kitchen-host" />
        </Field>
        <Field label="Pairing key (shown on the kitchen screen)">
          <TextInput value={key} onChange={(e) => setKey(e.target.value)} placeholder="ABCD-EFGH" autoCapitalize="characters" data-testid="kitchen-key" />
        </Field>
      </div>
      {err && (
        <p className="mt-2 text-sm text-chili" data-testid="kitchen-link-error">
          {err}
        </p>
      )}
      <Button className="mt-3" onClick={() => void connect()} disabled={!!busy || !host || !key} data-testid="kitchen-connect">
        {busy ?? 'Connect'}
      </Button>
    </div>
  )
}

/** On the kitchen tablet: its pairing key, and making a new one. */
function KitchenPairing({ settings }: { settings: Settings }) {
  const { run } = useAdmin()
  const [confirm, setConfirm] = useState(false)
  const [addresses, setAddresses] = useState<string[]>([])
  useEffect(() => {
    void lan.addresses().then(setAddresses, () => undefined)
  }, [])
  return (
    <div className="rounded-xl bg-ink-900 p-4">
      <p className="text-sm text-muted">Table tablets send their orders to this tablet over the restaurant's Wi-Fi. Pair each one with this key:</p>
      <p className="my-3 font-mono text-3xl font-bold tracking-widest text-gold" data-testid="admin-pairing-key">
        {settings['lan.key'] || 'Made when the kitchen screen first opens'}
      </p>
      {addresses.length > 0 && <p className="mb-3 text-sm text-muted">This tablet's address: {addresses.join(', ')}</p>}
      <Button kind="secondary" onClick={() => setConfirm(true)}>
        Make a new pairing key
      </Button>
      {confirm && (
        <Confirm
          title="Make a new pairing key?"
          message="Every table tablet will stop sending orders until it is paired again with the new key. Use this if the key got out."
          confirmLabel="New key"
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false)
            void run((db) => saveSetting(db, 'lan.key', makePairingKey()), 'New pairing key made')
          }}
        />
      )}
    </div>
  )
}
