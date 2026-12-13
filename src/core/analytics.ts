import {
  COST_BASIS,
  type BudgetAlertStatus,
  type CostBasis,
  type HourlyUsageRow,
  type SeatRecord,
  type SeatTier,
  type TeamRecord,
  type ToolName,
} from './types.js';

export interface AnalyticsWindowOptions {
  days?: number;
  now?: Date;
}

export interface TeamSummary {
  teamId: string;
  teamName: string;
  plan: string;
  basis: CostBasis;
  windowDays: number;
  windowStart: string;
  windowEnd: string;
  totalCostUsd: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  eventCount: number;
  activeSeats: number;
  totalSeats: number;
  seatLimit: number;
  budgetAlert: BudgetAlertStatus;
}

export interface TopUserEntry {
  userKey: string;
  displayLabel: string;
  seatTier: SeatTier;
  costUsd: number;
  basis: CostBasis;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  eventCount: number;
  tools: ToolName[];
  topModel: string;
  lastSeenAt: string | null;
}

export interface SpendByModelEntry {
  model: string;
  costUsd: number;
  sharePct: number;
  basis: CostBasis;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  eventCount: number;
}

export interface SpendByProjectEntry {
  project: string;
  costUsd: number;
  sharePct: number;
  basis: CostBasis;
  activeUsers: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  eventCount: number;
}

export interface DailyTrendPoint {
  date: string;
  costUsd: number;
  basis: CostBasis;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  totalTokens: number;
  activeUsers: number;
  eventCount: number;
}

export interface IdleSeatEntry {
  userKey: string;
  displayLabel: string;
  seatTier: SeatTier;
  lastSeenAt: string;
  daysIdle: number;
  monthlySeatCostUsd: number;
}

export interface DowngradeCandidate {
  userKey: string;
  displayLabel: string;
  currentTier: 'premium';
  recommendedTier: 'standard';
  spend30dUsd: number;
  basis: CostBasis;
  daysIdle: number;
  projectedMonthlySavingsUsd: number;
  projectedAnnualSavingsUsd: number;
}

export interface SeatRightsizingReport {
  basis: CostBasis;
  windowDays: number;
  premiumSeatPriceUsd: number;
  standardSeatPriceUsd: number;
  downgradeThresholdUsd: number;
  idleDaysThreshold: number;
  totalSeats: number;
  premiumSeats: number;
  standardSeats: number;
  currentMonthlySeatCostUsd: number;
  optimizedMonthlySeatCostUsd: number;
  downgradeCandidates: DowngradeCandidate[];
  idleSeats: IdleSeatEntry[];
  downgradeMonthlySavingsUsd: number;
  idleMonthlySavingsUsd: number;
  totalProjectedMonthlySavingsUsd: number;
  totalProjectedAnnualSavingsUsd: number;
}

export interface RightsizingOptions {
  days?: number;
  downgradeThresholdUsd?: number;
  idleDays?: number;
  now?: Date;
}

export function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundPct(value: number): number {
  return Math.round(value * 10) / 10;
}

export function filterUsageByWindow(
  usage: readonly HourlyUsageRow[],
  days: number,
  now: Date = new Date(),
): { rows: HourlyUsageRow[]; windowStart: string; windowEnd: string } {
  const clampedDays = Math.max(1, Math.floor(days));
  const endMs = now.getTime();
  const startMs = endMs - clampedDays * 86_400_000;
  const windowStart = new Date(startMs).toISOString();
  const windowEnd = now.toISOString();

  const rows = usage.filter((r) => {
    const ms = Date.parse(r.bucketHour);
    return !Number.isNaN(ms) && ms >= startMs && ms <= endMs;
  });

  return { rows, windowStart, windowEnd };
}

