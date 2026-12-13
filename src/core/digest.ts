import type {
  SeatRightsizingReport,
  SpendByModelEntry,
  SpendByProjectEntry,
  TeamSummary,
  TopUserEntry,
} from './analytics.js';
import type { BudgetAlertStatus } from './types.js';

export interface DigestInput {
  summary: TeamSummary;
  topUsers: TopUserEntry[];
  byModel: SpendByModelEntry[];
  byProject: SpendByProjectEntry[];
  rightsizing: SeatRightsizingReport;
  dashboardUrl?: string;
}

export interface SlackBlockPayload {
  text: string;
  blocks: Array<Record<string, unknown>>;
}

export interface DiscordWebhookPayload {
  username: string;
  content?: string;
  embeds: Array<{
    title: string;
    description?: string;
    color: number;
    fields: Array<{ name: string; value: string; inline?: boolean }>;
    footer?: { text: string };
    timestamp?: string;
  }>;
}

function fmtUsd(amount: number): string {
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtBudgetStatus(alert: BudgetAlertStatus): string {
  if (alert.monthlyBudgetUsd === null) {
    return 'No monthly budget configured';
  }
  const tag =
    alert.level === 'exceeded_100'
      ? 'EXCEEDED'
      : alert.level === 'warning_80'
        ? 'WARNING (>=80%)'
        : 'ON TRACK';
  return `${tag} — ${fmtUsd(alert.monthlySpendUsd)} / ${fmtUsd(alert.monthlyBudgetUsd)} (${alert.usedPct.toFixed(1)}%)`;
}

export function buildSlackWeeklyDigest(input: DigestInput): SlackBlockPayload {
  const { summary, topUsers, byModel, rightsizing, dashboardUrl } = input;
  const fallbackText = `AgentSpend Weekly Digest (${summary.teamName}): ${fmtUsd(summary.totalCostUsd)} API-equivalent spend, ${fmtUsd(rightsizing.totalProjectedMonthlySavingsUsd)}/mo projected seat savings.`;

  const topSpenderLines =
    topUsers.length === 0
      ? '_No activity recorded in this window._'
      : topUsers
          .slice(0, 5)
          .map(
            (u, idx) =>
              `${idx + 1}. *${u.displayLabel}* (${u.seatTier}) — ${fmtUsd(u.costUsd)} · \`${u.topModel}\``,
          )
          .join('\n');

  const topModelLines =
    byModel.length === 0
      ? '_No model breakdown yet._'
      : byModel
          .slice(0, 4)
          .map((m) => `• \`${m.model}\`: ${fmtUsd(m.costUsd)} (${m.sharePct.toFixed(1)}%)`)
          .join('\n');

  const rightsizingSummary = [
    `• *Downgrade Premium ($${rightsizing.premiumSeatPriceUsd}) → Standard ($${rightsizing.standardSeatPriceUsd}):* ${rightsizing.downgradeCandidates.length} seat(s) under ${fmtUsd(rightsizing.downgradeThresholdUsd)}/30d → *${fmtUsd(rightsizing.downgradeMonthlySavingsUsd)}/mo*`,
    `• *Reclaim Idle Seats (≥${rightsizing.idleDaysThreshold}d inactive):* ${rightsizing.idleSeats.length} seat(s) → *${fmtUsd(rightsizing.idleMonthlySavingsUsd)}/mo*`,
    `• *Total Projected Savings:* *${fmtUsd(rightsizing.totalProjectedMonthlySavingsUsd)}/mo* (*${fmtUsd(rightsizing.totalProjectedAnnualSavingsUsd)}/yr*)`,
  ].join('\n');

  const blocks: Array<Record<string, unknown>> = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: `AgentSpend Weekly Digest — ${summary.teamName}`,
      },
    },
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*${summary.windowDays}d API-Eq Spend*\n${fmtUsd(summary.totalCostUsd)}`,
        },
        {
          type: 'mrkdwn',
          text: `*Active / Total Seats*\n${summary.activeSeats} / ${summary.totalSeats} (limit ${summary.seatLimit})`,
        },
        {
          type: 'mrkdwn',
          text: `*Projected Seat Savings*\n${fmtUsd(rightsizing.totalProjectedMonthlySavingsUsd)}/mo (${fmtUsd(rightsizing.totalProjectedAnnualSavingsUsd)}/yr)`,
        },
        {
          type: 'mrkdwn',
          text: `*Budget Status*\n${fmtBudgetStatus(summary.budgetAlert)}`,
        },
      ],
    },
    { type: 'divider' },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Top Spenders (${summary.windowDays}d, API-equivalent estimate)*\n${topSpenderLines}`,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Spend by Model*\n${topModelLines}`,
      },
    },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*Seat Right-Sizing Advisor*\n${rightsizingSummary}`,
      },
    },
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `Basis: \`${summary.basis}\`${dashboardUrl ? ` · <${dashboardUrl}|Open Dashboard>` : ''}`,
        },
      ],
    },
  ];

  return { text: fallbackText, blocks };
}

