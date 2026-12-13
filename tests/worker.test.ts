import { describe, expect, it } from 'vitest';
import { buildSyntheticOtlpPayload } from '../src/cli/configGenerator.js';
import { signStandardWebhook } from '../src/core/billing.js';
import { sha256Hex } from '../src/core/crypto.js';
import { LedgerRepository } from '../src/store/repository.js';
import { SqliteD1Database } from '../src/store/sqliteD1.js';
import { createWorkerApp } from '../src/worker/app.js';

const NOW = new Date('2026-12-13T12:00:00Z');
const NOW_SEC = Math.floor(NOW.getTime() / 1000);
const DODO_SECRET = 'whsec_d29ya2VyX3Rlc3RfZG9kb19zZWNyZXQ=';
const POLAR_SECRET = 'whsec_d29ya2VyX3Rlc3RfcG9sYXJfc2VjcmV0';

async function setupWorker() {
  const db = new SqliteD1Database(':memory:');
  const repo = new LedgerRepository(db);
  const rawToken = 'asl_live_test_token_123';

  await repo.createTeam({
    id: 'team_e2e',
    name: 'E2E Engineering',
    plan: 'free',
    seatLimit: 3,
    retentionDays: 30,
    ingestTokenHash: await sha256Hex(rawToken),
    shareToken: 'share_e2e_xyz',
    hashEmails: true,
    monthlyBudgetUsd: 100,
    premiumSeatPriceUsd: 125,
    standardSeatPriceUsd: 25,
    slackWebhookUrl: null,
    discordWebhookUrl: null,
    billingProvider: null,
    billingCustomerId: null,
    graceUntil: null,
    createdAt: '2026-12-01T00:00:00Z',
  });

  const app = createWorkerApp({
    db,
    publicBaseUrl: 'https://agentspend.test',
    dodoWebhookSecret: DODO_SECRET,
    polarWebhookSecret: POLAR_SECRET,
    nowFn: () => NOW,
  });

  return { app, db, repo, rawToken };
}