export function evaluateBudgetAlert(
  monthlySpendUsd: number,
  monthlyBudgetUsd: number | null,
): BudgetAlertStatus {
  const spend = roundCurrency(monthlySpendUsd);
  if (monthlyBudgetUsd === null || monthlyBudgetUsd <= 0) {
    return {
      level: 'ok',
      monthlyBudgetUsd: null,
      monthlySpendUsd: spend,
      usedPct: 0,
      basis: COST_BASIS,
    };
  }
  const rawPct = (spend / monthlyBudgetUsd) * 100;
  const usedPct = roundPct(rawPct);
  const level = rawPct >= 100 ? 'exceeded_100' : rawPct >= 80 ? 'warning_80' : 'ok';
  return {
    level,
    monthlyBudgetUsd: roundCurrency(monthlyBudgetUsd),
    monthlySpendUsd: spend,
    usedPct,
    basis: COST_BASIS,
  };
}

export function getTeamSummary(
  usage: readonly HourlyUsageRow[],
  seats: readonly SeatRecord[],
  team: Pick<TeamRecord, 'id' | 'name' | 'plan' | 'seatLimit' | 'monthlyBudgetUsd'>,
  options: AnalyticsWindowOptions = {},
): TeamSummary {
  const now = options.now ?? new Date();
  const days = options.days ?? 30;
  const { rows, windowStart, windowEnd } = filterUsageByWindow(usage, days, now);

  let totalCostUsd = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  let eventCount = 0;
  const activeUserSet = new Set<string>();

  for (const row of rows) {
    totalCostUsd += row.costUsd;
    inputTokens += row.inputTokens;
    outputTokens += row.outputTokens;
    cacheReadTokens += row.cacheReadTokens;
    cacheWriteTokens += row.cacheWriteTokens;
    eventCount += row.eventCount;
    activeUserSet.add(row.userKey);
  }

  // Budget alert is always evaluated on 30-day rolling spend
  const monthlyWindow = days === 30 ? rows : filterUsageByWindow(usage, 30, now).rows;
  let monthlySpend = 0;
  for (const row of monthlyWindow) {
    monthlySpend += row.costUsd;
  }

  return {
    teamId: team.id,
    teamName: team.name,
    plan: team.plan,
    basis: COST_BASIS,
    windowDays: days,
    windowStart,
    windowEnd,
    totalCostUsd: roundCurrency(totalCostUsd),
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    totalTokens: inputTokens + outputTokens + cacheReadTokens + cacheWriteTokens,
    eventCount,
    activeSeats: activeUserSet.size,
    totalSeats: seats.length,
    seatLimit: team.seatLimit,
    budgetAlert: evaluateBudgetAlert(monthlySpend, team.monthlyBudgetUsd),
  };
}

export function getTopUsers(
  usage: readonly HourlyUsageRow[],
  seats: readonly SeatRecord[],
  options: AnalyticsWindowOptions & { limit?: number } = {},
): TopUserEntry[] {
  const now = options.now ?? new Date();
  const days = options.days ?? 30;
  const limit = Math.max(1, options.limit ?? 10);
  const { rows } = filterUsageByWindow(usage, days, now);

  const seatMap = new Map<string, SeatRecord>();
  for (const s of seats) {
    seatMap.set(s.userKey, s);
  }

  interface Agg {
    costUsd: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    eventCount: number;
    tools: Set<ToolName>;
    modelCosts: Map<string, number>;
  }

  const byUser = new Map<string, Agg>();
  for (const row of rows) {
    let agg = byUser.get(row.userKey);
    if (!agg) {
      agg = {
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        eventCount: 0,
        tools: new Set<ToolName>(),
        modelCosts: new Map<string, number>(),
      };
      byUser.set(row.userKey, agg);
    }
    agg.costUsd += row.costUsd;
    agg.inputTokens += row.inputTokens;
    agg.outputTokens += row.outputTokens;
    agg.cacheReadTokens += row.cacheReadTokens;
    agg.cacheWriteTokens += row.cacheWriteTokens;
    agg.eventCount += row.eventCount;
    agg.tools.add(row.tool);
    agg.modelCosts.set(row.model, (agg.modelCosts.get(row.model) ?? 0) + row.costUsd);
  }

  const entries: TopUserEntry[] = [];
  for (const [userKey, agg] of byUser.entries()) {
    const seat = seatMap.get(userKey);
    let topModel = 'unknown';
    let topModelCost = -1;
    for (const [model, cost] of agg.modelCosts.entries()) {
      if (cost > topModelCost) {
        topModelCost = cost;
        topModel = model;
      }
    }
    entries.push({
      userKey,
      displayLabel: seat?.displayLabel ?? userKey,
      seatTier: seat?.seatTier ?? 'premium',
      costUsd: roundCurrency(agg.costUsd),
      basis: COST_BASIS,
      inputTokens: agg.inputTokens,
      outputTokens: agg.outputTokens,
      cacheReadTokens: agg.cacheReadTokens,
      cacheWriteTokens: agg.cacheWriteTokens,
      totalTokens: agg.inputTokens + agg.outputTokens + agg.cacheReadTokens + agg.cacheWriteTokens,
      eventCount: agg.eventCount,
      tools: Array.from(agg.tools).sort(),
      topModel,
      lastSeenAt: seat?.lastSeenAt ?? null,
    });
  }

  entries.sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens || a.userKey.localeCompare(b.userKey));
  return entries.slice(0, limit);
}

