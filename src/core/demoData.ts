import { sha256Hex } from './crypto.js';
import type {
  HourlyUsageRow,
  SeatRecord,
  TeamRecord,
  ToolName,
} from './types.js';

export const DEMO_TEAM_ID = 'team_acme_demo';
export const DEMO_INGEST_TOKEN = 'asl_demo_ingest_token';
export const DEMO_SHARE_TOKEN = 'demo';

export interface DemoDataset {
  team: TeamRecord;
  seats: SeatRecord[];
  usage: HourlyUsageRow[];
  now: Date;
}

interface DevProfile {
  handle: string;
  seatTier: 'premium' | 'standard';
  archetype: 'power' | 'steady' | 'light_premium' | 'standard_active' | 'idle_premium' | 'idle_standard';
  primaryTool: ToolName;
  secondaryTool?: ToolName;
  primaryModel: string;
  project: string;
}

const DEV_PROFILES: readonly DevProfile[] = [
  // 8 Heavy Power Users (Premium $125, high API-eq usage $180-$460/mo)
  { handle: 'aarav.sharma@acme.dev', seatTier: 'premium', archetype: 'power', primaryTool: 'claude-code', secondaryTool: 'codex', primaryModel: 'claude-opus-4-6', project: 'payments-core' },
  { handle: 'elena.rostova@acme.dev', seatTier: 'premium', archetype: 'power', primaryTool: 'claude-code', primaryModel: 'claude-opus-4-6', project: 'checkout-web' },
  { handle: 'marcus.chen@acme.dev', seatTier: 'premium', archetype: 'power', primaryTool: 'claude-code', secondaryTool: 'copilot', primaryModel: 'claude-sonnet-4-6', project: 'ledger-engine' },
  { handle: 'priya.nair@acme.dev', seatTier: 'premium', archetype: 'power', primaryTool: 'claude-code', primaryModel: 'claude-opus-4-6', project: 'payments-core' },
  { handle: 'liam.oconnor@acme.dev', seatTier: 'premium', archetype: 'power', primaryTool: 'codex', secondaryTool: 'claude-code', primaryModel: 'gpt-5.3-codex', project: 'infra-terraform' },
  { handle: 'sofia.martinez@acme.dev', seatTier: 'premium', archetype: 'power', primaryTool: 'claude-code', primaryModel: 'claude-sonnet-4-6', project: 'checkout-web' },
  { handle: 'kenji.takahashi@acme.dev', seatTier: 'premium', archetype: 'power', primaryTool: 'claude-code', secondaryTool: 'gemini-cli', primaryModel: 'claude-sonnet-4-6', project: 'search-indexer' },
  { handle: 'noah.patel@acme.dev', seatTier: 'premium', archetype: 'power', primaryTool: 'claude-code', primaryModel: 'claude-opus-4-6', project: 'ledger-engine' },

  // 10 Steady Premium Users ($55-$135/mo — legitimately justifying Premium)
  { handle: 'chloe.bennett@acme.dev', seatTier: 'premium', archetype: 'steady', primaryTool: 'claude-code', primaryModel: 'claude-sonnet-4-6', project: 'checkout-web' },
  { handle: 'rohan.desai@acme.dev', seatTier: 'premium', archetype: 'steady', primaryTool: 'claude-code', secondaryTool: 'copilot', primaryModel: 'claude-sonnet-4-6', project: 'payments-core' },
  { handle: 'hannah.kim@acme.dev', seatTier: 'premium', archetype: 'steady', primaryTool: 'codex', primaryModel: 'gpt-5.3-codex', project: 'mobile-ios' },
  { handle: 'david.okafor@acme.dev', seatTier: 'premium', archetype: 'steady', primaryTool: 'claude-code', primaryModel: 'claude-sonnet-4-6', project: 'auth-gateway' },
  { handle: 'maya.lin@acme.dev', seatTier: 'premium', archetype: 'steady', primaryTool: 'gemini-cli', secondaryTool: 'claude-code', primaryModel: 'gemini-2.5-pro', project: 'data-pipeline' },
  { handle: 'lucas.silva@acme.dev', seatTier: 'premium', archetype: 'steady', primaryTool: 'claude-code', primaryModel: 'claude-sonnet-4-6', project: 'search-indexer' },
  { handle: 'amara.diallo@acme.dev', seatTier: 'premium', archetype: 'steady', primaryTool: 'copilot', secondaryTool: 'claude-code', primaryModel: 'claude-sonnet-4-6', project: 'checkout-web' },
  { handle: 'owen.fischer@acme.dev', seatTier: 'premium', archetype: 'steady', primaryTool: 'claude-code', primaryModel: 'claude-haiku-4-5', project: 'infra-terraform' },
  { handle: 'zara.ali@acme.dev', seatTier: 'premium', archetype: 'steady', primaryTool: 'claude-code', primaryModel: 'claude-sonnet-4-6', project: 'ledger-engine' },
  { handle: 'ethan.brooks@acme.dev', seatTier: 'premium', archetype: 'steady', primaryTool: 'codex', primaryModel: 'gpt-5.3-codex', project: 'auth-gateway' },

  // 8 Light Premium Users ($6-$28/mo — prime candidates to downgrade Premium $125 -> Standard $25 = $800/mo savings!)
  { handle: 'nina.petrova@acme.dev', seatTier: 'premium', archetype: 'light_premium', primaryTool: 'claude-code', primaryModel: 'claude-haiku-4-5', project: 'docs-portal' },
  { handle: 'samir.verma@acme.dev', seatTier: 'premium', archetype: 'light_premium', primaryTool: 'copilot', primaryModel: 'claude-sonnet-4-6', project: 'mobile-ios' },
  { handle: 'olivia.grant@acme.dev', seatTier: 'premium', archetype: 'light_premium', primaryTool: 'claude-code', primaryModel: 'claude-haiku-4-5', project: 'design-system' },
  { handle: 'tomas.novak@acme.dev', seatTier: 'premium', archetype: 'light_premium', primaryTool: 'gemini-cli', primaryModel: 'gemini-2.5-flash', project: 'data-pipeline' },
  { handle: 'claire.dubois@acme.dev', seatTier: 'premium', archetype: 'light_premium', primaryTool: 'claude-code', primaryModel: 'claude-sonnet-4-6', project: 'docs-portal' },
  { handle: 'vikram.iyer@acme.dev', seatTier: 'premium', archetype: 'light_premium', primaryTool: 'copilot', primaryModel: 'gpt-5.3-codex', project: 'design-system' },
  { handle: 'grace.cho@acme.dev', seatTier: 'premium', archetype: 'light_premium', primaryTool: 'claude-code', primaryModel: 'claude-haiku-4-5', project: 'mobile-ios' },
  { handle: 'ben.kowalski@acme.dev', seatTier: 'premium', archetype: 'light_premium', primaryTool: 'gemini-cli', primaryModel: 'gemini-2.5-flash', project: 'infra-terraform' },

  // 9 Active Standard Seats ($25/mo — well right-sized!)
  { handle: 'meera.joshi@acme.dev', seatTier: 'standard', archetype: 'standard_active', primaryTool: 'copilot', primaryModel: 'claude-haiku-4-5', project: 'checkout-web' },
  { handle: 'jack.turner@acme.dev', seatTier: 'standard', archetype: 'standard_active', primaryTool: 'gemini-cli', primaryModel: 'gemini-2.5-flash', project: 'docs-portal' },
  { handle: 'fatima.zahra@acme.dev', seatTier: 'standard', archetype: 'standard_active', primaryTool: 'claude-code', primaryModel: 'claude-haiku-4-5', project: 'design-system' },
  { handle: 'leo.bergman@acme.dev', seatTier: 'standard', archetype: 'standard_active', primaryTool: 'copilot', primaryModel: 'gpt-5.3-codex', project: 'mobile-ios' },
  { handle: 'ananya.rao@acme.dev', seatTier: 'standard', archetype: 'standard_active', primaryTool: 'claude-code', primaryModel: 'claude-haiku-4-5', project: 'auth-gateway' },
  { handle: 'ryan.murphy@acme.dev', seatTier: 'standard', archetype: 'standard_active', primaryTool: 'copilot', primaryModel: 'claude-haiku-4-5', project: 'search-indexer' },
  { handle: 'isabel.cruz@acme.dev', seatTier: 'standard', archetype: 'standard_active', primaryTool: 'gemini-cli', primaryModel: 'gemini-2.5-flash', project: 'data-pipeline' },
  { handle: 'daniel.wu@acme.dev', seatTier: 'standard', archetype: 'standard_active', primaryTool: 'copilot', primaryModel: 'claude-haiku-4-5', project: 'payments-core' },
  { handle: 'sara.lindqvist@acme.dev', seatTier: 'standard', archetype: 'standard_active', primaryTool: 'claude-code', primaryModel: 'claude-haiku-4-5', project: 'design-system' },

  // 3 Idle Premium Seats (inactive 18-29 days -> reclaim $375/mo!)
  { handle: 'former.contractor1@acme.dev', seatTier: 'premium', archetype: 'idle_premium', primaryTool: 'claude-code', primaryModel: 'claude-sonnet-4-6', project: 'payments-core' },
  { handle: 'alex.sabbatical@acme.dev', seatTier: 'premium', archetype: 'idle_premium', primaryTool: 'claude-code', primaryModel: 'claude-opus-4-6', project: 'ledger-engine' },
  { handle: 'jordan.pm@acme.dev', seatTier: 'premium', archetype: 'idle_premium', primaryTool: 'claude-code', primaryModel: 'claude-sonnet-4-6', project: 'docs-portal' },

  // 2 Idle Standard Seats (inactive 20-26 days -> reclaim $50/mo!)
  { handle: 'intern.summer@acme.dev', seatTier: 'standard', archetype: 'idle_standard', primaryTool: 'copilot', primaryModel: 'claude-haiku-4-5', project: 'docs-portal' },
  { handle: 'qa.temp@acme.dev', seatTier: 'standard', archetype: 'idle_standard', primaryTool: 'gemini-cli', primaryModel: 'gemini-2.5-flash', project: 'checkout-web' },
];