export function buildDiscordWeeklyDigest(input: DigestInput): DiscordWebhookPayload {
  const { summary, topUsers, byModel, rightsizing, dashboardUrl } = input;
  const color =
    summary.budgetAlert.level === 'exceeded_100'
      ? 0xdc2626
      : summary.budgetAlert.level === 'warning_80'
        ? 0xd97706
        : 0x059669;

  const topSpendersValue =
    topUsers.length === 0
      ? 'No activity recorded'
      : topUsers
          .slice(0, 5)
          .map((u, idx) => `${idx + 1}. **${u.displayLabel}** (${u.seatTier}) — ${fmtUsd(u.costUsd)}`)
          .join('\n');

  const modelsValue =
    byModel.length === 0
      ? 'No model usage'
      : byModel
          .slice(0, 4)
          .map((m) => `\`${m.model}\`: ${fmtUsd(m.costUsd)} (${m.sharePct.toFixed(1)}%)`)
          .join('\n');

  return {
    username: 'AgentSpend Ledger',
    embeds: [
      {
        title: `Weekly AI Coding Spend Digest — ${summary.teamName}`,
        description: dashboardUrl
          ? `Window: last ${summary.windowDays} days · [Open Dashboard](${dashboardUrl})`
          : `Window: last ${summary.windowDays} days`,
        color,
        fields: [
          {
            name: `${summary.windowDays}d API-Eq Spend`,
            value: fmtUsd(summary.totalCostUsd),
            inline: true,
          },
          {
            name: 'Seats (Active / Total)',
            value: `${summary.activeSeats} / ${summary.totalSeats} (limit ${summary.seatLimit})`,
            inline: true,
          },
          {
            name: 'Projected Savings',
            value: `**${fmtUsd(rightsizing.totalProjectedMonthlySavingsUsd)}/mo** (${fmtUsd(rightsizing.totalProjectedAnnualSavingsUsd)}/yr)`,
            inline: true,
          },
          {
            name: 'Budget Status',
            value: fmtBudgetStatus(summary.budgetAlert),
            inline: false,
          },
          {
            name: 'Top Spenders',
            value: topSpendersValue,
            inline: false,
          },
          {
            name: 'Top Models',
            value: modelsValue,
            inline: false,
          },
          {
            name: 'Seat Right-Sizing',
            value: `${rightsizing.downgradeCandidates.length} Premium→Standard downgrade(s) (${fmtUsd(rightsizing.downgradeMonthlySavingsUsd)}/mo) · ${rightsizing.idleSeats.length} idle seat(s) ≥${rightsizing.idleDaysThreshold}d (${fmtUsd(rightsizing.idleMonthlySavingsUsd)}/mo)`,
            inline: false,
          },
        ],
        footer: {
          text: `Cost basis: ${summary.basis}`,
        },
        timestamp: summary.windowEnd,
      },
    ],
  };
}

export function buildSlackBudgetAlert(
  teamName: string,
  alert: BudgetAlertStatus,
): SlackBlockPayload {
  const severity = alert.level === 'exceeded_100' ? 'CRITICAL: Monthly Budget Exceeded' : 'WARNING: 80% Monthly Budget Reached';
  const text = `[AgentSpend] ${severity} for ${teamName}: ${fmtUsd(alert.monthlySpendUsd)} / ${fmtUsd(alert.monthlyBudgetUsd ?? 0)} (${alert.usedPct.toFixed(1)}%)`;

  return {
    text,
    blocks: [
      {
        type: 'header',
        text: { type: 'plain_text', text: `${severity} — ${teamName}` },
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*30d API-Eq Spend*\n${fmtUsd(alert.monthlySpendUsd)}` },
          { type: 'mrkdwn', text: `*Monthly Budget*\n${fmtUsd(alert.monthlyBudgetUsd ?? 0)}` },
          { type: 'mrkdwn', text: `*Utilization*\n${alert.usedPct.toFixed(1)}%` },
          { type: 'mrkdwn', text: `*Cost Basis*\n\`${alert.basis}\`` },
        ],
      },
    ],
  };
}

export function buildDiscordBudgetAlert(
  teamName: string,
  alert: BudgetAlertStatus,
): DiscordWebhookPayload {
  const isExceeded = alert.level === 'exceeded_100';
  return {
    username: 'AgentSpend Ledger',
    embeds: [
      {
        title: `${isExceeded ? 'Budget Exceeded (100%+)' : 'Budget Warning (80%+)'} — ${teamName}`,
        color: isExceeded ? 0xdc2626 : 0xd97706,
        fields: [
          { name: '30d API-Eq Spend', value: fmtUsd(alert.monthlySpendUsd), inline: true },
          { name: 'Monthly Budget', value: fmtUsd(alert.monthlyBudgetUsd ?? 0), inline: true },
          { name: 'Utilization', value: `${alert.usedPct.toFixed(1)}%`, inline: true },
        ],
        footer: { text: `Cost basis: ${alert.basis}` },
      },
    ],
  };
}

export async function sendWebhookPayload(
  url: string,
  payload: unknown,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { ok: false, status: res.status, error: body || `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
