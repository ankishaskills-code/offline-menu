import { Capacitor } from '@capacitor/core'
import { Database } from './database'
import { migrate } from './migrations'
import { bundledAssetResolver, replaceMenu } from './menuData'
import { DEMO_MENU, DEMO_VERSION } from './seed/demoMenu'

const DB_NAME = 'menu'
let instance: Promise<Database> | null = null

/** Opens the database once per app run: picks the driver, migrates, seeds the demo menu on first launch. */
export function getDatabase(): Promise<Database> {
  instance ??= openDatabase().catch((err) => {
    instance = null
    throw err
  })
  return instance
}

async function openDatabase(): Promise<Database> {
  let db: Database
  if (Capacitor.isNativePlatform()) {
    const { openNativeDriver } = await import('./drivers/nativeDriver')
    db = new Database(await openNativeDriver(DB_NAME))
  } else {
    // Browser development: sql.js (WebAssembly bundled locally) saved in IndexedDB
    const [{ default: initSqlJs }, { default: wasmUrl }, { createSqlJsDriver, indexedDbPersistence }] = await Promise.all([
      import('sql.js'),
      import('sql.js/dist/sql-wasm.wasm?url'),
      import('./drivers/sqljsDriver'),
    ])
    const SQL = await initSqlJs({ locateFile: () => wasmUrl })
    const persistence = indexedDbPersistence(DB_NAME)
    db = new Database(createSqlJsDriver(SQL, await persistence.load(), persistence))
  }
  await prepareDatabase(db)
  return db
}

/**
 * Migrates and seeds. Exported so tests can run it against an in-memory database.
 *
 * `demo.version` records which demo menu is installed. While the tablet still shows the
 * demo, a newer app version replaces it with the newer demo. As soon as the restaurant
 * edits or imports its own menu, `demo.version` becomes "custom" and is never touched again.
 */
export async function prepareDatabase(db: Database): Promise<void> {
  await migrate(db)
  const hasMenu = Number((await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM restaurant'))?.n)
  const row = await db.get<{ value: string }>("SELECT value FROM settings WHERE key = 'demo.version'")
  // Installs from before this flag existed can only hold the demo (there was no admin yet)
  const installed = row ? JSON.parse(row.value) : hasMenu ? 1 : 0
  if (installed === 'custom') return
  if (!hasMenu || Number(installed) < DEMO_VERSION) {
    await db.transaction(async (tx) => {
      await replaceMenu(tx, DEMO_MENU, bundledAssetResolver)
      await tx.run("INSERT INTO settings (key, value) VALUES ('demo.version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [JSON.stringify(DEMO_VERSION)])
    })
  }
}

/** Call when the restaurant changes the menu, so the demo is never re-installed over it. */
export async function markMenuCustom(db: Database): Promise<void> {
  await db.transaction((tx) => tx.run("INSERT INTO settings (key, value) VALUES ('demo.version', '\"custom\"') ON CONFLICT(key) DO UPDATE SET value = excluded.value"))
}
