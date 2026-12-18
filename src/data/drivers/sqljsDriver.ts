import type { Database, SqlJsStatic } from 'sql.js'
import type { RunResult, SqlDriver, SqlValue } from './types'

export interface SqlJsPersistence {
  load(): Promise<Uint8Array | null>
  save(data: Uint8Array): Promise<void>
}

/**
 * sql.js driver used for browser development and automated tests.
 * The tablet build uses the native driver instead.
 */
export function createSqlJsDriver(SQL: SqlJsStatic, initial: Uint8Array | null, persistence?: SqlJsPersistence): SqlDriver {
  const db: Database = initial ? new SQL.Database(initial) : new SQL.Database()
  db.exec('PRAGMA foreign_keys = ON;')
  let inTx = false

  const persist = async () => {
    if (persistence && !inTx) await persistence.save(db.export())
  }

  return {
    kind: 'sqljs',
    async exec(sql) {
      db.exec(sql)
    },
    async run(sql, params: SqlValue[] = []): Promise<RunResult> {
      db.run(sql, params)
      return { changes: db.getRowsModified() }
    },
    async query<T>(sql: string, params: SqlValue[] = []) {
      const stmt = db.prepare(sql)
      try {
        stmt.bind(params)
        const rows: T[] = []
        while (stmt.step()) rows.push(stmt.getAsObject() as T)
        return rows
      } finally {
        stmt.free()
      }
    },
    async begin() {
      db.exec('BEGIN')
      inTx = true
    },
    async commit() {
      db.exec('COMMIT')
      inTx = false
    },
    async rollback() {
      db.exec('ROLLBACK')
      inTx = false
    },
    afterWrite: persist,
    async close() {
      await persist()
      db.close()
    },
  }
}

/** Browser persistence in IndexedDB (development only). */
export function indexedDbPersistence(name: string): SqlJsPersistence {
  const open = () =>
    new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('tablet-menu-dev', 1)
      req.onupgradeneeded = () => req.result.createObjectStore('files')
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  return {
    async load() {
      const idb = await open()
      return new Promise((resolve, reject) => {
        const r = idb.transaction('files').objectStore('files').get(name)
        r.onsuccess = () => resolve((r.result as Uint8Array | undefined) ?? null)
        r.onerror = () => reject(r.error)
      })
    },
    async save(data) {
      const idb = await open()
      await new Promise<void>((resolve, reject) => {
        const tx = idb.transaction('files', 'readwrite')
        tx.objectStore('files').put(data, name)
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    },
  }
}
