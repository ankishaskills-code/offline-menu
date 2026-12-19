export type SqlValue = string | number | null

export interface RunResult {
  changes: number
}

/**
 * Minimal SQL driver. Two implementations:
 *  - native: @capacitor-community/sqlite on the Android tablet
 *  - sqljs:  sql.js (WebAssembly) for browser development and automated tests
 */
export interface SqlDriver {
  readonly kind: 'native' | 'sqljs'
  /**
   * Run one or more statements with no parameters (schema, pragmas).
   * Put each statement on its own line, ending in ";" and a line break: the tablet's
   * SQLite plugin splits only at ";\n" and runs just the first statement of each piece.
   */
  exec(sql: string): Promise<void>
  run(sql: string, params?: SqlValue[]): Promise<RunResult>
  query<T = Record<string, unknown>>(sql: string, params?: SqlValue[]): Promise<T[]>
  begin(): Promise<void>
  commit(): Promise<void>
  rollback(): Promise<void>
  /** Called after each successful write transaction (sql.js persists here). */
  afterWrite?(): Promise<void>
  close(): Promise<void>
}
