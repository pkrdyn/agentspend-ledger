import { Hono } from 'hono';
import { z } from 'zod';
import {
  generateClaudeManagedSettings,
  generateMcpClientConfig,
  generateSheetsFormulas,
  generateShellExports,
} from '../cli/configGenerator.js';
import {
  getDailyTrend,
  getIdleSeats,
  getSeatRightsizingReport,
  getSpendByModel,
  getSpendByProject,
  getTeamSummary,
  getTopUsers,
} from '../core/analytics.js';
import { processBillingWebhook } from '../core/billing.js';
import { randomHex, sha256Hex } from '../core/crypto.js';
import {
  DEMO_INGEST_TOKEN,
  DEMO_SHARE_TOKEN,
  generateDemoDataset,
  type DemoDataset,
} from '../core/demoData.js';
import { parseOtlpMetrics, type OtlpExportMetricsRequest } from '../core/otlpParser.js';
import {
  renderDailyCsv,
  renderSummaryCsv,
  renderUsersCsv,
} from '../core/sheetsExport.js';
import { PLAN_ENTITLEMENTS, type BillingProvider, type TeamRecord } from '../core/types.js';
import { handleMcpPayload } from '../mcp/handler.js';
import type { D1LikeDatabase } from '../store/d1Interface.js';
import { LedgerRepository } from '../store/repository.js';
import { renderDashboardHtml } from './dashboardHtml.js';
import {
  renderPricingHtml,
  renderPrivacyHtml,
  renderRefundHtml,
  renderTermsHtml,
  type SitePageContext,
} from './sitePagesHtml.js';

export interface WorkerEnv {
  DB?: D1LikeDatabase;
  PUBLIC_BASE_URL?: string;
  BRAND_NAME?: string;
  SUPPORT_EMAIL?: string;
  GITHUB_REPO_URL?: string;
  CHECKOUT_TEAM_URL?: string;
  CHECKOUT_SCALE_URL?: string;
  DODO_WEBHOOK_SECRET?: string;
  POLAR_WEBHOOK_SECRET?: string;
  ADMIN_API_KEY?: string;
}

export interface CreateWorkerAppOptions {
  db?: D1LikeDatabase;
  publicBaseUrl?: string;
  brandName?: string;
  supportEmail?: string;
  githubRepoUrl?: string;
  checkoutTeamUrl?: string;
  checkoutScaleUrl?: string;
  dodoWebhookSecret?: string;
  polarWebhookSecret?: string;
  demoDataset?: DemoDataset;
  nowFn?: () => Date;
}

const registerTeamSchema = z.object({
  name: z.string().trim().min(2, 'Organization name must be at least 2 characters').max(80),
  hashEmails: z.boolean().optional().default(true),
  monthlyBudgetUsd: z.number().finite().positive().max(1_000_000).nullable().optional().default(null),
  premiumSeatPriceUsd: z.number().finite().positive().max(5000).optional().default(125),
  standardSeatPriceUsd: z.number().finite().positive().max(5000).optional().default(25),
  slackWebhookUrl: z.string().trim().url().startsWith('https://').nullable().optional().default(null),
  discordWebhookUrl: z.string().trim().url().startsWith('https://').nullable().optional().default(null),
});

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() ?? null;
}

