/**
 * Minimal subset of Cloudflare Workers `D1Database` used by `LedgerRepository`.
 * Implemented natively by Cloudflare D1 in production and by `SqliteD1Database`
 * (`node:sqlite`) in Vitest and local `agentspend demo`.
 */
export interface D1LikeRunResult {
  success: boolean;
  meta: {
    changes?: number;
  };
}

export interface D1LikeQueryResult<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
}

export interface D1LikePreparedStatement {
  bind(...values: unknown[]): D1LikePreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1LikeQueryResult<T>>;
  run(): Promise<D1LikeRunResult>;
}

export interface D1LikeDatabase {
  prepare(query: string): D1LikePreparedStatement;
  batch<T = unknown>(statements: D1LikePreparedStatement[]): Promise<T[]>;
}
