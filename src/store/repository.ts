import type { BillingEntitlementUpdate, BillingWebhookStore } from '../core/billing.js';
import type { WatermarkStore } from '../core/otlpParser.js';
import {
  getEffectiveEntitlements,
  type BillingProvider,
  type HourlyUsageDelta,
  type HourlyUsageRow,
  type PlanTier,
  type SeatRecord,
  type SeatTier,
  type TeamRecord,
  type ToolName,
  type WatermarkRecord,
  type WebhookDeadLetterRecord,
} from '../core/types.js';
import type { D1LikeDatabase, D1LikePreparedStatement } from './d1Interface.js';

interface RawTeamRow {
  id: string;
  name: string;
  plan: PlanTier;
  seat_limit: number;
  retention_days: number;
  ingest_token_hash: string;
  share_token: string;
  hash_emails: number;
  monthly_budget_usd: number | null;
  premium_seat_price_usd: number;
  standard_seat_price_usd: number;
  slack_webhook_url: string | null;
  discord_webhook_url: string | null;
  billing_provider: BillingProvider | null;
  billing_customer_id: string | null;
  grace_until: string | null;
  created_at: string;
}

interface RawSeatRow {
  team_id: string;
  user_key: string;
  display_label: string;
  seat_tier: SeatTier;
  first_seen_at: string;
  last_seen_at: string;
}

interface RawUsageRow {
  team_id: string;
  bucket_hour: string;
  user_key: string;
  tool: ToolName;
  model: string;
  project: string;
  cost_usd: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_write_tokens: number;
  event_count: number;
}

interface RawWatermarkRow {
  team_id: string;
  series_key: string;
  last_value: number;
  start_time_unix_nano: string | null;
  updated_at: string;
}

interface RawDeadLetterRow {
  id: string;
  provider: string;
  webhook_id: string | null;
  payload: string;
  error_message: string;
  created_at: string;
}

function mapTeamRow(row: RawTeamRow): TeamRecord {
  return {
    id: row.id,
    name: row.name,
    plan: row.plan,
    seatLimit: Number(row.seat_limit),
    retentionDays: Number(row.retention_days),
    ingestTokenHash: row.ingest_token_hash,
    shareToken: row.share_token,
    hashEmails: Boolean(row.hash_emails),
    monthlyBudgetUsd: row.monthly_budget_usd === null ? null : Number(row.monthly_budget_usd),
    premiumSeatPriceUsd: Number(row.premium_seat_price_usd),
    standardSeatPriceUsd: Number(row.standard_seat_price_usd),
    slackWebhookUrl: row.slack_webhook_url,
    discordWebhookUrl: row.discord_webhook_url,
    billingProvider: row.billing_provider,
    billingCustomerId: row.billing_customer_id,
    graceUntil: row.grace_until,
    createdAt: row.created_at,
  };
}

function mapSeatRow(row: RawSeatRow): SeatRecord {
  return {
    teamId: row.team_id,
    userKey: row.user_key,
    displayLabel: row.display_label,
    seatTier: row.seat_tier,
    firstSeenAt: row.first_seen_at,
    lastSeenAt: row.last_seen_at,
  };
}

function mapUsageRow(row: RawUsageRow): HourlyUsageRow {
  return {
    teamId: row.team_id,
    bucketHour: row.bucket_hour,
    userKey: row.user_key,
    tool: row.tool,
    model: row.model,
    project: row.project,
    costUsd: Number(row.cost_usd),
    inputTokens: Number(row.input_tokens),
    outputTokens: Number(row.output_tokens),
    cacheReadTokens: Number(row.cache_read_tokens),
    cacheWriteTokens: Number(row.cache_write_tokens),
    eventCount: Number(row.event_count),
  };
}

export interface IngestPersistenceResult {
  upsertedBuckets: number;
  acceptedUsers: string[];
  rejectedSeats: string[];
}

export class LedgerRepository implements BillingWebhookStore {
  constructor(private readonly db: D1LikeDatabase) {}

