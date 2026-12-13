import { describe, expect, it } from 'vitest';
import {
  getDailyTrend,
  getSeatRightsizingReport,
  getTeamSummary,
  getTopUsers,
} from '../src/core/analytics.js';
import {
  escapeCsvCell,
  renderDailyCsv,
  renderSummaryCsv,
  renderUsersCsv,
} from '../src/core/sheetsExport.js';
import type { HourlyUsageRow, SeatRecord } from '../src/core/types.js';

describe('sheetsExport (RFC-4180 + CSV formula injection defense)', () => {
  it('neutralizes spreadsheet formula injection triggers (=, +, -, @, tab, CR) and quotes RFC-4180 cells', () => {
    expect(escapeCsvCell('=HYPERLINK("http://evil.example","click")')).toBe(
      `"'=HYPERLINK(""http://evil.example"",""click"")"`,
    );
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('-cmd|calc')).toBe("'-cmd|calc");
    expect(escapeCsvCell('@SUM(A1:A10)')).toBe("'@SUM(A1:A10)");
    expect(escapeCsvCell('\t=1+1')).toBe("'\t=1+1");
    expect(escapeCsvCell('\r=1+1')).toBe(`"'\r=1+1"`);
    expect(escapeCsvCell('  =IMPORTXML("http://evil")')).toBe(`"'  =IMPORTXML(""http://evil"")"`);
    expect(escapeCsvCell('Acme, "Inc."')).toBe('"Acme, ""Inc."""');
    expect(escapeCsvCell(42.5)).toBe('42.5');
    expect(escapeCsvCell(null)).toBe('');
  });

  it('renders summary.csv, users.csv, and daily.csv with CRLF endings and sanitized untrusted fields', () => {
    const now = new Date('2026-12-13T12:00:00Z');
    const team = {
      id: 't1',
      name: '=cmd|calc, Corp',
      plan: 'team' as const,
      seatLimit: 15,
      monthlyBudgetUsd: 1000,
      premiumSeatPriceUsd: 125,
      standardSeatPriceUsd: 25,
    };
    const seats: SeatRecord[] = [
      {
        teamId: 't1',
        userKey: '@evil@acme.dev',
        displayLabel: '+evil@acme.dev',
        seatTier: 'premium',
        firstSeenAt: '2026-12-01T00:00:00Z',
        lastSeenAt: '2026-12-13T10:00:00Z',
      },
    ];
    const usage: HourlyUsageRow[] = [
      {
        teamId: 't1',
        bucketHour: '2026-12-13T10:00:00Z',
        userKey: '@evil@acme.dev',
        tool: 'claude-code',
        model: 'claude-sonnet-4-6',
        project: 'payments',
        costUsd: 12.34,
        inputTokens: 1000,
        outputTokens: 200,
        cacheReadTokens: 300,
        cacheWriteTokens: 100,
        eventCount: 2,
      },
    ];

    const summary = getTeamSummary(usage, seats, team, { days: 30, now });
    const rightsizing = getSeatRightsizingReport(usage, seats, team, { days: 30, now });
    const users = getTopUsers(usage, seats, { days: 30, now });
    const daily = getDailyTrend(usage, { days: 30, now });

    const summaryCsv = renderSummaryCsv(summary, rightsizing);
    expect(summaryCsv).toContain('\r\n');
    expect(summaryCsv).toContain('team_name,"\'=cmd|calc, Corp",text');
    expect(summaryCsv).toContain('total_spend_usd,12.34,api_equivalent_estimate');

    const usersCsv = renderUsersCsv(users);
    expect(usersCsv).toContain("'@evil@acme.dev,'+evil@acme.dev,premium,12.34,api_equivalent_estimate");

    const dailyCsv = renderDailyCsv(daily);
    expect(dailyCsv).toContain('2026-12-13,12.34,api_equivalent_estimate,1,1000,200,300,100,1600,2\r\n');
  });
});
