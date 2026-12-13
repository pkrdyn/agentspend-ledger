import { describe, expect, it } from 'vitest';
import {
  getSeatRightsizingReport,
  getSpendByModel,
  getSpendByProject,
  getTeamSummary,
  getTopUsers,
} from '../src/core/analytics.js';
import { sha256Hex } from '../src/core/crypto.js';
import { generateDemoDataset } from '../src/core/demoData.js';
import {
  buildDiscordBudgetAlert,
  buildDiscordWeeklyDigest,
  buildSlackBudgetAlert,
  buildSlackWeeklyDigest,
} from '../src/core/digest.js';
import { LedgerRepository } from '../src/store/repository.js';
import { SqliteD1Database } from '../src/store/sqliteD1.js';
import { runScheduledDigestAndMaintenance } from '../src/worker/scheduled.js';

describe('Slack & Discord digests + scheduled Cron handler', () => {
  it('builds rich Slack Block Kit and Discord Embed digests and budget alerts', async () => {
    const demo = await generateDemoDataset(new Date('2026-12-13T12:00:00Z'));
    const summary = getTeamSummary(demo.usage, demo.seats, demo.team, { days: 7, now: demo.now });
    const topUsers = getTopUsers(demo.usage, demo.seats, { days: 7, limit: 5, now: demo.now });
    const byModel = getSpendByModel(demo.usage, { days: 7, now: demo.now });
    const byProject = getSpendByProject(demo.usage, { days: 7, now: demo.now });
    const rightsizing = getSeatRightsizingReport(demo.usage, demo.seats, demo.team, {
      days: 30,
      now: demo.now,
    });

    const slack = buildSlackWeeklyDigest({
      summary,
      topUsers,
      byModel,
      byProject,
      rightsizing,
      dashboardUrl: 'https://spend.acme.dev',
    });
    expect(slack.text).toContain('AgentSpend Weekly Digest');
    expect(slack.blocks.length).toBeGreaterThanOrEqual(6);
    const serializedSlack = JSON.stringify(slack);
    expect(serializedSlack).toContain('api_equivalent_estimate');
    expect(serializedSlack).toContain('Seat Right-Sizing Advisor');
    expect(serializedSlack).toContain('https://spend.acme.dev');

    const discord = buildDiscordWeeklyDigest({
      summary,
      topUsers,
      byModel,
      byProject,
      rightsizing,
      dashboardUrl: 'https://spend.acme.dev',
    });
    expect(discord.username).toBe('AgentSpend Ledger');
    expect(discord.embeds).toHaveLength(1);
    expect(discord.embeds[0]!.footer?.text).toContain('api_equivalent_estimate');

    const alert = {
      level: 'exceeded_100' as const,
      monthlyBudgetUsd: 1000,
      monthlySpendUsd: 1120.5,
      usedPct: 112.1,
      basis: 'api_equivalent_estimate' as const,
    };
    const slackAlert = buildSlackBudgetAlert('Acme', alert);
    expect(slackAlert.text).toContain('CRITICAL');
    const discordAlert = buildDiscordBudgetAlert('Acme', alert);
    expect(discordAlert.embeds[0]!.color).toBe(0xdc2626);
  });

  it('runs scheduled maintenance: prunes expired usage and posts Slack + Discord digests & budget alerts', async () => {
    const db = new SqliteD1Database(':memory:');
    const repo = new LedgerRepository(db);
    const now = new Date('2026-12-13T12:00:00Z');

    await repo.createTeam({
      id: 'team_alert',
      name: 'Alert Corp',
      plan: 'team',
      seatLimit: 15,
      retentionDays: 30,
      ingestTokenHash: await sha256Hex('tok_alert'),
      shareToken: 'share_alert',
      hashEmails: false,
      monthlyBudgetUsd: 100,
      premiumSeatPriceUsd: 125,
      standardSeatPriceUsd: 25,
      slackWebhookUrl: 'https://hooks.slack.test/services/T/B/X',
      discordWebhookUrl: 'https://discord.test/api/webhooks/1/abc',
      billingProvider: null,
      billingCustomerId: null,
      graceUntil: null,
      createdAt: '2026-11-01T00:00:00Z',
    });

    await repo.upsertSeat({
      teamId: 'team_alert',
      userKey: 'alice@alert.dev',
      displayLabel: 'alice@alert.dev',
      seatTier: 'premium',
      firstSeenAt: '2026-12-01T00:00:00Z',
      lastSeenAt: '2026-12-13T10:00:00Z',
    });

    await repo.insertUsageRows([
      {
        teamId: 'team_alert',
        bucketHour: '2026-10-01T10:00:00Z', // expired -> pruned
        userKey: 'alice@alert.dev',
        tool: 'claude-code',
        model: 'claude-sonnet-4-6',
        project: 'api',
        costUsd: 20,
        inputTokens: 1000,
        outputTokens: 500,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        eventCount: 1,
      },
      {
        teamId: 'team_alert',
        bucketHour: '2026-12-12T10:00:00Z', // exceeds $100 budget -> triggers alert
        userKey: 'alice@alert.dev',
        tool: 'claude-code',
        model: 'claude-opus-4-6',
        project: 'api',
        costUsd: 115,
        inputTokens: 100_000,
        outputTokens: 20_000,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        eventCount: 12,
      },
    ]);

    const postedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input) => {
      postedUrls.push(String(input));
      return new Response('ok', { status: 200 });
    };

    const result = await runScheduledDigestAndMaintenance({
      db,
      publicBaseUrl: 'https://agentspend.example.com',
      now,
      fetchFn: mockFetch,
    });

    expect(result.teamsProcessed).toBe(1);
    expect(result.prunedRows).toBe(1);
    expect(result.digestsSent).toBe(2);
    expect(result.budgetAlertsSent).toBe(2);
    expect(result.errors).toEqual([]);
    expect(postedUrls).toHaveLength(4);
    db.close();
  });
});
