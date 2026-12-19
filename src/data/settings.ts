import { z } from 'zod'
import type { Database } from './database'

/**
 * Every setting with its default. Restaurants change these in Admin → Settings.
 * Stored as JSON in the `settings` table; unknown or invalid values fall back to the default.
 */
export const SettingsSchema = z.object({
  // Ordering switcher: off = menu only
  'ordering.enabled': z.boolean().default(false),
  // waiter = waiter confirms on the table tablet with PIN; kitchen = sent over local Wi-Fi; both
  'ordering.mode': z.enum(['waiter', 'kitchen', 'both']).default('waiter'),

  'ui.languages': z.array(z.enum(['en', 'hi'])).min(1).default(['en', 'hi']),
  'ui.defaultLanguage': z.enum(['en', 'hi']).default('en'),
  'ui.showPrepTime': z.boolean().default(true),
  'menu.spinCards': z.boolean().default(true),
  'ui.showAllergens': z.boolean().default(true),

  'welcome.enabled': z.boolean().default(true),
  'kiosk.idleTimeoutSec': z.number().int().min(15).max(3600).default(90),
  'kiosk.level': z.enum(['off', 'pinning', 'device_owner']).default('pinning'),
  'screen.mode': z.enum(['always_on', 'business_hours', 'dim_after']).default('always_on'),
  'screen.dimAfterMin': z.number().int().min(1).max(240).default(10),
  'screen.businessHours': z.object({ open: z.string(), close: z.string() }).default({ open: '10:00', close: '23:00' }),

  'viewer.autoRotate': z.boolean().default(true),
  'viewer.rotateSpeed': z.number().min(0.1).max(5).default(1),

  // This tablet's role and table
  'device.role': z.enum(['table', 'kitchen']).default('table'),
  'device.tableLabel': z.string().max(20).default(''),
  // Made once per tablet; identifies it to the kitchen
  'device.id': z.string().default(''),
  // Kitchen tablet: pairing key that table tablets must know
  'lan.key': z.string().default(''),
  // Table tablet: which kitchen to send to
  'lan.kitchenHost': z.string().default(''),
  'lan.kitchenKey': z.string().default(''),
  'lan.kitchenId': z.string().default(''),
  'lan.kitchenName': z.string().default(''),
  // Current group of guests at this table (their orders are shown to them)
  'order.visitId': z.string().default(''),
})

export type Settings = z.infer<typeof SettingsSchema>
export type SettingKey = keyof Settings

export const DEFAULT_SETTINGS: Settings = SettingsSchema.parse({})

export async function loadSettings(db: Database): Promise<Settings> {
  const rows = await db.query<{ key: string; value: string }>('SELECT key, value FROM settings')
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS }
  const shape = SettingsSchema.shape as Record<string, z.ZodType>
  for (const { key, value } of rows) {
    const field = shape[key]
    if (!field) continue
    try {
      const parsed = field.safeParse(JSON.parse(value))
      if (parsed.success) out[key] = parsed.data
    } catch {
      // keep default
    }
  }
  return out as Settings
}

export async function saveSetting<K extends SettingKey>(db: Database, key: K, value: Settings[K]): Promise<void> {
  const field = (SettingsSchema.shape as Record<string, z.ZodType>)[key]
  const parsed = field.parse(value)
  await db.transaction((tx) =>
    tx.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
      key,
      JSON.stringify(parsed),
    ]),
  )
}
