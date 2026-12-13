import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sha256Hex } from '../src/core/crypto.js';
import type { HourlyUsageDelta, TeamRecord } from '../src/core/types.js';
import { LedgerRepository } from '../src/store/repository.js';
import { INIT_SCHEMA_SQL } from '../src/store/schemaSql.js';
import { SqliteD1Database } from '../src/store/sqliteD1.js';

async function makeTeam(overrides: Partial<TeamRecord> = {}): Promise<TeamRecord> {
  return {
    id: 'team_test',
    name: 'Test Org',
    plan: 'free',
    seatLimit: 3,
    retentionDays: 30,
    ingestTokenHash: await sha256Hex('tok_secret'),
    shareToken: 'share_test',
    hashEmails: false,
    monthlyBudgetUsd: 500,
    premiumSeatPriceUsd: 125,
    standardSeatPriceUsd: 25,
    slackWebhookUrl: null,
    discordWebhookUrl: null,
    billingProvider: null,
    billingCustomerId: null,
    graceUntil: null,
    createdAt: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

describe('LedgerRepository (SqliteD1Database)', () => {
  it('applies migrations/0001_init.sql cleanly and matches embedded INIT_SCHEMA_SQL', () => {
    const fileSql = readFileSync(resolve(process.cwd(), 'migrations/0001_init.sql'), 'utf8');
    const dbFromFile = new SqliteD1Database(':memory:', false);
    dbFromFile.raw.exec(fileSql);
    const tablesFromFile = dbFromFile.raw
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all()
      .map((r) => String(r['name']));
    dbFromFile.close();

    const dbFromConst = new SqliteD1Database(':memory:', false);
    dbFromConst.raw.exec(INIT_SCHEMA_SQL);
    const tablesFromConst = dbFromConst.raw
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all()
      .map((r) => String(r['name']));
    dbFromConst.close();

    expect(tablesFromFile).toEqual(tablesFromConst);
    expect(tablesFromFile).toEqual([
      'cumulative_watermarks',
      'hourly_usage',
      'seats',
      'teams',
      'webhook_dead_letters',
      'webhook_events',
    ]);
  });

  it('coalesces repeated hourly deltas via UPSERT into a single row', async () => {
    const db = new SqliteD1Database(':memory:');
    const repo = new LedgerRepository(db);
    const team = await makeTeam();
    await repo.createTeam(team);

    const delta1: HourlyUsageDelta = {
      bucketHour: '2026-12-13T10:00:00Z',
      userKey: 'alice@acme.dev',
      displayLabel: 'alice@acme.dev',
      tool: 'claude-code',
      model: 'claude-sonnet-4-6',
      project: 'core',
      costUsd: 1.2,
      inputTokens: 10000,
      outputTokens: 2000,
      cacheReadTokens: 30000,
      cacheWriteTokens: 4000,
      eventCount: 2,
      observedAt: '2026-12-13T10:05:00Z',
    };
    const delta2: HourlyUsageDelta = {
      ...delta1,
      costUsd: 0.8,
      inputTokens: 5000,
      outputTokens: 1000,
      cacheReadTokens: 10000,
      cacheWriteTokens: 1000,
      eventCount: 3,
      observedAt: '2026-12-13T10:35:00Z',
    };

    await repo.ingestHourlyDeltas(team, [delta1]);
    await repo.ingestHourlyDeltas(team, [delta2]);

    const rows = await repo.getHourlyUsage(team.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.costUsd).toBe(2.0);
    expect(rows[0]!.inputTokens).toBe(15000);
    expect(rows[0]!.outputTokens).toBe(3000);
    expect(rows[0]!.cacheReadTokens).toBe(40000);
    expect(rows[0]!.cacheWriteTokens).toBe(5000);
    expect(rows[0]!.eventCount).toBe(5);

    const seats = await repo.listSeats(team.id);
    expect(seats).toHaveLength(1);
    expect(seats[0]!.firstSeenAt).toBe('2026-12-13T10:05:00Z');
    expect(seats[0]!.lastSeenAt).toBe('2026-12-13T10:35:00Z');
    db.close();
  });

  it('enforces seat limits and downgrades limits when billing grace_until expires', async () => {
    const db = new SqliteD1Database(':memory:');
    const repo = new LedgerRepository(db);
    const team = await makeTeam({ plan: 'free', seatLimit: 3 });
    await repo.createTeam(team);

    const makeDelta = (user: string): HourlyUsageDelta => ({
      bucketHour: '2026-12-13T10:00:00Z',
      userKey: user,
      displayLabel: user,
      tool: 'claude-code',
      model: 'claude-sonnet-4-6',
      project: 'core',
      costUsd: 1,
      inputTokens: 100,
      outputTokens: 50,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      eventCount: 1,
      observedAt: '2026-12-13T10:05:00Z',
    });

    const r1 = await repo.ingestHourlyDeltas(team, [
      makeDelta('u1@acme.dev'),
      makeDelta('u2@acme.dev'),
      makeDelta('u3@acme.dev'),
      makeDelta('u4@acme.dev'),
    ]);
    expect(r1.acceptedUsers).toEqual(['u1@acme.dev', 'u2@acme.dev', 'u3@acme.dev']);
    expect(r1.rejectedSeats).toEqual(['u4@acme.dev']);

    // Existing seat can still ingest even when at seat limit
    const r2 = await repo.ingestHourlyDeltas(team, [makeDelta('u2@acme.dev')]);
    expect(r2.acceptedUsers).toEqual(['u2@acme.dev']);
    expect(r2.rejectedSeats).toEqual([]);

    // Grace-expired team plan falls back to free 3-seat cap
    const expiredTeam = await makeTeam({
      id: 'team_grace_expired',
      ingestTokenHash: await sha256Hex('tok_expired'),
      shareToken: 'share_expired',
      plan: 'team',
      seatLimit: 15,
      retentionDays: 180,
      graceUntil: '2026-12-01T00:00:00Z',
    });
    await repo.createTeam(expiredTeam);

    const r3 = await repo.ingestHourlyDeltas(
      expiredTeam,
      [
        makeDelta('a@x.dev'),
        makeDelta('b@x.dev'),
        makeDelta('c@x.dev'),
        makeDelta('d@x.dev'),
      ],
      new Date('2026-12-13T12:00:00Z'),
    );
    expect(r3.acceptedUsers).toHaveLength(3);
    expect(r3.rejectedSeats).toEqual(['d@x.dev']);
    db.close();
  });

  it('prunes expired hourly usage beyond team retention_days', async () => {
    const db = new SqliteD1Database(':memory:');
    const repo = new LedgerRepository(db);
    const team = await makeTeam({ retentionDays: 30 });
    await repo.createTeam(team);

    await repo.insertUsageRows([
      {
        teamId: team.id,
        bucketHour: '2026-10-01T10:00:00Z', // 73 days old -> pruned
        userKey: 'old@acme.dev',
        tool: 'claude-code',
        model: 'claude-sonnet-4-6',
        project: 'core',
        costUsd: 10,
        inputTokens: 1000,
        outputTokens: 500,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        eventCount: 1,
      },
      {
        teamId: team.id,
        bucketHour: '2026-12-10T10:00:00Z', // 3 days old -> kept
        userKey: 'new@acme.dev',
        tool: 'claude-code',
        model: 'claude-sonnet-4-6',
        project: 'core',
        costUsd: 5,
        inputTokens: 500,
        outputTokens: 200,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        eventCount: 1,
      },
    ]);

    const deleted = await repo.pruneExpiredUsage(team, new Date('2026-12-13T12:00:00Z'));
    expect(deleted).toBe(1);

    const remaining = await repo.getHourlyUsage(team.id);
    expect(remaining).toHaveLength(1);
    expect(remaining[0]!.userKey).toBe('new@acme.dev');
    db.close();
  });
});
