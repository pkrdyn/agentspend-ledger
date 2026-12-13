import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type {
  D1LikeDatabase,
  D1LikePreparedStatement,
  D1LikeQueryResult,
  D1LikeRunResult,
} from './d1Interface.js';
import { INIT_SCHEMA_SQL } from './schemaSql.js';

class SqlitePreparedStatement implements D1LikePreparedStatement {
  private boundValues: SQLInputValue[] = [];

  constructor(
    private readonly db: DatabaseSync,
    private readonly sql: string,
  ) {}

  bind(...values: unknown[]): D1LikePreparedStatement {
    this.boundValues = values.map((v) =>
      v === undefined ? null : (v as SQLInputValue),
    );
    return this;
  }

  async first<T = Record<string, unknown>>(): Promise<T | null> {
    const stmt = this.db.prepare(this.sql);
    const row = stmt.get(...this.boundValues);
    if (!row) return null;
    return { ...row } as T;
  }

  async all<T = Record<string, unknown>>(): Promise<D1LikeQueryResult<T>> {
    const stmt = this.db.prepare(this.sql);
    const rows = stmt.all(...this.boundValues).map((r) => ({ ...r }) as T);
    return { results: rows, success: true };
  }

  async run(): Promise<D1LikeRunResult> {
    const stmt = this.db.prepare(this.sql);
    const info = stmt.run(...this.boundValues);
    return {
      success: true,
      meta: {
        changes: Number(info.changes ?? 0),
      },
    };
  }
}

/**
 * Node.js `node:sqlite` implementation of `D1LikeDatabase`.
 * Runs the exact same D1 SQL schema & queries in-memory (or file-backed)
 * for fast Vitest suites and `npm run demo` without Cloudflare auth.
 */
export class SqliteD1Database implements D1LikeDatabase {
  readonly raw: DatabaseSync;

  constructor(location: string = ':memory:', applyInitSchema: boolean = true) {
    this.raw = new DatabaseSync(location);
    if (applyInitSchema) {
      this.raw.exec(INIT_SCHEMA_SQL);
    }
  }

  prepare(query: string): D1LikePreparedStatement {
    return new SqlitePreparedStatement(this.raw, query);
  }

  async batch<T = unknown>(statements: D1LikePreparedStatement[]): Promise<T[]> {
    const results: T[] = [];
    this.raw.exec('BEGIN IMMEDIATE');
    try {
      for (const stmt of statements) {
        results.push((await stmt.run()) as T);
      }
      this.raw.exec('COMMIT');
    } catch (err) {
      this.raw.exec('ROLLBACK');
      throw err;
    }
    return results;
  }

  close(): void {
    this.raw.close();
  }
}
