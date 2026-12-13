/**
 * Canonical SQLite/D1 DDL mirroring `migrations/0001_init.sql` so local Node tests
 * and bundled CLI demo mode apply the exact same schema without filesystem lookups.
 */
export const INIT_SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'team', 'scale')),
  seat_limit INTEGER NOT NULL DEFAULT 3,
  retention_days INTEGER NOT NULL DEFAULT 30,
  ingest_token_hash TEXT NOT NULL UNIQUE,
  share_token TEXT NOT NULL UNIQUE,
  hash_emails INTEGER NOT NULL DEFAULT 0 CHECK (hash_emails IN (0, 1)),
  monthly_budget_usd REAL,
  premium_seat_price_usd REAL NOT NULL DEFAULT 125,
  standard_seat_price_usd REAL NOT NULL DEFAULT 25,
  slack_webhook_url TEXT,
  discord_webhook_url TEXT,
  billing_provider TEXT CHECK (billing_provider IS NULL OR billing_provider IN ('dodo', 'polar')),
  billing_customer_id TEXT,
  grace_until TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_teams_billing_customer
  ON teams (billing_provider, billing_customer_id);

CREATE TABLE IF NOT EXISTS seats (
  team_id TEXT NOT NULL,
  user_key TEXT NOT NULL,
  display_label TEXT NOT NULL,
  seat_tier TEXT NOT NULL DEFAULT 'premium' CHECK (seat_tier IN ('premium', 'standard')),
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  PRIMARY KEY (team_id, user_key),
  FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_seats_team_last_seen
  ON seats (team_id, last_seen_at);

CREATE TABLE IF NOT EXISTS hourly_usage (
  team_id TEXT NOT NULL,
  bucket_hour TEXT NOT NULL,
  user_key TEXT NOT NULL,
  tool TEXT NOT NULL DEFAULT 'unknown' CHECK (tool IN ('claude-code', 'copilot', 'codex', 'gemini-cli', 'unknown')),
  model TEXT NOT NULL DEFAULT 'unknown',
  project TEXT NOT NULL DEFAULT 'default',
  cost_usd REAL NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  event_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (team_id, bucket_hour, user_key, tool, model, project),
  FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_hourly_usage_team_bucket
  ON hourly_usage (team_id, bucket_hour);

CREATE TABLE IF NOT EXISTS cumulative_watermarks (
  team_id TEXT NOT NULL,
  series_key TEXT NOT NULL,
  last_value REAL NOT NULL,
  start_time_unix_nano TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (team_id, series_key),
  FOREIGN KEY (team_id) REFERENCES teams (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS webhook_events (
  webhook_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  processed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_dead_letters (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  webhook_id TEXT,
  payload TEXT NOT NULL,
  error_message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;
