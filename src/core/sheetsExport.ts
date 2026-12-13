import type {
  DailyTrendPoint,
  SeatRightsizingReport,
  TeamSummary,
  TopUserEntry,
} from './analytics.js';

const FORMULA_TRIGGER_RE = /^[=+\-@\t\r]/;

/**
 * Neutralizes spreadsheet formula injection (DDE / Sheets / Excel) for untrusted string cells
 * and formats according to RFC-4180 (CRLF newlines, quoted cells with doubled quotes).
 */
export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  let text = value;
  const trimmedLeadingSpaces = text.replace(/^ +/, '');
  if (FORMULA_TRIGGER_RE.test(text) || FORMULA_TRIGGER_RE.test(trimmedLeadingSpaces)) {
    text = `'${text}`;
  }

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function buildCsv(headers: readonly string[], rows: ReadonlyArray<ReadonlyArray<string | number | boolean | null | undefined>>): string {
  const lines: string[] = [headers.map((h) => escapeCsvCell(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => escapeCsvCell(cell)).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

export function renderSummaryCsv(
  summary: TeamSummary,
  rightsizing: SeatRightsizingReport,
): string {
  const headers = [
    'metric',
    'value',
    'unit_or_basis',
  ];
  const rows: Array<Array<string | number | null>> = [
    ['team_name', summary.teamName, 'text'],
    ['plan', summary.plan, 'plan_tier'],
    ['window_days', summary.windowDays, 'days'],
    ['window_start', summary.windowStart, 'utc_iso'],
    ['window_end', summary.windowEnd, 'utc_iso'],
    ['total_spend_usd', summary.totalCostUsd.toFixed(2), summary.basis],
    ['input_tokens', summary.inputTokens, 'tokens'],
    ['output_tokens', summary.outputTokens, 'tokens'],
    ['cache_read_tokens', summary.cacheReadTokens, 'tokens'],
    ['cache_write_tokens', summary.cacheWriteTokens, 'tokens'],
    ['total_tokens', summary.totalTokens, 'tokens'],
    ['active_seats', summary.activeSeats, 'seats'],
    ['total_seats', summary.totalSeats, 'seats'],
    ['seat_limit', summary.seatLimit, 'seats'],
    ['monthly_budget_usd', summary.budgetAlert.monthlyBudgetUsd !== null ? summary.budgetAlert.monthlyBudgetUsd.toFixed(2) : '', 'usd'],
    ['budget_alert_level', summary.budgetAlert.level, 'status'],
    ['downgrade_candidates', rightsizing.downgradeCandidates.length, 'seats'],
    ['idle_seats', rightsizing.idleSeats.length, 'seats'],
    ['projected_monthly_savings_usd', rightsizing.totalProjectedMonthlySavingsUsd.toFixed(2), 'usd_per_month'],
    ['projected_annual_savings_usd', rightsizing.totalProjectedAnnualSavingsUsd.toFixed(2), 'usd_per_year'],
  ];
  return buildCsv(headers, rows);
}

export function renderUsersCsv(users: readonly TopUserEntry[]): string {
  const headers = [
    'user_key',
    'display_label',
    'seat_tier',
    'cost_usd',
    'cost_basis',
    'input_tokens',
    'output_tokens',
    'cache_read_tokens',
    'cache_write_tokens',
    'total_tokens',
    'event_count',
    'tools',
    'top_model',
    'last_seen_at',
  ];

  const rows = users.map((u) => [
    u.userKey,
    u.displayLabel,
    u.seatTier,
    u.costUsd.toFixed(2),
    u.basis,
    u.inputTokens,
    u.outputTokens,
    u.cacheReadTokens,
    u.cacheWriteTokens,
    u.totalTokens,
    u.eventCount,
    u.tools.join(';'),
    u.topModel,
    u.lastSeenAt ?? '',
  ]);

  return buildCsv(headers, rows);
}

export function renderDailyCsv(daily: readonly DailyTrendPoint[]): string {
  const headers = [
    'date_utc',
    'cost_usd',
    'cost_basis',
    'active_users',
    'input_tokens',
    'output_tokens',
    'cache_read_tokens',
    'cache_write_tokens',
    'total_tokens',
    'event_count',
  ];

  const rows = daily.map((d) => [
    d.date,
    d.costUsd.toFixed(2),
    d.basis,
    d.activeUsers,
    d.inputTokens,
    d.outputTokens,
    d.cacheReadTokens,
    d.cacheWriteTokens,
    d.totalTokens,
    d.eventCount,
  ]);

  return buildCsv(headers, rows);
}