describe('Cloudflare Worker Hono routes (end-to-end)', () => {
  it('serves /health, live / dashboard HTML, and /api/demo/summary', async () => {
    const { app, db } = await setupWorker();

    const health = await app.request('/health');
    expect(health.status).toBe(200);
    const healthJson = (await health.json()) as { status: string; service: string };
    expect(healthJson.status).toBe('ok');
    expect(healthJson.service).toBe('agentspend-ledger');

    const home = await app.request('/');
    expect(home.status).toBe(200);
    const html = await home.text();
    expect(html).toContain('AgentSpend Ledger');
    expect(html).toContain('Seat Right-Sizing Advisor');
    expect(html).toContain('IMPORTDATA');
    expect(html).toContain('managed-settings.json');

    const demoSummary = await app.request('/api/demo/summary');
    expect(demoSummary.status).toBe(200);
    const demoJson = (await demoSummary.json()) as {
      summary: { totalSeats: number; basis: string };
      rightsizing: { totalProjectedMonthlySavingsUsd: number };
    };
    expect(demoJson.summary.totalSeats).toBe(40);
    expect(demoJson.summary.basis).toBe('api_equivalent_estimate');
    expect(demoJson.rightsizing.totalProjectedMonthlySavingsUsd).toBeGreaterThan(0);

    // Demo CSV endpoint works out-of-the-box
    const demoCsv = await app.request('/t/demo/summary.csv');
    expect(demoCsv.status).toBe(200);
    expect(demoCsv.headers.get('content-type')).toContain('text/csv');
    expect(await demoCsv.text()).toContain('api_equivalent_estimate');

    db.close();
  });

  it('ingests OTLP metrics with email hashing, exposes Sheets CSVs & MCP HTTP, and enforces seat limits', async () => {
    const { app, db, rawToken } = await setupWorker();

    // Unauthenticated rejected
    const unauth = await app.request('/v1/metrics', { method: 'POST', body: '{}' });
    expect(unauth.status).toBe(401);

    // Ingest 3 developers (Free plan limit = 3)
    for (const [email, cost] of [
      ['dev1@e2e.dev', 45.5],
      ['dev2@e2e.dev', 22.0],
      ['dev3@e2e.dev', 15.0],
    ] as const) {
      const payload = buildSyntheticOtlpPayload({
        userEmail: email,
        model: 'claude-sonnet-4-6',
        project: 'billing-api',
        costUsd: cost,
        now: NOW,
      });
      const res = await app.request('/v1/metrics', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${rawToken}`,
        },
        body: JSON.stringify(payload),
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as { status: string; acceptedUsers: string[] };
      expect(body.status).toBe('ok');
      // Privacy hash enabled -> no raw emails stored
      expect(body.acceptedUsers[0]).toMatch(/^dev_[0-9a-f]{12}$/);
    }

    // 4th developer exceeds Free 3-seat cap -> 402
    const fourthPayload = buildSyntheticOtlpPayload({
      userEmail: 'dev4@e2e.dev',
      model: 'claude-sonnet-4-6',
      project: 'billing-api',
      costUsd: 10,
      now: NOW,
    });
    const overLimit = await app.request('/v1/metrics', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${rawToken}`,
      },
      body: JSON.stringify(fourthPayload),
    });
    expect(overLimit.status).toBe(402);

    // Team summary API reflects all 3 hashed developers and warning_80 budget status ($82.50 / $100)
    const summaryRes = await app.request('/api/team/summary', {
      headers: { Authorization: `Bearer ${rawToken}` },
    });
    expect(summaryRes.status).toBe(200);
    const summaryData = (await summaryRes.json()) as {
      summary: { totalCostUsd: number; activeSeats: number; budgetAlert: { level: string } };
    };
    expect(summaryData.summary.totalCostUsd).toBe(82.5);
    expect(summaryData.summary.activeSeats).toBe(3);
    expect(summaryData.summary.budgetAlert.level).toBe('warning_80');

    // Sheets CSV endpoints
    for (const file of ['summary.csv', 'users.csv', 'daily.csv']) {
      const csvRes = await app.request(`/t/share_e2e_xyz/${file}`);
      expect(csvRes.status).toBe(200);
      const csvText = await csvRes.text();
      expect(csvText).not.toContain('@e2e.dev');
      expect(csvText).toContain('api_equivalent_estimate');
    }

    const notFoundCsv = await app.request('/t/nonexistent/summary.csv');
    expect(notFoundCsv.status).toBe(404);

    // Streamable HTTP MCP endpoint
    const mcpUnauth = await app.request('/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(mcpUnauth.status).toBe(401);

    const mcpCall = await app.request('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${rawToken}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'seat_rightsizing', arguments: { days: 30, downgrade_threshold_usd: 35 } },
      }),
    });
    expect(mcpCall.status).toBe(200);
    const mcpJson = (await mcpCall.json()) as {
      result: { structuredContent: { downgradeCandidates: unknown[]; downgradeMonthlySavingsUsd: number } };
    };
    // dev2 ($22) and dev3 ($15) are both active Premium seats under $35 -> 2 downgrades = $200/mo savings
    expect(mcpJson.result.structuredContent.downgradeCandidates).toHaveLength(2);
    expect(mcpJson.result.structuredContent.downgradeMonthlySavingsUsd).toBe(200);

    db.close();
  });

  it('handles signed Dodo Payments & Polar.sh webhooks end-to-end and unlocks higher seat limits', async () => {
    const { app, db, rawToken } = await setupWorker();

    // 1. Dodo webhook upgrades team_e2e from free (3 seats) -> team (15 seats)
    const dodoBody = JSON.stringify({
      type: 'subscription.active',
      data: {
        customer: { customer_id: 'cus_dodo_e2e' },
        metadata: { team_id: 'team_e2e', plan: 'team' },
      },
    });
    const ts = String(NOW_SEC);
    const dodoSig = await signStandardWebhook(DODO_SECRET, 'wh_e2e_dodo_1', ts, dodoBody);

    const dodoRes = await app.request('/billing/webhook/dodo', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'webhook-id': 'wh_e2e_dodo_1',
        'webhook-timestamp': ts,
        'webhook-signature': dodoSig,
      },
      body: dodoBody,
    });
    expect(dodoRes.status).toBe(200);
    const dodoJson = (await dodoRes.json()) as { status: string; plan: string; seatLimit: number };
    expect(dodoJson.status).toBe('processed');
    expect(dodoJson.plan).toBe('team');
    expect(dodoJson.seatLimit).toBe(15);

    // 2. Polar webhook upgrades team_e2e to scale (50 seats)
    const polarBody = JSON.stringify({
      type: 'subscription.active',
      data: {
        customer_id: 'cus_polar_e2e',
        metadata: { team_id: 'team_e2e', plan: 'scale' },
      },
    });
    const polarSig = await signStandardWebhook(POLAR_SECRET, 'wh_e2e_polar_1', ts, polarBody);
    const polarRes = await app.request('/billing/webhook/polar', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'webhook-id': 'wh_e2e_polar_1',
        'webhook-timestamp': ts,
        'webhook-signature': polarSig,
      },
      body: polarBody,
    });
    expect(polarRes.status).toBe(200);
    const polarJson = (await polarRes.json()) as { plan: string; seatLimit: number };
    expect(polarJson.plan).toBe('scale');
    expect(polarJson.seatLimit).toBe(50);

    // 3. Invalid signature rejected with 401
    const badSigRes = await app.request('/billing/webhook/polar', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'webhook-id': 'wh_e2e_polar_2',
        'webhook-timestamp': ts,
        'webhook-signature': 'v1,ZmFrZQ==',
      },
      body: polarBody,
    });
    expect(badSigRes.status).toBe(401);

    // 4. Verify upgraded seat limit via /api/team/summary
    const summaryRes = await app.request('/api/team/summary', {
      headers: { Authorization: `Bearer ${rawToken}` },
    });
    const summaryJson = (await summaryRes.json()) as { summary: { plan: string; seatLimit: number } };
    expect(summaryJson.summary.plan).toBe('scale');
    expect(summaryJson.summary.seatLimit).toBe(50);

    db.close();
  });

  it('serves MoR compliance pages (/pricing, /privacy, /terms, /refund) and self-serve POST /api/teams/register', async () => {
    const db = new SqliteD1Database(':memory:');
    const app = createWorkerApp({
      db,
      publicBaseUrl: 'https://agentspend.test',
      brandName: 'AgentSpend Ledger',
      supportEmail: 'founders@ledgercraft.example',
      checkoutTeamUrl: 'https://checkout.dodopayments.com/buy/team',
      checkoutScaleUrl: 'https://checkout.dodopayments.com/buy/scale',
      nowFn: () => NOW,
    });

    // Public pricing + legal pages required by Dodo Payments / Polar.sh / Paddle verification
    const pricing = await app.request('/pricing');
    expect(pricing.status).toBe(200);
    const pricingHtml = await pricing.text();
    expect(pricingHtml).toContain('$19');
    expect(pricingHtml).toContain('$49');
    expect(pricingHtml).toContain('https://checkout.dodopayments.com/buy/team');

    for (const [path, expectedText] of [
      ['/privacy', 'Privacy Policy'],
      ['/terms', 'Terms of Service'],
      ['/refund', '14-Day Money-Back Guarantee'],
    ] as const) {
      const res = await app.request(path);
      expect(res.status).toBe(200);
      const html = await res.text();
      expect(html).toContain(expectedText);
      expect(html).toContain('founders@ledgercraft.example');
    }

    // Invalid self-serve signup rejected with 400
    const invalidReg = await app.request('/api/teams/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'A' }),
    });
    expect(invalidReg.status).toBe(400);

    // Valid self-serve Free workspace creation works end-to-end immediately
    const reg = await app.request('/api/teams/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Startup Alpha', hashEmails: true, monthlyBudgetUsd: 500 }),
    });
    expect(reg.status).toBe(201);
    const created = (await reg.json()) as {
      teamId: string;
      plan: string;
      seatLimit: number;
      ingestToken: string;
      shareToken: string;
      testIngestCommand: string;
    };
    expect(created.plan).toBe('free');
    expect(created.seatLimit).toBe(3);
    expect(created.ingestToken).toMatch(/^asl_live_[0-9a-f]{32}$/);
    expect(created.shareToken).toMatch(/^shr_[0-9a-f]{24}$/);
    expect(created.testIngestCommand).toContain('npx agentspend-ledger test-ingest');

    // Immediately ingest OTLP payload with the newly provisioned token
    const ingest = await app.request('/v1/metrics', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${created.ingestToken}`,
      },
      body: JSON.stringify(
        buildSyntheticOtlpPayload({
          userEmail: 'alice@startup-alpha.io',
          model: 'claude-sonnet-4-6',
          project: 'api',
          costUsd: 12.75,
          now: NOW,
        }),
      ),
    });
    expect(ingest.status).toBe(200);

    // Share CSV reflects newly registered team
    const csv = await app.request(`/t/${created.shareToken}/summary.csv`);
    expect(csv.status).toBe(200);
    expect(await csv.text()).toContain('Startup Alpha');

    db.close();
  });
});