export function getSpendByModel(
  usage: readonly HourlyUsageRow[],
  options: AnalyticsWindowOptions = {},
): SpendByModelEntry[] {
  const { rows } = filterUsageByWindow(usage, options.days ?? 30, options.now ?? new Date());

  const byModel = new Map<
    string,
    {
      costUsd: number;
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
      eventCount: number;
    }
  >();

  let grandTotal = 0;
  for (const row of rows) {
    grandTotal += row.costUsd;
    let agg = byModel.get(row.model);
    if (!agg) {
      agg = {
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        eventCount: 0,
      };
      byModel.set(row.model, agg);
    }
    agg.costUsd += row.costUsd;
    agg.inputTokens += row.inputTokens;
    agg.outputTokens += row.outputTokens;
    agg.cacheReadTokens += row.cacheReadTokens;
    agg.cacheWriteTokens += row.cacheWriteTokens;
    agg.eventCount += row.eventCount;
  }

  const result: SpendByModelEntry[] = [];
  for (const [model, agg] of byModel.entries()) {
    result.push({
      model,
      costUsd: roundCurrency(agg.costUsd),
      sharePct: grandTotal > 0 ? roundPct((agg.costUsd / grandTotal) * 100) : 0,
      basis: COST_BASIS,
      inputTokens: agg.inputTokens,
      outputTokens: agg.outputTokens,
      cacheReadTokens: agg.cacheReadTokens,
      cacheWriteTokens: agg.cacheWriteTokens,
      totalTokens: agg.inputTokens + agg.outputTokens + agg.cacheReadTokens + agg.cacheWriteTokens,
      eventCount: agg.eventCount,
    });
  }

  result.sort((a, b) => b.costUsd - a.costUsd || a.model.localeCompare(b.model));
  return result;
}

export function getSpendByProject(
  usage: readonly HourlyUsageRow[],
  options: AnalyticsWindowOptions = {},
): SpendByProjectEntry[] {
  const { rows } = filterUsageByWindow(usage, options.days ?? 30, options.now ?? new Date());

  const byProject = new Map<
    string,
    {
      costUsd: number;
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
      eventCount: number;
      users: Set<string>;
    }
  >();

  let grandTotal = 0;
  for (const row of rows) {
    grandTotal += row.costUsd;
    let agg = byProject.get(row.project);
    if (!agg) {
      agg = {
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        eventCount: 0,
        users: new Set<string>(),
      };
      byProject.set(row.project, agg);
    }
    agg.costUsd += row.costUsd;
    agg.inputTokens += row.inputTokens;
    agg.outputTokens += row.outputTokens;
    agg.cacheReadTokens += row.cacheReadTokens;
    agg.cacheWriteTokens += row.cacheWriteTokens;
    agg.eventCount += row.eventCount;
    agg.users.add(row.userKey);
  }

  const result: SpendByProjectEntry[] = [];
  for (const [project, agg] of byProject.entries()) {
    result.push({
      project,
      costUsd: roundCurrency(agg.costUsd),
      sharePct: grandTotal > 0 ? roundPct((agg.costUsd / grandTotal) * 100) : 0,
      basis: COST_BASIS,
      activeUsers: agg.users.size,
      inputTokens: agg.inputTokens,
      outputTokens: agg.outputTokens,
      cacheReadTokens: agg.cacheReadTokens,
      cacheWriteTokens: agg.cacheWriteTokens,
      totalTokens: agg.inputTokens + agg.outputTokens + agg.cacheReadTokens + agg.cacheWriteTokens,
      eventCount: agg.eventCount,
    });
  }

  result.sort((a, b) => b.costUsd - a.costUsd || a.project.localeCompare(b.project));
  return result;
}