export function createWorkerApp(options: CreateWorkerAppOptions = {}): Hono<{ Bindings: WorkerEnv }> {
  const app = new Hono<{ Bindings: WorkerEnv }>();
  let cachedDemoPromise: Promise<DemoDataset> | null = null;

  function getNow(): Date {
    return options.nowFn ? options.nowFn() : new Date();
  }

  function getDb(env?: WorkerEnv): D1LikeDatabase | null {
    return options.db ?? env?.DB ?? null;
  }

  function getPublicBaseUrl(reqUrl: string, env?: WorkerEnv): string {
    if (options.publicBaseUrl) return options.publicBaseUrl.replace(/\/+$/, '');
    if (env?.PUBLIC_BASE_URL && !env.PUBLIC_BASE_URL.includes('your-subdomain')) {
      return env.PUBLIC_BASE_URL.replace(/\/+$/, '');
    }
    try {
      const parsed = new URL(reqUrl);
      return parsed.origin;
    } catch {
      return 'https://agentspend-ledger.workers.dev';
    }
  }

  async function getDemoDataset(): Promise<DemoDataset> {
    if (options.demoDataset) return options.demoDataset;
    if (!cachedDemoPromise) {
      cachedDemoPromise = generateDemoDataset();
    }
    return cachedDemoPromise;
  }

  async function authenticateTeam(
    authHeader: string | undefined,
    db: D1LikeDatabase | null,
  ): Promise<TeamRecord | null> {
    const token = extractBearerToken(authHeader);
    if (!token || !db) return null;
    const tokenHash = await sha256Hex(token);
    const repo = new LedgerRepository(db);
    return repo.getTeamByIngestTokenHash(tokenHash);
  }

  function buildTeamAnalyticsPayload(
    team: TeamRecord,
    seats: Awaited<ReturnType<LedgerRepository['listSeats']>>,
    usage: Awaited<ReturnType<LedgerRepository['getHourlyUsage']>>,
    now: Date,
    baseUrl: string,
    sampleToken: string,
    days: number = 30,
  ) {
    const summary = getTeamSummary(usage, seats, team, { days, now });
    const topUsers = getTopUsers(usage, seats, { days, limit: 15, now });
    const byModel = getSpendByModel(usage, { days, now });
    const byProject = getSpendByProject(usage, { days, now });
    const dailyTrend = getDailyTrend(usage, { days, now });
    const idleSeats = getIdleSeats(seats, team, { idleDays: 14, now });
    const rightsizing = getSeatRightsizingReport(usage, seats, team, {
      days,
      downgradeThresholdUsd: 35,
      idleDays: 14,
      now,
    });

    const configs = {
      managedSettings: generateClaudeManagedSettings({
        endpoint: baseUrl,
        token: sampleToken,
        shareToken: team.shareToken,
        hashEmails: team.hashEmails,
      }),
      shellExports: generateShellExports({
        endpoint: baseUrl,
        token: sampleToken,
        shareToken: team.shareToken,
      }),
      sheets: generateSheetsFormulas({
        endpoint: baseUrl,
        shareToken: team.shareToken,
      }),
      mcpConfig: generateMcpClientConfig({
        endpoint: baseUrl,
        token: sampleToken,
      }),
    };

    return {
      summary,
      topUsers,
      byModel,
      byProject,
      dailyTrend,
      idleSeats,
      rightsizing,
      shareToken: team.shareToken,
      configs,
    };
  }

  function getSiteContext(reqUrl: string, env?: WorkerEnv): SitePageContext {
    return {
      publicBaseUrl: getPublicBaseUrl(reqUrl, env),
      brandName: options.brandName ?? env?.BRAND_NAME ?? 'AgentSpend Ledger',
      supportEmail: options.supportEmail ?? env?.SUPPORT_EMAIL ?? 'support@agentspend-ledger.example',
      githubRepoUrl:
        options.githubRepoUrl ??
        env?.GITHUB_REPO_URL ??
        'https://github.com/PavanNeerudu/agentspend-ledger',
      checkoutTeamUrl: options.checkoutTeamUrl ?? env?.CHECKOUT_TEAM_URL ?? '',
      checkoutScaleUrl: options.checkoutScaleUrl ?? env?.CHECKOUT_SCALE_URL ?? '',
    };
  }

  app.get('/health', (c) => {
    return c.json({
      status: 'ok',
      service: 'agentspend-ledger',
      version: '0.1.0',
      timestamp: getNow().toISOString(),
    });
  });

  app.get('/', (c) => {
    const siteCtx = getSiteContext(c.req.url, c.env);
    return c.html(renderDashboardHtml(siteCtx.publicBaseUrl, siteCtx));
  });

  app.get('/pricing', (c) => {
    return c.html(renderPricingHtml(getSiteContext(c.req.url, c.env)));
  });

  app.get('/privacy', (c) => {
    return c.html(renderPrivacyHtml(getSiteContext(c.req.url, c.env)));
  });

  app.get('/terms', (c) => {
    return c.html(renderTermsHtml(getSiteContext(c.req.url, c.env)));
  });

  app.get('/refund', (c) => {
    return c.html(renderRefundHtml(getSiteContext(c.req.url, c.env)));
  });

  app.post('/api/teams/register', async (c) => {
    const db = getDb(c.env);
    if (!db) {
      return c.json({ error: 'Database binding DB is not configured' }, 500);
    }

    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }

    const parsed = registerTeamSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json(
        {
          error: 'Validation failed',
          details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
        400,
      );
    }

    const input = parsed.data;
    const now = getNow();
    const teamId = `team_${randomHex(6)}`;
    const ingestToken = `asl_live_${randomHex(16)}`;
    const shareToken = `shr_${randomHex(12)}`;
    const ingestTokenHash = await sha256Hex(ingestToken);
    const freePlan = PLAN_ENTITLEMENTS.free;

    const team: TeamRecord = {
      id: teamId,
      name: input.name,
      plan: 'free',
      seatLimit: freePlan.seatLimit,
      retentionDays: freePlan.retentionDays,
      ingestTokenHash,
      shareToken,
      hashEmails: input.hashEmails,
      monthlyBudgetUsd: input.monthlyBudgetUsd,
      premiumSeatPriceUsd: input.premiumSeatPriceUsd,
      standardSeatPriceUsd: input.standardSeatPriceUsd,
      slackWebhookUrl: input.slackWebhookUrl,
      discordWebhookUrl: input.discordWebhookUrl,
      billingProvider: null,
      billingCustomerId: null,
      graceUntil: null,
      createdAt: now.toISOString(),
    };

    const repo = new LedgerRepository(db);
    await repo.createTeam(team);

    const baseUrl = getPublicBaseUrl(c.req.url, c.env);
    const configs = {
      managedSettings: generateClaudeManagedSettings({
        endpoint: baseUrl,
        token: ingestToken,
        shareToken,
        hashEmails: team.hashEmails,
      }),
      shellExports: generateShellExports({
        endpoint: baseUrl,
        token: ingestToken,
        shareToken,
      }),
      sheets: generateSheetsFormulas({
        endpoint: baseUrl,
        shareToken,
      }),
      mcpConfig: generateMcpClientConfig({
        endpoint: baseUrl,
        token: ingestToken,
      }),
    };

    return c.json(
      {
        teamId: team.id,
        name: team.name,
        plan: team.plan,
        seatLimit: team.seatLimit,
        retentionDays: team.retentionDays,
        hashEmails: team.hashEmails,
        ingestToken,
        shareToken,
        testIngestCommand: `npx agentspend-ledger test-ingest --endpoint ${baseUrl} --token ${ingestToken}`,
        configs,
      },
      201,
    );
  });

  app.get('/api/demo/summary', async (c) => {
    const baseUrl = getPublicBaseUrl(c.req.url, c.env);
    const db = getDb(c.env);
    const daysParam = Number(c.req.query('days') ?? '30');
    const days = Number.isFinite(daysParam) && daysParam >= 1 && daysParam <= 365 ? daysParam : 30;

    if (db) {
      const repo = new LedgerRepository(db);
      const existingDemo = await repo.getTeamByShareToken(DEMO_SHARE_TOKEN);
      if (existingDemo) {
        const seats = await repo.listSeats(existingDemo.id);
        const usage = await repo.getHourlyUsage(existingDemo.id);
        return c.json(
          buildTeamAnalyticsPayload(
            existingDemo,
            seats,
            usage,
            getNow(),
            baseUrl,
            DEMO_INGEST_TOKEN,
            days,
          ),
        );
      }
    }

    const demo = await getDemoDataset();
    return c.json(
      buildTeamAnalyticsPayload(
        demo.team,
        demo.seats,
        demo.usage,
        demo.now,
        baseUrl,
        DEMO_INGEST_TOKEN,
        days,
      ),
    );
  });

  app.get('/api/team/summary', async (c) => {
    const db = getDb(c.env);
    const team = await authenticateTeam(c.req.header('Authorization'), db);
    if (!team || !db) {
      return c.json({ error: 'Unauthorized: invalid or missing Bearer token' }, 401);
    }

    const daysParam = Number(c.req.query('days') ?? '30');
    const days = Number.isFinite(daysParam) && daysParam >= 1 && daysParam <= 365 ? daysParam : 30;
    const clampedDays = Math.min(days, team.retentionDays);

    const repo = new LedgerRepository(db);
    const now = getNow();
    const seats = await repo.listSeats(team.id);
    const usage = await repo.getHourlyUsage(team.id);
    const baseUrl = getPublicBaseUrl(c.req.url, c.env);

    return c.json(
      buildTeamAnalyticsPayload(
        team,
        seats,
        usage,
        now,
        baseUrl,
        '<YOUR_INGEST_TOKEN>',
        clampedDays,
      ),
    );
  });

  app.post('/v1/metrics', async (c) => {
    const db = getDb(c.env);
    const team = await authenticateTeam(c.req.header('Authorization'), db);
    if (!team || !db) {
      return c.json({ error: 'Unauthorized: invalid or missing Bearer token' }, 401);
    }

    let payload: OtlpExportMetricsRequest;
    try {
      payload = (await c.req.json()) as OtlpExportMetricsRequest;
    } catch {
      return c.json({ error: 'Invalid JSON body: expected OTLP http/json ExportMetricsServiceRequest' }, 400);
    }

    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.resourceMetrics)) {
      return c.json({ error: 'Invalid OTLP payload: missing resourceMetrics array' }, 400);
    }

    const now = getNow();
    const repo = new LedgerRepository(db);
    const parsed = await parseOtlpMetrics(payload, {
      teamId: team.id,
      hashEmails: team.hashEmails,
      watermarks: repo.createWatermarkStore(team.id),
      now,
    });

    const persisted = await repo.ingestHourlyDeltas(team, parsed.deltas, now);

    if (persisted.acceptedUsers.length === 0 && persisted.rejectedSeats.length > 0) {
      return c.json(
        {
          status: 'seat_limit_exceeded',
          error: `Team plan "${team.plan}" seat limit (${team.seatLimit}) reached`,
          acceptedUsers: persisted.acceptedUsers,
          rejectedSeats: persisted.rejectedSeats,
        },
        402,
      );
    }

    const seats = await repo.listSeats(team.id);
    const usage = await repo.getHourlyUsage(team.id);
    const summary = getTeamSummary(usage, seats, team, { days: 30, now });

    return c.json({
      status: 'ok',
      processedDataPoints: parsed.processedDataPoints,
      upsertedBuckets: persisted.upsertedBuckets,
      acceptedUsers: persisted.acceptedUsers,
      rejectedSeats: persisted.rejectedSeats,
      ignoredMetrics: parsed.ignoredMetrics,
      resetDetections: parsed.resetDetections,
      budgetAlert: summary.budgetAlert,
    });
  });

  app.post('/mcp', async (c) => {
    const db = getDb(c.env);
    const team = await authenticateTeam(c.req.header('Authorization'), db);
    if (!team || !db) {
      return c.json(
        {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32001, message: 'Unauthorized: invalid or missing Bearer token' },
        },
        401,
      );
    }

    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      return c.json(
        {
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: 'Parse error: invalid JSON' },
        },
        400,
      );
    }

    const repo = new LedgerRepository(db);
    const seats = await repo.listSeats(team.id);
    const usage = await repo.getHourlyUsage(team.id);
    const response = handleMcpPayload(body, {
      team,
      seats,
      usage,
      now: getNow(),
    });

    if (response === null) {
      return c.body(null, 202);
    }
    return c.json(response);
  });

  async function resolveShareContext(shareToken: string, env?: WorkerEnv) {
    const db = getDb(env);
    if (db) {
      const repo = new LedgerRepository(db);
      const team = await repo.getTeamByShareToken(shareToken);
      if (team) {
        const seats = await repo.listSeats(team.id);
        const usage = await repo.getHourlyUsage(team.id);
        return { team, seats, usage, now: getNow() };
      }
    }
    if (shareToken === DEMO_SHARE_TOKEN) {
      return getDemoDataset();
    }
    return null;
  }

  app.get('/t/:shareToken/summary.csv', async (c) => {
    const ctx = await resolveShareContext(c.req.param('shareToken'), c.env);
    if (!ctx) return c.text('Not found', 404);

    const summary = getTeamSummary(ctx.usage, ctx.seats, ctx.team, { days: 30, now: ctx.now });
    const rightsizing = getSeatRightsizingReport(ctx.usage, ctx.seats, ctx.team, {
      days: 30,
      now: ctx.now,
    });
    const csv = renderSummaryCsv(summary, rightsizing);
    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      },
    });
  });

  app.get('/t/:shareToken/users.csv', async (c) => {
    const ctx = await resolveShareContext(c.req.param('shareToken'), c.env);
    if (!ctx) return c.text('Not found', 404);

    const users = getTopUsers(ctx.usage, ctx.seats, { days: 30, limit: 500, now: ctx.now });
    const csv = renderUsersCsv(users);
    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      },
    });
  });

  app.get('/t/:shareToken/daily.csv', async (c) => {
    const ctx = await resolveShareContext(c.req.param('shareToken'), c.env);
    if (!ctx) return c.text('Not found', 404);

    const daily = getDailyTrend(ctx.usage, { days: 30, now: ctx.now });
    const csv = renderDailyCsv(daily);
    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Cache-Control': 'public, max-age=60',
      },
    });
  });

  app.post('/billing/webhook/:provider', async (c) => {
    const providerParam = c.req.param('provider');
    if (providerParam !== 'dodo' && providerParam !== 'polar') {
      return c.json({ error: `Unsupported billing provider: ${providerParam}` }, 404);
    }
    const provider: BillingProvider = providerParam;
    const db = getDb(c.env);
    if (!db) {
      return c.json({ error: 'Database binding DB is not configured' }, 500);
    }

    const secret =
      provider === 'dodo'
        ? options.dodoWebhookSecret ?? c.env?.DODO_WEBHOOK_SECRET ?? ''
        : options.polarWebhookSecret ?? c.env?.POLAR_WEBHOOK_SECRET ?? '';

    const rawBody = await c.req.text();
    const repo = new LedgerRepository(db);

    const result = await processBillingWebhook({
      provider,
      secret,
      headers: {
        webhookId: c.req.header('webhook-id') ?? '',
        webhookTimestamp: c.req.header('webhook-timestamp') ?? '',
        webhookSignature: c.req.header('webhook-signature') ?? '',
      },
      rawBody,
      store: repo,
      now: getNow(),
    });

    return c.json(
      {
        status: result.status,
        webhookId: result.webhookId,
        eventType: result.eventType,
        plan: result.update?.plan,
        seatLimit: result.update?.seatLimit,
        retentionDays: result.update?.retentionDays,
        graceUntil: result.update?.graceUntil,
        error: result.error,
      },
      result.httpStatus as 200 | 401 | 422,
    );
  });

  return app;
}
