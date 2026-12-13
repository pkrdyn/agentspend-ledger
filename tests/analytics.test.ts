import { describe, expect, it } from 'vitest';
import {
  evaluateBudgetAlert,
  getDailyTrend,
  getIdleSeats,
  getSeatRightsizingReport,
  getSpendByModel,
  getSpendByProject,
  getTeamSummary,
  getTopUsers,
} from '../src/core/analytics.js';
import { generateDemoDataset } from '../src/core/demoData.js';
import { COST_BASIS, type HourlyUsageRow, type SeatRecord } from '../src/core/types.js';

const NOW = new Date('2026-12-13T12:00:00Z');

describe('analytics & seat right-sizing', () => {
  const team = {
    id: 'team_1',
    name: 'Acme Eng',
    plan: 'team' as const,
    seatLimit: 15,
    monthlyBudgetUsd: 500,
    premiumSeatPriceUsd: 125,
    standardSeatPriceUsd: 25,
  };

  const seats: SeatRecord[] = [
    {
      teamId: 'team_1',
      userKey: 'power@acme.dev',
      displayLabel: 'power@acme.dev',
      seatTier: 'premium',
      firstSeenAt: '2026-11-01T00:00:00Z',
      lastSeenAt: '2026-12-13T10:00:00Z',
    },
    {
      teamId: 'team_1',
      userKey: 'light-prem@acme.dev',
      displayLabel: 'light-prem@acme.dev',
      seatTier: 'premium',
      firstSeenAt: '2026-11-01T00:00:00Z',
      lastSeenAt: '2026-12-11T10:00:00Z',
    },
    {
      teamId: 'team_1',
      userKey: 'std-ok@acme.dev',
      displayLabel: 'std-ok@acme.dev',
      seatTier: 'standard',
      firstSeenAt: '2026-11-01T00:00:00Z',
      lastSeenAt: '2026-12-12T10:00:00Z',
    },
    {
      teamId: 'team_1',
      userKey: 'idle-prem@acme.dev',
      displayLabel: 'idle-prem@acme.dev',
      seatTier: 'premium',
      firstSeenAt: '2026-10-01T00:00:00Z',
      lastSeenAt: '2026-11-20T10:00:00Z', // 23 days idle
    },
    {
      teamId: 'team_1',
      userKey: 'idle-std@acme.dev',
      displayLabel: 'idle-std@acme.dev',
      seatTier: 'standard',
      firstSeenAt: '2026-10-01T00:00:00Z',
      lastSeenAt: '2026-11-25T10:00:00Z', // 18 days idle
    },
  ];

  const usage: HourlyUsageRow[] = [
    {
      teamId: 'team_1',
      bucketHour: '2026-12-12T10:00:00Z',
      userKey: 'power@acme.dev',
      tool: 'claude-code',
      model: 'claude-opus-4-6',
      project: 'payments-core',
      costUsd: 260,
      inputTokens: 500_000,
      outputTokens: 120_000,
      cacheReadTokens: 1_000_000,
      cacheWriteTokens: 200_000,
      eventCount: 40,
    },
    {
      teamId: 'team_1',
      bucketHour: '2026-12-13T09:00:00Z',
      userKey: 'power@acme.dev',
      tool: 'codex',
      model: 'gpt-5.3-codex',
      project: 'infra',
      costUsd: 160,
      inputTokens: 300_000,
      outputTokens: 80_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      eventCount: 25,
    },
    {
      teamId: 'team_1',
      bucketHour: '2026-12-11T10:00:00Z',
      userKey: 'light-prem@acme.dev',
      tool: 'claude-code',
      model: 'claude-haiku-4-5',
      project: 'docs',
      costUsd: 18.5, // Under $35 threshold -> downgrade candidate
      inputTokens: 50_000,
      outputTokens: 10_000,
      cacheReadTokens: 20_000,
      cacheWriteTokens: 5_000,
      eventCount: 8,
    },
    {
      teamId: 'team_1',
      bucketHour: '2026-12-12T11:00:00Z',
      userKey: 'std-ok@acme.dev',
      tool: 'copilot',
      model: 'claude-sonnet-4-6',
      project: 'payments-core',
      costUsd: 12,
      inputTokens: 30_000,
      outputTokens: 8_000,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      eventCount: 6,
    },
  ];

  it('computes summary, top users, model breakdown, project breakdown, and daily trend with api_equivalent_estimate basis', () => {
    const summary = getTeamSummary(usage, seats, team, { days: 30, now: NOW });
    expect(summary.basis).toBe(COST_BASIS);
    expect(summary.totalCostUsd).toBe(450.5);
    expect(summary.activeSeats).toBe(3);
    expect(summary.totalSeats).toBe(5);
    expect(summary.budgetAlert.level).toBe('warning_80'); // 450.5 / 500 = 90.1%
    expect(summary.budgetAlert.usedPct).toBe(90.1);

    const topUsers = getTopUsers(usage, seats, { days: 30, now: NOW });
    expect(topUsers).toHaveLength(3);
    expect(topUsers[0]!.userKey).toBe('power@acme.dev');
    expect(topUsers[0]!.costUsd).toBe(420);
    expect(topUsers[0]!.tools).toEqual(['claude-code', 'codex']);
    expect(topUsers[0]!.topModel).toBe('claude-opus-4-6');
    expect(topUsers[0]!.basis).toBe(COST_BASIS);

    const byModel = getSpendByModel(usage, { days: 30, now: NOW });
    expect(byModel[0]!.model).toBe('claude-opus-4-6');
    expect(byModel[0]!.costUsd).toBe(260);
    expect(byModel[0]!.basis).toBe(COST_BASIS);

    const byProject = getSpendByProject(usage, { days: 30, now: NOW });
    expect(byProject[0]!.project).toBe('payments-core');
    expect(byProject[0]!.costUsd).toBe(272);
    expect(byProject[0]!.activeUsers).toBe(2);

    const daily = getDailyTrend(usage, { days: 30, now: NOW });
    expect(daily.map((d) => d.date)).toEqual(['2026-12-11', '2026-12-12', '2026-12-13']);
    expect(daily[1]!.costUsd).toBe(272);
    expect(daily[1]!.activeUsers).toBe(2);
  });

  it('flags idle seats (>=14d) and calculates exact Seat Right-Sizing savings without double-counting', () => {
    const idle = getIdleSeats(seats, team, { idleDays: 14, now: NOW });
    expect(idle.map((s) => s.userKey)).toEqual(['idle-prem@acme.dev', 'idle-std@acme.dev']);
    expect(idle[0]!.daysIdle).toBe(23);
    expect(idle[0]!.monthlySeatCostUsd).toBe(125);
    expect(idle[1]!.monthlySeatCostUsd).toBe(25);

    const report = getSeatRightsizingReport(usage, seats, team, {
      days: 30,
      downgradeThresholdUsd: 35,
      idleDays: 14,
      now: NOW,
    });

    // 3 Premium ($375) + 2 Standard ($50) = $425/mo current
    expect(report.currentMonthlySeatCostUsd).toBe(425);
    // 1 active low-spend Premium seat (light-prem) -> downgrade saves $100/mo
    expect(report.downgradeCandidates).toHaveLength(1);
    expect(report.downgradeCandidates[0]!.userKey).toBe('light-prem@acme.dev');
    expect(report.downgradeCandidates[0]!.projectedMonthlySavingsUsd).toBe(100);
    expect(report.downgradeCandidates[0]!.projectedAnnualSavingsUsd).toBe(1200);
    // 2 idle seats (idle-prem $125 + idle-std $25) -> reclaim saves $150/mo
    expect(report.idleSeats).toHaveLength(2);
    expect(report.downgradeMonthlySavingsUsd).toBe(100);
    expect(report.idleMonthlySavingsUsd).toBe(150);
    expect(report.totalProjectedMonthlySavingsUsd).toBe(250);
    expect(report.totalProjectedAnnualSavingsUsd).toBe(3000);
    expect(report.optimizedMonthlySeatCostUsd).toBe(175);
    expect(report.basis).toBe(COST_BASIS);
  });

  it('evaluates budget alert levels accurately (ok, warning_80, exceeded_100, unconfigured)', () => {
    expect(evaluateBudgetAlert(200, null).level).toBe('ok');
    expect(evaluateBudgetAlert(799.9, 1000).level).toBe('ok');
    expect(evaluateBudgetAlert(800, 1000).level).toBe('warning_80');
    expect(evaluateBudgetAlert(1000, 1000).level).toBe('exceeded_100');
    expect(evaluateBudgetAlert(1450, 1000).usedPct).toBe(145);
  });

  it('generates a realistic 40-seat demo org with clear seat right-sizing savings', async () => {
    const demo = await generateDemoDataset(NOW);
    expect(demo.seats).toHaveLength(40);
    const report = getSeatRightsizingReport(demo.usage, demo.seats, demo.team, {
      days: 30,
      now: demo.now,
    });
    expect(report.downgradeCandidates.length).toBeGreaterThanOrEqual(6);
    expect(report.idleSeats).toHaveLength(5);
    expect(report.totalProjectedMonthlySavingsUsd).toBeGreaterThanOrEqual(1000);
    expect(report.totalProjectedAnnualSavingsUsd).toBe(
      report.totalProjectedMonthlySavingsUsd * 12,
    );
  });
});
