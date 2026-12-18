import type { SqlDriver, SqlValue } from './drivers/types'

/**
 * Wraps a driver with a queue so that only one transaction runs at a time.
 * The native plugin uses a single connection, so overlapping transactions
 * from different screens would otherwise interleave.
 */
export class Database {
  private queue: Promise<unknown> = Promise.resolve()
  private readonly driver: SqlDriver

  constructor(driver: SqlDriver) {
    this.driver = driver
  }

  get kind() {
    return this.driver.kind
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn)
    this.queue = next.catch(() => undefined)
    return next
  }

  query<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    return this.enqueue(() => this.driver.query<T>(sql, params))
  }

  async get<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []): Promise<T | undefined> {
    const rows = await this.query<T>(sql, params)
    return rows[0]
  }

  /** Runs fn inside one transaction. Everything is rolled back if it throws. */
  transaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      await this.driver.begin()
      try {
        const result = await fn(new Tx(this.driver))
        await this.driver.commit()
        await this.driver.afterWrite?.()
        return result
      } catch (err) {
        await this.driver.rollback().catch(() => undefined)
        throw err
      }
    })
  }

  close() {
    return this.enqueue(() => this.driver.close())
  }
}

/** Handle passed to transaction callbacks. */
export class Tx {
  private readonly driver: SqlDriver
  constructor(driver: SqlDriver) {
    this.driver = driver
  }
  exec(sql: string) {
    return this.driver.exec(sql)
  }
  run(sql: string, params: SqlValue[] = []) {
    return this.driver.run(sql, params)
  }
  query<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []) {
    return this.driver.query<T>(sql, params)
  }
  async get<T = Record<string, unknown>>(sql: string, params: SqlValue[] = []) {
    return (await this.driver.query<T>(sql, params))[0]
  }
}