  async createTeam(team: TeamRecord): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO teams (
          id, name, plan, seat_limit, retention_days, ingest_token_hash, share_token,
          hash_emails, monthly_budget_usd, premium_seat_price_usd, standard_seat_price_usd,
          slack_webhook_url, discord_webhook_url, billing_provider, billing_customer_id,
          grace_until, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        team.id,
        team.name,
        team.plan,
        team.seatLimit,
        team.retentionDays,
        team.ingestTokenHash,
        team.shareToken,
        team.hashEmails ? 1 : 0,
        team.monthlyBudgetUsd,
        team.premiumSeatPriceUsd,
        team.standardSeatPriceUsd,
        team.slackWebhookUrl,
        team.discordWebhookUrl,
        team.billingProvider,
        team.billingCustomerId,
        team.graceUntil,
        team.createdAt,
      )
      .run();
  }

  async getTeamById(id: string): Promise<TeamRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM teams WHERE id = ?')
      .bind(id)
      .first<RawTeamRow>();
    return row ? mapTeamRow(row) : null;
  }

  async getTeamByIngestTokenHash(tokenHash: string): Promise<TeamRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM teams WHERE ingest_token_hash = ?')
      .bind(tokenHash)
      .first<RawTeamRow>();
    return row ? mapTeamRow(row) : null;
  }

  async getTeamByShareToken(shareToken: string): Promise<TeamRecord | null> {
    const row = await this.db
      .prepare('SELECT * FROM teams WHERE share_token = ?')
      .bind(shareToken)
      .first<RawTeamRow>();
    return row ? mapTeamRow(row) : null;
  }

  async listAllTeams(): Promise<TeamRecord[]> {
    const res = await this.db.prepare('SELECT * FROM teams ORDER BY created_at ASC').all<RawTeamRow>();
    return res.results.map(mapTeamRow);
  }

  async listSeats(teamId: string): Promise<SeatRecord[]> {
    const res = await this.db
      .prepare('SELECT * FROM seats WHERE team_id = ? ORDER BY user_key ASC')
      .bind(teamId)
      .all<RawSeatRow>();
    return res.results.map(mapSeatRow);
  }

  async upsertSeat(seat: SeatRecord): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO seats (team_id, user_key, display_label, seat_tier, first_seen_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(team_id, user_key) DO UPDATE SET
           display_label = excluded.display_label,
           last_seen_at = CASE WHEN excluded.last_seen_at > seats.last_seen_at THEN excluded.last_seen_at ELSE seats.last_seen_at END`,
      )
      .bind(
        seat.teamId,
        seat.userKey,
        seat.displayLabel,
        seat.seatTier,
        seat.firstSeenAt,
        seat.lastSeenAt,
      )
      .run();
  }

  async getHourlyUsage(teamId: string, sinceIso?: string): Promise<HourlyUsageRow[]> {
    if (sinceIso) {
      const res = await this.db
        .prepare(
          'SELECT * FROM hourly_usage WHERE team_id = ? AND bucket_hour >= ? ORDER BY bucket_hour ASC',
        )
        .bind(teamId, sinceIso)
        .all<RawUsageRow>();
      return res.results.map(mapUsageRow);
    }
    const res = await this.db
      .prepare('SELECT * FROM hourly_usage WHERE team_id = ? ORDER BY bucket_hour ASC')
      .bind(teamId)
      .all<RawUsageRow>();
    return res.results.map(mapUsageRow);
  }

  /**
   * Inserts or coalesces hourly usage deltas into D1 using `ON CONFLICT DO UPDATE`
   * while enforcing effective team seat limits (accounting for billing grace expiration).
   */
  async ingestHourlyDeltas(
    team: TeamRecord,
    deltas: readonly HourlyUsageDelta[],
    now: Date = new Date(),
  ): Promise<IngestPersistenceResult> {
    if (deltas.length === 0) {
      return { upsertedBuckets: 0, acceptedUsers: [], rejectedSeats: [] };
    }

    const effective = getEffectiveEntitlements(team, now);
    const existingSeats = await this.listSeats(team.id);
    const knownUserKeys = new Set(existingSeats.map((s) => s.userKey));
    let seatCount = knownUserKeys.size;

    const acceptedUsersSet = new Set<string>();
    const rejectedSeatsSet = new Set<string>();
    const acceptedDeltas: HourlyUsageDelta[] = [];
    const seatUpdates = new Map<string, { displayLabel: string; observedAt: string }>();

    for (const delta of deltas) {
      if (!knownUserKeys.has(delta.userKey)) {
        if (seatCount >= effective.seatLimit) {
          rejectedSeatsSet.add(delta.userKey);
          continue;
        }
        knownUserKeys.add(delta.userKey);
        seatCount++;
      }

      acceptedUsersSet.add(delta.userKey);
      acceptedDeltas.push(delta);

      const prevSeat = seatUpdates.get(delta.userKey);
      if (!prevSeat || delta.observedAt > prevSeat.observedAt) {
        seatUpdates.set(delta.userKey, {
          displayLabel: delta.displayLabel,
          observedAt: delta.observedAt,
        });
      }
    }

    if (acceptedDeltas.length === 0) {
      return {
        upsertedBuckets: 0,
        acceptedUsers: [],
        rejectedSeats: Array.from(rejectedSeatsSet),
      };
    }

    const statements: D1LikePreparedStatement[] = [];

    for (const [userKey, info] of seatUpdates.entries()) {
      statements.push(
        this.db
          .prepare(
            `INSERT INTO seats (team_id, user_key, display_label, seat_tier, first_seen_at, last_seen_at)
             VALUES (?, ?, ?, 'premium', ?, ?)
             ON CONFLICT(team_id, user_key) DO UPDATE SET
               display_label = excluded.display_label,
               last_seen_at = CASE WHEN excluded.last_seen_at > seats.last_seen_at THEN excluded.last_seen_at ELSE seats.last_seen_at END`,
          )
          .bind(team.id, userKey, info.displayLabel, info.observedAt, info.observedAt),
      );
    }

    for (const d of acceptedDeltas) {
      statements.push(
        this.db
          .prepare(
            `INSERT INTO hourly_usage (
              team_id, bucket_hour, user_key, tool, model, project,
              cost_usd, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, event_count
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(team_id, bucket_hour, user_key, tool, model, project) DO UPDATE SET
              cost_usd = ROUND(hourly_usage.cost_usd + excluded.cost_usd, 6),
              input_tokens = hourly_usage.input_tokens + excluded.input_tokens,
              output_tokens = hourly_usage.output_tokens + excluded.output_tokens,
              cache_read_tokens = hourly_usage.cache_read_tokens + excluded.cache_read_tokens,
              cache_write_tokens = hourly_usage.cache_write_tokens + excluded.cache_write_tokens,
              event_count = hourly_usage.event_count + excluded.event_count`,
          )
          .bind(
            team.id,
            d.bucketHour,
            d.userKey,
            d.tool,
            d.model,
            d.project,
            d.costUsd,
            d.inputTokens,
            d.outputTokens,
            d.cacheReadTokens,
            d.cacheWriteTokens,
            d.eventCount,
          ),
      );
    }

    await this.db.batch(statements);

    return {
      upsertedBuckets: acceptedDeltas.length,
      acceptedUsers: Array.from(acceptedUsersSet),
      rejectedSeats: Array.from(rejectedSeatsSet),
    };
  }

  /** Seeds raw usage rows directly (used by demo dataset & test fixtures). */
  async insertUsageRows(rows: readonly HourlyUsageRow[]): Promise<void> {
    if (rows.length === 0) return;
    const stmts = rows.map((r) =>
      this.db
        .prepare(
          `INSERT INTO hourly_usage (
            team_id, bucket_hour, user_key, tool, model, project,
            cost_usd, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, event_count
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(team_id, bucket_hour, user_key, tool, model, project) DO UPDATE SET
            cost_usd = ROUND(hourly_usage.cost_usd + excluded.cost_usd, 6),
            input_tokens = hourly_usage.input_tokens + excluded.input_tokens,
            output_tokens = hourly_usage.output_tokens + excluded.output_tokens,
            cache_read_tokens = hourly_usage.cache_read_tokens + excluded.cache_read_tokens,
            cache_write_tokens = hourly_usage.cache_write_tokens + excluded.cache_write_tokens,
            event_count = hourly_usage.event_count + excluded.event_count`,
        )
        .bind(
          r.teamId,
          r.bucketHour,
          r.userKey,
          r.tool,
          r.model,
          r.project,
          r.costUsd,
          r.inputTokens,
          r.outputTokens,
          r.cacheReadTokens,
          r.cacheWriteTokens,
          r.eventCount,
        ),
    );
    await this.db.batch(stmts);
  }

  async pruneExpiredUsage(team: TeamRecord, now: Date = new Date()): Promise<number> {
    const effective = getEffectiveEntitlements(team, now);
    const cutoffIso = new Date(now.getTime() - effective.retentionDays * 86_400_000)
      .toISOString()
      .replace('.000Z', 'Z');
    const res = await this.db
      .prepare('DELETE FROM hourly_usage WHERE team_id = ? AND bucket_hour < ?')
      .bind(team.id, cutoffIso)
      .run();
    return Number(res.meta.changes ?? 0);
  }

  createWatermarkStore(teamId: string): WatermarkStore {
    const db = this.db;
    return {
      async get(seriesKey: string): Promise<WatermarkRecord | null> {
        const row = await db
          .prepare(
            'SELECT team_id, series_key, last_value, start_time_unix_nano, updated_at FROM cumulative_watermarks WHERE team_id = ? AND series_key = ?',
          )
          .bind(teamId, seriesKey)
          .first<RawWatermarkRow>();
        if (!row) return null;
        return {
          teamId: row.team_id,
          seriesKey: row.series_key,
          lastValue: Number(row.last_value),
          startTimeUnixNano: row.start_time_unix_nano,
          updatedAt: row.updated_at,
        };
      },
      async set(record: WatermarkRecord): Promise<void> {
        await db
          .prepare(
            `INSERT INTO cumulative_watermarks (team_id, series_key, last_value, start_time_unix_nano, updated_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(team_id, series_key) DO UPDATE SET
               last_value = excluded.last_value,
               start_time_unix_nano = excluded.start_time_unix_nano,
               updated_at = excluded.updated_at`,
          )
          .bind(
            teamId,
            record.seriesKey,
            record.lastValue,
            record.startTimeUnixNano,
            record.updatedAt,
          )
          .run();
      },
    };
  }

  // ---- BillingWebhookStore implementation ----

  async hasProcessedWebhook(webhookId: string): Promise<boolean> {
    const row = await this.db
      .prepare('SELECT webhook_id FROM webhook_events WHERE webhook_id = ?')
      .bind(webhookId)
      .first<{ webhook_id: string }>();
    return row !== null;
  }

  async recordProcessedWebhook(
    webhookId: string,
    provider: BillingProvider,
    eventType: string,
    processedAt: string,
  ): Promise<void> {
    await this.db
      .prepare(
        'INSERT INTO webhook_events (webhook_id, provider, event_type, processed_at) VALUES (?, ?, ?, ?)',
      )
      .bind(webhookId, provider, eventType, processedAt)
      .run();
  }

  async applyBillingEntitlement(update: BillingEntitlementUpdate): Promise<boolean> {
    if (update.teamId) {
      const res = await this.db
        .prepare(
          `UPDATE teams
           SET plan = ?,
               seat_limit = ?,
               retention_days = ?,
               billing_provider = ?,
               billing_customer_id = COALESCE(?, billing_customer_id),
               grace_until = ?
           WHERE id = ?`,
        )
        .bind(
          update.plan,
          update.seatLimit,
          update.retentionDays,
          update.provider,
          update.billingCustomerId,
          update.graceUntil,
          update.teamId,
        )
        .run();
      if ((res.meta.changes ?? 0) > 0) {
        return true;
      }
    }

    if (update.billingCustomerId) {
      const res = await this.db
        .prepare(
          `UPDATE teams
           SET plan = ?,
               seat_limit = ?,
               retention_days = ?,
               grace_until = ?
           WHERE billing_provider = ? AND billing_customer_id = ?`,
        )
        .bind(
          update.plan,
          update.seatLimit,
          update.retentionDays,
          update.graceUntil,
          update.provider,
          update.billingCustomerId,
        )
        .run();
      return (res.meta.changes ?? 0) > 0;
    }

    return false;
  }

  async recordWebhookDeadLetter(entry: {
    id: string;
    provider: BillingProvider;
    webhookId: string | null;
    payload: string;
    errorMessage: string;
    createdAt: string;
  }): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO webhook_dead_letters (id, provider, webhook_id, payload, error_message, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        entry.id,
        entry.provider,
        entry.webhookId,
        entry.payload,
        entry.errorMessage,
        entry.createdAt,
      )
      .run();
  }

  async listWebhookDeadLetters(): Promise<WebhookDeadLetterRecord[]> {
    const res = await this.db
      .prepare('SELECT * FROM webhook_dead_letters ORDER BY created_at DESC')
      .all<RawDeadLetterRow>();
    return res.results.map((r) => ({
      id: r.id,
      provider: r.provider,
      webhookId: r.webhook_id,
      payload: r.payload,
      errorMessage: r.error_message,
      createdAt: r.created_at,
    }));
  }
}
