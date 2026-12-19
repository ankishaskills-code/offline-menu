import type { SqlJsStatic } from 'sql.js'
import { createSqlJsDriver, type SqlJsPersistence } from '../drivers/sqljsDriver'
import type { SqlDriver } from '../drivers/types'

/**
 * Test-only driver: sql.js, but exec() behaves like the tablet's SQLite plugin
 * (@capacitor-community/sqlite on Android). The plugin splits the text only at ";\n",
 * joins each piece onto one line, and Android's execSQL then runs just the first
 * statement of each piece. Plain sql.js runs every statement, which is how a bug that
 * only broke the tablet ("UNIQUE constraint failed: categories.id") passed the tests.
 */
export function createTabletLikeDriver(SQL: SqlJsStatic, initial: Uint8Array | null, persistence?: SqlJsPersistence): SqlDriver {
  const base = createSqlJsDriver(SQL, initial, persistence)
  return {
    ...base,
    async exec(sql) {
      for (const piece of splitLikePlugin(sql)) {
        // sql.js run() with a parameter list prepares the text, which compiles only its first statement
        await base.run(piece, [])
      }
    },
  }
}

/** Same splitting as the plugin's UtilsSQLite.getStatementsArray (no triggers in this app). */
export function splitLikePlugin(statements: string): string[] {
  const pieces = statements.replace(/end;/g, 'END;').split(';\n').map((piece) =>
    piece
      .split('\n')
      .map((line) => {
        const t = line.trim()
        const idx = t.indexOf('--')
        return idx > -1 ? t.slice(0, idx) : t
      })
      .filter((line) => line.length > 0)
      .join(' '),
  )
  if (pieces.length && pieces[pieces.length - 1].trim().length === 0) pieces.pop()
  return pieces.filter((p) => p.trim().length > 0).map((p) => (p.endsWith(';') ? p : `${p};`))
}