export function getDailyTrend(
  usage: readonly HourlyUsageRow[],
  options: AnalyticsWindowOptions = {},
): DailyTrendPoint[] {
  const { rows } = filterUsageByWindow(usage, options.days ?? 30, options.now ?? new Date());

  const byDate = new Map<
    string,
    {
      costUsd: number;
      inputTokens: number;
      outputTokens: number;
      cacheReadTokens: number;
      cacheWriteTokens: number;
      eventCount: number;
      users: Set<string>;
    }
  >();

  for (const row of rows) {
    const date = row.bucketHour.slice(0, 10);
    let agg = byDate.get(date);
    if (!agg) {
      agg = {
        costUsd: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        eventCount: 0,
        users: new Set<string>(),
      };
      byDate.set(date, agg);
    }
    agg.costUsd += row.costUsd;
    agg.inputTokens += row.inputTokens;
    agg.outputTokens += row.outputTokens;
    agg.cacheReadTokens += row.cacheReadTokens;
    agg.cacheWriteTokens += row.cacheWriteTokens;
    agg.eventCount += row.eventCount;
    agg.users.add(row.userKey);
  }

  const points: DailyTrendPoint[] = [];
  for (const [date, agg] of byDate.entries()) {
    points.push({
      date,
      costUsd: roundCurrency(agg.costUsd),
      basis: COST_BASIS,
      inputTokens: agg.inputTokens,
      outputTokens: agg.outputTokens,
      cacheReadTokens: agg.cacheReadTokens,
      cacheWriteTokens: agg.cacheWriteTokens,
      totalTokens: agg.inputTokens + agg.outputTokens + agg.cacheReadTokens + agg.cacheWriteTokens,
      activeUsers: agg.users.size,
      eventCount: agg.eventCount,
    });
  }

  points.sort((a, b) => a.date.localeCompare(b.date));
  return points;
}

export function getIdleSeats(
  seats: readonly SeatRecord[],
  team: Pick<TeamRecord, 'premiumSeatPriceUsd' | 'standardSeatPriceUsd'>,
  options: { idleDays?: number; now?: Date } = {},
): IdleSeatEntry[] {
  const idleDaysThreshold = Math.max(1, options.idleDays ?? 14);
  const nowMs = (options.now ?? new Date()).getTime();

  const idle: IdleSeatEntry[] = [];
  for (const seat of seats) {
    const lastMs = Date.parse(seat.lastSeenAt);
    const daysIdle = Number.isNaN(lastMs)
      ? 999
      : Math.max(0, Math.floor((nowMs - lastMs) / 86_400_000));

    if (daysIdle >= idleDaysThreshold) {
      idle.push({
        userKey: seat.userKey,
        displayLabel: seat.displayLabel,
        seatTier: seat.seatTier,
        lastSeenAt: seat.lastSeenAt,
        daysIdle,
        monthlySeatCostUsd:
          seat.seatTier === 'premium' ? team.premiumSeatPriceUsd : team.standardSeatPriceUsd,
      });
    }
  }

  idle.sort((a, b) => b.daysIdle - a.daysIdle || b.monthlySeatCostUsd - a.monthlySeatCostUsd);
  return idle;
}

/**
 * Computes Seat Right-Sizing Advisor report:
 * - Reclaims unused seats idle >= idleDaysThreshold (default 14 days)
 * - Identifies active Premium ($125) seats with 30-day API-equivalent spend below
 *   downgradeThresholdUsd (default $35) and projects exact monthly & annual savings
 *   from downgrading to Standard ($25) without double-counting idle seats.
 */