/** Deterministic PRNG (Mulberry32) so demo numbers are realistic yet reproducible. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isoHourAt(base: Date, daysAgo: number, utcHour: number): string {
  const d = new Date(
    Date.UTC(
      base.getUTCFullYear(),
      base.getUTCMonth(),
      base.getUTCDate() - daysAgo,
      utcHour,
      0,
      0,
      0,
    ),
  );
  return d.toISOString().replace('.000Z', 'Z');
}

export async function generateDemoDataset(
  now: Date = new Date('2026-12-13T12:00:00Z'),
): Promise<DemoDataset> {
  const rng = mulberry32(20261213);
  const ingestTokenHash = await sha256Hex(DEMO_INGEST_TOKEN);

  const team: TeamRecord = {
    id: DEMO_TEAM_ID,
    name: 'Acme Engineering (40-Seat Demo)',
    plan: 'scale',
    seatLimit: 50,
    retentionDays: 365,
    ingestTokenHash,
    shareToken: DEMO_SHARE_TOKEN,
    hashEmails: false,
    monthlyBudgetUsd: 3500,
    premiumSeatPriceUsd: 125,
    standardSeatPriceUsd: 25,
    slackWebhookUrl: null,
    discordWebhookUrl: null,
    billingProvider: 'dodo',
    billingCustomerId: 'cus_dodo_acme_demo',
    graceUntil: null,
    createdAt: isoHourAt(now, 45, 9),
  };

  const seats: SeatRecord[] = [];
  const usage: HourlyUsageRow[] = [];

  for (let i = 0; i < DEV_PROFILES.length; i++) {
    const dev = DEV_PROFILES[i]!;
    const firstSeenAt = isoHourAt(now, 30, 9);

    if (dev.archetype === 'idle_premium' || dev.archetype === 'idle_standard') {
      const idleOffsets = [38, 24, 34, 41, 19];
      const idleDays = idleOffsets[i % idleOffsets.length] ?? 21;
      const lastSeenAt = isoHourAt(now, idleDays, 15);
      seats.push({
        teamId: DEMO_TEAM_ID,
        userKey: dev.handle,
        displayLabel: dev.handle,
        seatTier: dev.seatTier,
        firstSeenAt: isoHourAt(now, Math.max(45, idleDays + 15), 9),
        lastSeenAt,
      });
      // One small historic session before going idle
      usage.push({
        teamId: DEMO_TEAM_ID,
        bucketHour: lastSeenAt,
        userKey: dev.handle,
        tool: dev.primaryTool,
        model: dev.primaryModel,
        project: dev.project,
        costUsd: dev.archetype === 'idle_premium' ? 4.25 : 1.1,
        inputTokens: 48_000,
        outputTokens: 12_500,
        cacheReadTokens: 90_000,
        cacheWriteTokens: 16_000,
        eventCount: 4,
      });
      continue;
    }

    let lastSeenDaysAgo = 29;
    const activeDayCount =
      dev.archetype === 'power'
        ? 22
        : dev.archetype === 'steady'
          ? 16
          : dev.archetype === 'light_premium'
            ? 5
            : 9;

    const costPerDayBase =
      dev.archetype === 'power'
        ? 9.5 + rng() * 6.5
        : dev.archetype === 'steady'
          ? 4.2 + rng() * 3.1
          : dev.archetype === 'light_premium'
            ? 2.1 + rng() * 2.4
            : 1.5 + rng() * 1.8;

    for (let dayOffset = 29; dayOffset >= 0; dayOffset--) {
      // Deterministic cadence spread across 30 days
      const activeProb = activeDayCount / 30;
      if (rng() > activeProb && !(dayOffset === 1 && dev.archetype !== 'light_premium')) {
        continue;
      }

      lastSeenDaysAgo = Math.min(lastSeenDaysAgo, dayOffset);
      const hour = 10 + Math.floor(rng() * 8);
      const bucketHour = isoHourAt(now, dayOffset, hour);
      const costUsd = Math.round(costPerDayBase * (0.75 + rng() * 0.5) * 100) / 100;
      const inputTokens = Math.round(costUsd * 28_000);
      const outputTokens = Math.round(costUsd * 8_200);
      const cacheReadTokens = Math.round(costUsd * 95_000);
      const cacheWriteTokens = Math.round(costUsd * 12_000);

      const useSecondary = Boolean(dev.secondaryTool) && rng() < 0.28;
      const tool = useSecondary && dev.secondaryTool ? dev.secondaryTool : dev.primaryTool;

      usage.push({
        teamId: DEMO_TEAM_ID,
        bucketHour,
        userKey: dev.handle,
        tool,
        model: dev.primaryModel,
        project: dev.project,
        costUsd,
        inputTokens,
        outputTokens,
        cacheReadTokens,
        cacheWriteTokens,
        eventCount: Math.max(2, Math.round(costUsd * 3)),
      });
    }

    // Ensure every active dev was seen recently (<= 6 days ago) so only intentional idle seats trigger >=14d idle
    const clampedLastSeen = Math.min(lastSeenDaysAgo, dev.archetype === 'light_premium' ? 6 : 2);
    seats.push({
      teamId: DEMO_TEAM_ID,
      userKey: dev.handle,
      displayLabel: dev.handle,
      seatTier: dev.seatTier,
      firstSeenAt,
      lastSeenAt: isoHourAt(now, clampedLastSeen, 16),
    });
  }

  return { team, seats, usage, now };
}
