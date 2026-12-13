import { z } from 'zod';
import {
  getIdleSeats,
  getSeatRightsizingReport,
  getSpendByModel,
  getSpendByProject,
  getTopUsers,
} from '../core/analytics.js';
import {
  COST_BASIS,
  type HourlyUsageRow,
  type SeatRecord,
  type TeamRecord,
} from '../core/types.js';

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: {
    readOnlyHint: true;
    destructiveHint: false;
    idempotentHint: true;
  };
}

export interface McpToolContext {
  team: TeamRecord;
  seats: SeatRecord[];
  usage: HourlyUsageRow[];
  now?: Date;
}

const topUsersSchema = z.object({
  days: z.number().int().min(1).max(365).optional().default(30),
  limit: z.number().int().min(1).max(100).optional().default(10),
});

const daysOnlySchema = z.object({
  days: z.number().int().min(1).max(365).optional().default(30),
});

const idleSeatsSchema = z.object({
  idle_days: z.number().int().min(1).max(365).optional().default(14),
});

const seatRightsizingSchema = z.object({
  days: z.number().int().min(1).max(365).optional().default(30),
  downgrade_threshold_usd: z.number().min(0).max(10000).optional().default(35),
  idle_days: z.number().int().min(1).max(365).optional().default(14),
});

export const MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: 'top_users',
    description:
      'Returns the highest-spend developers (API-equivalent estimate) over the requested lookback window, including seat tier, token counts, tools, and top model.',
    inputSchema: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          minimum: 1,
          maximum: 365,
          default: 30,
          description: 'Rolling lookback window in days (default 30).',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          default: 10,
          description: 'Maximum number of developers to return (default 10).',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'spend_by_model',
    description:
      'Aggregates team AI coding spend (API-equivalent estimate) and token consumption grouped by LLM model.',
    inputSchema: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          minimum: 1,
          maximum: 365,
          default: 30,
          description: 'Rolling lookback window in days (default 30).',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'spend_by_project',
    description:
      'Aggregates team AI coding spend (API-equivalent estimate), active users, and token usage grouped by repository or project.',
    inputSchema: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          minimum: 1,
          maximum: 365,
          default: 30,
          description: 'Rolling lookback window in days (default 30).',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'idle_seats',
    description:
      'Lists provisioned seats that have recorded no AI coding activity for at least idle_days (default 14 days), along with monthly seat license cost.',
    inputSchema: {
      type: 'object',
      properties: {
        idle_days: {
          type: 'integer',
          minimum: 1,
          maximum: 365,
          default: 14,
          description: 'Inactivity threshold in days (default 14).',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'seat_rightsizing',
    description:
      'Runs the Seat Right-Sizing Advisor to identify Premium ($125) seats below the monthly spend threshold for downgrade to Standard ($25) plus unused idle seats, calculating exact projected monthly and annual savings.',
    inputSchema: {
      type: 'object',
      properties: {
        days: {
          type: 'integer',
          minimum: 1,
          maximum: 365,
          default: 30,
          description: 'Evaluation window in days (default 30).',
        },
        downgrade_threshold_usd: {
          type: 'number',
          minimum: 0,
          maximum: 10000,
          default: 35,
          description: 'API-equivalent spend threshold below which a Premium seat is flagged for Standard downgrade (default 35).',
        },
        idle_days: {
          type: 'integer',
          minimum: 1,
          maximum: 365,
          default: 14,
          description: 'Days without activity before flagging a seat as idle for reclaim (default 14).',
        },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
];

export function executeMcpTool(
  toolName: string,
  rawArgs: unknown,
  ctx: McpToolContext,
): Record<string, unknown> {
  const argsObj = rawArgs === undefined || rawArgs === null ? {} : rawArgs;
  const now = ctx.now ?? new Date();

  switch (toolName) {
    case 'top_users': {
      const args = topUsersSchema.parse(argsObj);
      const users = getTopUsers(ctx.usage, ctx.seats, {
        days: args.days,
        limit: args.limit,
        now,
      });
      return {
        team: ctx.team.name,
        basis: COST_BASIS,
        windowDays: args.days,
        users,
      };
    }
    case 'spend_by_model': {
      const args = daysOnlySchema.parse(argsObj);
      const models = getSpendByModel(ctx.usage, { days: args.days, now });
      return {
        team: ctx.team.name,
        basis: COST_BASIS,
        windowDays: args.days,
        models,
      };
    }
    case 'spend_by_project': {
      const args = daysOnlySchema.parse(argsObj);
      const projects = getSpendByProject(ctx.usage, { days: args.days, now });
      return {
        team: ctx.team.name,
        basis: COST_BASIS,
        windowDays: args.days,
        projects,
      };
    }
    case 'idle_seats': {
      const args = idleSeatsSchema.parse(argsObj);
      const idleSeats = getIdleSeats(ctx.seats, ctx.team, {
        idleDays: args.idle_days,
        now,
      });
      return {
        team: ctx.team.name,
        idleDaysThreshold: args.idle_days,
        idleSeats,
        totalIdleMonthlyCostUsd: idleSeats.reduce((s, x) => s + x.monthlySeatCostUsd, 0),
      };
    }
    case 'seat_rightsizing': {
      const args = seatRightsizingSchema.parse(argsObj);
      const report = getSeatRightsizingReport(ctx.usage, ctx.seats, ctx.team, {
        days: args.days,
        downgradeThresholdUsd: args.downgrade_threshold_usd,
        idleDays: args.idle_days,
        now,
      });
      return {
        team: ctx.team.name,
        ...report,
      };
    }
    default:
      throw new UnknownMcpToolError(toolName);
  }
}

export class UnknownMcpToolError extends Error {
  constructor(toolName: string) {
    super(`Unknown read-only MCP tool: ${toolName}`);
    this.name = 'UnknownMcpToolError';
  }
}
