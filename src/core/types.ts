export type PlanTier = 'free' | 'team' | 'scale';

export type SeatTier = 'premium' | 'standard';

export type ToolName = 'claude-code' | 'copilot' | 'codex' | 'gemini-cli' | 'unknown';

export type BillingProvider = 'dodo' | 'polar';

export const COST_BASIS = 'api_equivalent_estimate' as const;
export type CostBasis = typeof COST_BASIS;

export interface PlanEntitlement {
  plan: PlanTier;
  seatLimit: number;
  retentionDays: number;
  monthlyPriceUsd: number;
}

export const PLAN_ENTITLEMENTS: Record<PlanTier, PlanEntitlement> = {
  free: {
    plan: 'free',
    seatLimit: 3,
    retentionDays: 30,
    monthlyPriceUsd: 0,
  },
  team: {
    plan: 'team',
    seatLimit: 15,
    retentionDays: 180,
    monthlyPriceUsd: 19,
  },
  scale: {
    plan: 'scale',
    seatLimit: 50,
    retentionDays: 365,
    monthlyPriceUsd: 49,
  },
};

export interface TeamRecord {
  id: string;
  name: string;
  plan: PlanTier;
  seatLimit: number;
  retentionDays: number;
  ingestTokenHash: string;
  shareToken: string;
  hashEmails: boolean;
  monthlyBudgetUsd: number | null;
  premiumSeatPriceUsd: number;
  standardSeatPriceUsd: number;
  slackWebhookUrl: string | null;
  discordWebhookUrl: string | null;
  billingProvider: BillingProvider | null;
  billingCustomerId: string | null;
  graceUntil: string | null;
  createdAt: string;
}

export interface SeatRecord {
  teamId: string;
  userKey: string;
  displayLabel: string;
  seatTier: SeatTier;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface HourlyUsageRow {
  teamId: string;
  bucketHour: string;
  userKey: string;
  tool: ToolName;
  model: string;
  project: string;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  eventCount: number;
}

export interface HourlyUsageDelta {
  bucketHour: string;
  userKey: string;
  displayLabel: string;
  tool: ToolName;
  model: string;
  project: string;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  eventCount: number;
  observedAt: string;
}

export interface WatermarkRecord {
  teamId: string;
  seriesKey: string;
  lastValue: number;
  startTimeUnixNano: string | null;
  updatedAt: string;
}

export interface WebhookEventRecord {
  webhookId: string;
  provider: string;
  eventType: string;
  processedAt: string;
}

export interface WebhookDeadLetterRecord {
  id: string;
  provider: string;
  webhookId: string | null;
  payload: string;
  errorMessage: string;
  createdAt: string;
}

export type BudgetAlertLevel = 'ok' | 'warning_80' | 'exceeded_100';

export interface BudgetAlertStatus {
  level: BudgetAlertLevel;
  monthlyBudgetUsd: number | null;
  monthlySpendUsd: number;
  usedPct: number;
  basis: CostBasis;
}

export function getEffectiveEntitlements(
  team: Pick<TeamRecord, 'plan' | 'seatLimit' | 'retentionDays' | 'graceUntil'>,
  now: Date = new Date(),
): { plan: PlanTier; seatLimit: number; retentionDays: number; graceExpired: boolean } {
  if (team.graceUntil) {
    const graceMs = Date.parse(team.graceUntil);
    if (!Number.isNaN(graceMs) && now.getTime() > graceMs) {
      return {
        plan: 'free',
        seatLimit: PLAN_ENTITLEMENTS.free.seatLimit,
        retentionDays: PLAN_ENTITLEMENTS.free.retentionDays,
        graceExpired: true,
      };
    }
  }
  return {
    plan: team.plan,
    seatLimit: team.seatLimit,
    retentionDays: team.retentionDays,
    graceExpired: false,
  };
}
