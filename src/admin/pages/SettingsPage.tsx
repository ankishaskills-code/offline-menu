import { useState } from 'react'
import { PIN_MAX, PIN_MIN, isValidPin, setPin, verifyPin } from '../../data/auth'
import { saveSetting, type SettingKey, type Settings } from '../../data/settings'
import type { Lang } from '../../data/types'
import { useApp } from '../../store/appStore'
import { useAdmin } from '../adminStore'
import { Button, Field, Page, Section, Segmented, TextInput, Toggle } from '../ui'
import { KioskSettings } from './KioskSettings'
import { OrderingSettings } from './OrderingSettings'

/** Every change here is saved immediately. */
export default function SettingsPage() {
  const settings = useApp((s) => s.settings)
  const { run } = useAdmin()
  if (!settings) return null

  const set = <K extends SettingKey>(key: K, value: Settings[K], msg = 'Saved') => void run((db) => saveSetting(db, key, value), msg)
  const langs = settings['ui.languages']
  const toggleLang = (l: Lang) => {
    const next = langs.includes(l) ? langs.filter((x) => x !== l) : [...langs, l]
    if (!next.length) return
    void run(async (db) => {
      await saveSetting(db, 'ui.languages', next)
      if (!next.includes(settings['ui.defaultLanguage'])) await saveSetting(db, 'ui.defaultLanguage', next[0])
    }, 'Saved')
  }

  return (
    <Page title="Settings">
      <div className="max-w-3xl">
        <OrderingSettings settings={settings} set={set} />

        <Section title="Languages">
          <div className="flex gap-2">
            {(['en', 'hi'] as Lang[]).map((l) => (
              <button
                type="button"
                key={l}
                onClick={() => toggleLang(l)}
                className={`rounded-xl px-5 py-3 font-medium ${langs.includes(l) ? 'bg-cream text-ink-950' : 'bg-ink-900 text-cream/70'}`}
                aria-pressed={langs.includes(l)}
              >
                {langs.includes(l) ? '✓ ' : ''}
                {l === 'en' ? 'English' : 'हिंदी'}
              </button>
            ))}
          </div>
          {langs.length > 1 && (
            <Field label="Language the menu opens in">
              <Segmented<Lang> value={settings['ui.defaultLanguage']} onChange={(v) => set('ui.defaultLanguage', v)} options={langs.map((l) => ({ value: l, label: l === 'en' ? 'English' : 'हिंदी' }))} />
            </Field>
          )}
        </Section>

        <Section title="Menu display">
          <Toggle label="Show preparation time" checked={settings['ui.showPrepTime']} onChange={(v) => set('ui.showPrepTime', v)} />
          <Toggle
            label="3D dishes turn on the menu cards"
            hint="Dishes with a 3D model turn on their card. The first time, the tablet prepares the pictures for a few seconds per dish."
            checked={settings['menu.spinCards']}
            onChange={(v) => set('menu.spinCards', v)}
            testId="set-spin-cards"
          />
          <Toggle label="Show allergens" checked={settings['ui.showAllergens']} onChange={(v) => set('ui.showAllergens', v)} />
          <Toggle label="Welcome screen" hint="Shown when the tablet is idle. Off = straight to the menu." checked={settings['welcome.enabled']} onChange={(v) => set('welcome.enabled', v)} testId="set-welcome" />
          <Field label="Back to start after no touch for">
            <Segmented<number>
              value={settings['kiosk.idleTimeoutSec']}
              onChange={(v) => set('kiosk.idleTimeoutSec', v)}
              options={[30, 60, 90, 120, 300].map((s) => ({ value: s, label: s < 60 ? `${s} s` : `${s / 60} min` }))}
            />
          </Field>
        </Section>

        <Section title="3D viewer">
          <Toggle label="Rotate dishes slowly by themselves" checked={settings['viewer.autoRotate']} onChange={(v) => set('viewer.autoRotate', v)} />
          {settings['viewer.autoRotate'] && (
            <Field label="Rotation speed">
              <Segmented<number>
                value={settings['viewer.rotateSpeed']}
                onChange={(v) => set('viewer.rotateSpeed', v)}
                options={[
                  { value: 0.5, label: 'Slow' },
                  { value: 1, label: 'Normal' },
                  { value: 2, label: 'Fast' },
                ]}
              />
            </Field>
          )}
        </Section>

        <KioskSettings settings={settings} set={set} />

        <ChangePin />
      </div>
    </Page>
  )
}


function ChangePin() {
  const { notify } = useAdmin()
  const [cur, setCur] = useState('')
  const [p1, setP1] = useState('')
  const [p2, setP2] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [code, setCode] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const digits = (s: string) => s.replace(/\D/g, '').slice(0, PIN_MAX)

  async function go() {
    setErr(null)
    if (!isValidPin(p1)) return setErr(`New PIN must be ${PIN_MIN}–${PIN_MAX} digits`)
    if (p1 !== p2) return setErr('The new PINs do not match')
    setBusy(true)
    try {
      const { getDatabase } = await import('../../data/db')
      const db = await getDatabase()
      const r = await verifyPin(db, cur)
      if (!r.ok) return setErr(r.lockedUntil ? 'Too many wrong tries. Locked for 5 minutes.' : `Current PIN is wrong. ${r.attemptsLeft} tries left.`)
      setCode(await setPin(db, p1))
      setCur('')
      setP1('')
      setP2('')
      notify('PIN changed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Section title="Admin PIN" hint="Changing the PIN also gives you a new recovery code. The old code stops working.">
      {code ? (
        <div className="text-center">
          <p className="text-sm text-muted">New recovery code. Write it down now; it is not shown again.</p>
          <p className="my-4 rounded-2xl bg-ink-900 py-4 font-mono text-2xl font-bold tracking-widest text-gold" data-testid="new-recovery-code">
            {code}
          </p>
          <Button onClick={() => setCode(null)}>Done</Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-4">
            <Field label="Current PIN">
              <TextInput type="password" inputMode="numeric" value={cur} onChange={(e) => setCur(digits(e.target.value))} />
            </Field>
            <Field label="New PIN">
              <TextInput type="password" inputMode="numeric" value={p1} onChange={(e) => setP1(digits(e.target.value))} />
            </Field>
            <Field label="New PIN again">
              <TextInput type="password" inputMode="numeric" value={p2} onChange={(e) => setP2(digits(e.target.value))} />
            </Field>
          </div>
          {err && <p className="text-sm text-chili">{err}</p>}
          <Button kind="secondary" onClick={() => void go()} disabled={busy || !cur || !p1}>
            Change PIN
          </Button>
        </>
      )}
    </Section>
  )
}
