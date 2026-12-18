import { Capacitor } from '@capacitor/core'
import { Database } from './database'
import { migrate } from './migrations'
import { bundledAssetResolver, replaceMenu } from './menuData'
import { DEMO_MENU } from './seed/demoMenu'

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

/** Migrates and seeds. Exported so tests can run it against an in-memory database. */
export async function prepareDatabase(db: Database): Promise<void> {
  await migrate(db)
  const hasMenu = await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM restaurant')
  if (!Number(hasMenu?.n)) {
    await db.transaction((tx) => replaceMenu(tx, DEMO_MENU, bundledAssetResolver))
  }
}