export function getSeatRightsizingReport(
  usage: readonly HourlyUsageRow[],
  seats: readonly SeatRecord[],
  team: Pick<TeamRecord, 'premiumSeatPriceUsd' | 'standardSeatPriceUsd'>,
  options: RightsizingOptions = {},
): SeatRightsizingReport {
  const now = options.now ?? new Date();
  const windowDays = options.days ?? 30;
  const downgradeThresholdUsd = options.downgradeThresholdUsd ?? 35;
  const idleDaysThreshold = options.idleDays ?? 14;

  const { rows } = filterUsageByWindow(usage, windowDays, now);
  const spendByUser = new Map<string, number>();
  for (const row of rows) {
    spendByUser.set(row.userKey, (spendByUser.get(row.userKey) ?? 0) + row.costUsd);
  }

  const idleSeats = getIdleSeats(seats, team, { idleDays: idleDaysThreshold, now });
  const idleUserKeys = new Set(idleSeats.map((s) => s.userKey));

  const downgradeCandidates: DowngradeCandidate[] = [];
  const seatDiff = Math.max(0, team.premiumSeatPriceUsd - team.standardSeatPriceUsd);

  let premiumSeats = 0;
  let standardSeats = 0;

  for (const seat of seats) {
    if (seat.seatTier === 'premium') {
      premiumSeats++;
    } else {
      standardSeats++;
    }

    if (idleUserKeys.has(seat.userKey)) {
      continue;
    }

    if (seat.seatTier === 'premium') {
      const spend30d = roundCurrency(spendByUser.get(seat.userKey) ?? 0);
      if (spend30d < downgradeThresholdUsd) {
        const lastMs = Date.parse(seat.lastSeenAt);
        const daysIdle = Number.isNaN(lastMs)
          ? 0
          : Math.max(0, Math.floor((now.getTime() - lastMs) / 86_400_000));
        downgradeCandidates.push({
          userKey: seat.userKey,
          displayLabel: seat.displayLabel,
          currentTier: 'premium',
          recommendedTier: 'standard',
          spend30dUsd: spend30d,
          basis: COST_BASIS,
          daysIdle,
          projectedMonthlySavingsUsd: roundCurrency(seatDiff),
          projectedAnnualSavingsUsd: roundCurrency(seatDiff * 12),
        });
      }
    }
  }

  downgradeCandidates.sort((a, b) => a.spend30dUsd - b.spend30dUsd || a.userKey.localeCompare(b.userKey));

  const currentMonthlySeatCostUsd = roundCurrency(
    premiumSeats * team.premiumSeatPriceUsd + standardSeats * team.standardSeatPriceUsd,
  );
  const downgradeMonthlySavingsUsd = roundCurrency(
    downgradeCandidates.reduce((sum, c) => sum + c.projectedMonthlySavingsUsd, 0),
  );
  const idleMonthlySavingsUsd = roundCurrency(
    idleSeats.reduce((sum, s) => sum + s.monthlySeatCostUsd, 0),
  );
  const totalProjectedMonthlySavingsUsd = roundCurrency(
    downgradeMonthlySavingsUsd + idleMonthlySavingsUsd,
  );
  const totalProjectedAnnualSavingsUsd = roundCurrency(totalProjectedMonthlySavingsUsd * 12);
  const optimizedMonthlySeatCostUsd = roundCurrency(
    Math.max(0, currentMonthlySeatCostUsd - totalProjectedMonthlySavingsUsd),
  );

  return {
    basis: COST_BASIS,
    windowDays,
    premiumSeatPriceUsd: team.premiumSeatPriceUsd,
    standardSeatPriceUsd: team.standardSeatPriceUsd,
    downgradeThresholdUsd,
    idleDaysThreshold,
    totalSeats: seats.length,
    premiumSeats,
    standardSeats,
    currentMonthlySeatCostUsd,
    optimizedMonthlySeatCostUsd,
    downgradeCandidates,
    idleSeats,
    downgradeMonthlySavingsUsd,
    idleMonthlySavingsUsd,
    totalProjectedMonthlySavingsUsd,
    totalProjectedAnnualSavingsUsd,
  };
}
