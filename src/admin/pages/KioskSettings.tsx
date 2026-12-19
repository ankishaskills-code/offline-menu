import { useEffect, useState } from 'react'
import type { SettingKey, Settings } from '../../data/settings'
import { kiosk, type KioskStatus } from '../../native/kiosk'
import { useApp } from '../../store/appStore'
import { useAdmin } from '../adminStore'
import { Button, Confirm, Field, Section, Segmented, TextInput } from '../ui'

type Set = <K extends SettingKey>(key: K, value: Settings[K], msg?: string) => void

const ADB_COMMAND = 'adb shell dpm set-device-owner app.tabletmenu.offline/.KioskAdminReceiver'

/** Admin → Settings: kiosk lock, start on power-up and screen behaviour. */
export function KioskSettings({ settings, set }: { settings: Settings; set: Set }) {
  const { notify } = useAdmin()
  const suspended = useApp((s) => s.kioskSuspended)
  const [st, setSt] = useState<KioskStatus | null>(null)
  const [removing, setRemoving] = useState(false)
  const level = settings['kiosk.level']

  useEffect(() => {
    void kiosk.status().then(setSt)
  }, [level, suspended])

  const lockText = !st ? '' : st.lockTask === 'locked' ? 'Locked (full kiosk)' : st.lockTask === 'pinned' ? 'Pinned' : 'Not locked'

  return (
    <>
      <Section title="Kiosk" hint="Keeps guests inside the menu: no Home, Back or notifications.">
        <Field label="Lock">
          <Segmented
            value={level}
            onChange={(v) => set('kiosk.level', v, 'Kiosk setting saved')}
            options={[
              { value: 'off', label: 'Off' },
              { value: 'pinning', label: 'Screen pinning' },
              { value: 'device_owner', label: 'Full kiosk' },
            ]}
            testId="set-kiosk-level"
          />
        </Field>
        <div className="rounded-xl bg-ink-900 p-4 text-sm" data-testid="kiosk-status">
          {st && !st.native && <p className="text-muted">Kiosk controls work in the tablet app (not in a web browser).</p>}
          {st?.native && (
            <p>
              Now: <b>{lockText}</b> · Device owner: <b>{st.deviceOwner ? 'yes' : 'no'}</b>
              {suspended && <span className="text-gold"> · paused until you lock Admin</span>}
            </p>
          )}
          {level === 'pinning' && (
            <p className="mt-2 text-muted">
              Android pins the app when guests use it and shows a short notice. While Admin is open the pin is lifted so photo and file pickers work. To unpin by hand: hold Back and Overview together.
            </p>
          )}
          {level === 'device_owner' && st?.native && !st.deviceOwner && (
            <div className="mt-2 text-gold">
              <p>Full kiosk needs a one-time setup over USB (the tablet must have no Google account added yet; a factory-reset tablet is easiest). On a computer with Android tools:</p>
              <p className="mt-2 select-text rounded-lg bg-ink-800 p-3 font-mono text-xs text-cream">{ADB_COMMAND}</p>
              <p className="mt-2">Until then, screen pinning is used.</p>
            </div>
          )}
          {level === 'device_owner' && st?.deviceOwner && (
            <p className="mt-2 text-muted">Silent lock, starts by itself when the tablet is switched on, no lock screen. Android's file picker stays allowed for Backup &amp; USB.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          {level !== 'off' && !suspended && (
            <Button
              kind="secondary"
              onClick={() => {
                useApp.getState().suspendKiosk()
                notify('Kiosk paused until you press Lock & exit')
              }}
              data-testid="kiosk-pause"
            >
              Leave kiosk for maintenance
            </Button>
          )}
          {st?.deviceOwner && (
            <Button kind="ghost" onClick={() => setRemoving(true)}>
              Remove device owner…
            </Button>
          )}
        </div>
      </Section>

      <Section title="Screen">
        <Field label="Screen on/off">
          <Segmented
            value={settings['screen.mode']}
            onChange={(v) => set('screen.mode', v)}
            options={[
              { value: 'always_on', label: 'Always on' },
              { value: 'business_hours', label: 'On during opening hours' },
              { value: 'dim_after', label: 'Dim when idle' },
            ]}
            testId="set-screen-mode"
          />
        </Field>
        {settings['screen.mode'] === 'business_hours' && (
          <div className="grid max-w-md grid-cols-2 gap-4">
            <Field label="Opens">
              <TextInput type="time" value={settings['screen.businessHours'].open} onChange={(e) => set('screen.businessHours', { ...settings['screen.businessHours'], open: e.target.value })} />
            </Field>
            <Field label="Closes" hint="After midnight is fine, e.g. 01:00">
              <TextInput type="time" value={settings['screen.businessHours'].close} onChange={(e) => set('screen.businessHours', { ...settings['screen.businessHours'], close: e.target.value })} />
            </Field>
          </div>
        )}
        {settings['screen.mode'] === 'dim_after' && (
          <Field label="Dim after">
            <Segmented
              value={settings['screen.dimAfterMin']}
              onChange={(v) => set('screen.dimAfterMin', v)}
              options={[2, 5, 10, 20, 30].map((m) => ({ value: m, label: `${m} min` }))}
            />
          </Field>
        )}
        <p className="text-sm text-muted">The kitchen screen always stays on.</p>
      </Section>

      {removing && (
        <Confirm
          title="Remove device owner?"
          message="The full kiosk lock and start on power-up stop working. Do this before uninstalling the app or giving the tablet away."
          confirmLabel="Remove"
          onCancel={() => setRemoving(false)}
          onConfirm={() => {
            setRemoving(false)
            void kiosk.clearDeviceOwner().then(setSt, (e: Error) => notify(e.message, 'error'))
          }}
        />
      )}
    </>
  )
}
