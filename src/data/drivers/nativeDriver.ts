import { CapacitorSQLite, SQLiteConnection, type SQLiteDBConnection } from '@capacitor-community/sqlite'
import type { RunResult, SqlDriver, SqlValue } from './types'

/** SQLite on the Android tablet. The file lives in the app's private storage. */
export async function openNativeDriver(dbName: string): Promise<SqlDriver> {
  const sqlite = new SQLiteConnection(CapacitorSQLite)
  await sqlite.checkConnectionsConsistency().catch(() => undefined)
  const exists = (await sqlite.isConnection(dbName, false)).result
  const conn: SQLiteDBConnection = exists
    ? await sqlite.retrieveConnection(dbName, false)
    : await sqlite.createConnection(dbName, false, 'no-encryption', 1, false)
  await conn.open()
  await conn.execute('PRAGMA foreign_keys = ON;', false)

  return {
    kind: 'native',
    async exec(sql) {
      await conn.execute(sql, false)
    },
    async run(sql, params: SqlValue[] = []): Promise<RunResult> {
      const r = await conn.run(sql, params, false)
      return { changes: r.changes?.changes ?? 0 }
    },
    async query<T>(sql: string, params: SqlValue[] = []) {
      const r = await conn.query(sql, params)
      return (r.values ?? []) as T[]
    },
    async begin() {
      await conn.beginTransaction()
    },
    async commit() {
      await conn.commitTransaction()
    },
    async rollback() {
      await conn.rollbackTransaction()
    },
    async close() {
      await conn.close()
      await sqlite.closeConnection(dbName, false)
    },
  }
}
