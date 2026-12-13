import { describe, expect, it } from 'vitest';
import {
  normalizeDodoWebhook,
  normalizePolarWebhook,
  processBillingWebhook,
  signStandardWebhook,
  verifyStandardWebhook,
} from '../src/core/billing.js';
import { sha256Hex } from '../src/core/crypto.js';
import { LedgerRepository } from '../src/store/repository.js';
import { SqliteD1Database } from '../src/store/sqliteD1.js';

const NOW = new Date('2026-12-13T12:00:00Z');
const NOW_SEC = Math.floor(NOW.getTime() / 1000);
const DODO_SECRET = 'whsec_dGVzdF9kb2RvX3NlY3JldF9rZXlfMzJfYnl0ZXM=';
const POLAR_SECRET = 'whsec_dGVzdF9wb2xhcl9zZWNyZXRfa2V5XzMyX2J5dGVz';

describe('billing (Standard Webhooks + Dodo Payments + Polar.sh)', () => {
  it('verifies valid Standard Webhooks HMAC signatures, supports rotated multi-signatures, and rejects tampered/replayed payloads', async () => {
    const rawBody = JSON.stringify({ type: 'subscription.active', data: { id: 'sub_1' } });
    const webhookId = 'msg_01';
    const ts = String(NOW_SEC);
    const sig = await signStandardWebhook(DODO_SECRET, webhookId, ts, rawBody);

    // Valid single signature
    const ok = await verifyStandardWebhook({
      secret: DODO_SECRET,
      headers: { webhookId, webhookTimestamp: ts, webhookSignature: sig },
      rawBody,
      nowSec: NOW_SEC,
    });
    expect(ok.valid).toBe(true);

    // Valid rotated signature header (`v1,old v1,current`)
    const rotated = await verifyStandardWebhook({
      secret: DODO_SECRET,
      headers: {
        webhookId,
        webhookTimestamp: ts,
        webhookSignature: `v1,aW52YWxpZHNpZw== ${sig}`,
      },
      rawBody,
      nowSec: NOW_SEC,
    });
    expect(rotated.valid).toBe(true);

    // Tampered payload rejected
    const tampered = await verifyStandardWebhook({
      secret: DODO_SECRET,
      headers: { webhookId, webhookTimestamp: ts, webhookSignature: sig },
      rawBody: `${rawBody} `,
      nowSec: NOW_SEC,
    });
    expect(tampered.valid).toBe(false);

    // Replay attack (6 minutes old -> outside ±5 minute window) rejected
    const staleTs = String(NOW_SEC - 360);
    const staleSig = await signStandardWebhook(DODO_SECRET, webhookId, staleTs, rawBody);
    const replayed = await verifyStandardWebhook({
      secret: DODO_SECRET,
      headers: { webhookId, webhookTimestamp: staleTs, webhookSignature: staleSig },
      rawBody,
      nowSec: NOW_SEC,
    });
    expect(replayed.valid).toBe(false);
    expect(replayed.reason).toContain('replay');

    // Far-future timestamp (+6 minutes) rejected
    const futureTs = String(NOW_SEC + 360);
    const futureSig = await signStandardWebhook(DODO_SECRET, webhookId, futureTs, rawBody);
    const future = await verifyStandardWebhook({
      secret: DODO_SECRET,
      headers: { webhookId, webhookTimestamp: futureTs, webhookSignature: futureSig },
      rawBody,
      nowSec: NOW_SEC,
    });
    expect(future.valid).toBe(false);
  });

  it('normalizes Dodo Payments subscription lifecycle events', () => {
    const active = normalizeDodoWebhook(
      'wh_d1',
      {
        type: 'subscription.active',
        data: {
          customer: { customer_id: 'cus_dodo_1' },
          metadata: { team_id: 'team_1', plan: 'scale' },
        },
      },
      NOW,
    );
    expect(active.plan).toBe('scale');
    expect(active.seatLimit).toBe(50);
    expect(active.retentionDays).toBe(365);
    expect(active.graceUntil).toBeNull();

    const onHold = normalizeDodoWebhook(
      'wh_d2',
      {
        type: 'subscription.on_hold',
        data: { customer_id: 'cus_dodo_1', metadata: { team_id: 'team_1', plan: 'team' } },
      },
      NOW,
    );
    expect(onHold.plan).toBe('team');
    expect(onHold.graceUntil).toBe('2026-12-20T12:00:00.000Z');

    const expired = normalizeDodoWebhook(
      'wh_d3',
      {
        type: 'subscription.expired',
        data: { customer_id: 'cus_dodo_1', metadata: { team_id: 'team_1' } },
      },
      NOW,
    );
    expect(expired.plan).toBe('free');
    expect(expired.seatLimit).toBe(3);
    expect(expired.retentionDays).toBe(30);
  });

  it('normalizes Polar.sh customer.state_changed and subscription lifecycle events', () => {
    const stateActive = normalizePolarWebhook(
      'wh_p1',
      {
        type: 'customer.state_changed',
        data: {
          id: 'cus_polar_1',
          external_id: 'team_1',
          active_subscriptions: [
            { product: { name: 'AgentSpend Team Plan' } },
          ],
        },
      },
      NOW,
    );
    expect(stateActive.plan).toBe('team');
    expect(stateActive.seatLimit).toBe(15);
    expect(stateActive.retentionDays).toBe(180);

    const stateEmpty = normalizePolarWebhook(
      'wh_p2',
      {
        type: 'customer.state_changed',
        data: {
          id: 'cus_polar_1',
          external_id: 'team_1',
          active_subscriptions: [],
        },
      },
      NOW,
    );
    expect(stateEmpty.plan).toBe('free');
    expect(stateEmpty.seatLimit).toBe(3);

    const canceled = normalizePolarWebhook(
      'wh_p3',
      {
        type: 'subscription.canceled',
        data: {
          customer_id: 'cus_polar_1',
          metadata: { team_id: 'team_1', plan: 'scale' },
          current_period_end: '2026-12-31T23:59:59Z',
        },
      },
      NOW,
    );
    expect(canceled.plan).toBe('scale');
    expect(canceled.graceUntil).toBe('2026-12-31T23:59:59Z');

    const revoked = normalizePolarWebhook(
      'wh_p4',
      {
        type: 'subscription.revoked',
        data: { customer_id: 'cus_polar_1', metadata: { team_id: 'team_1' } },
      },
      NOW,
    );
    expect(revoked.plan).toBe('free');
    expect(revoked.seatLimit).toBe(3);
  });

  it('enforces idempotency on duplicate webhooks and records dead letters on failure', async () => {
    const db = new SqliteD1Database(':memory:');
    const repo = new LedgerRepository(db);
    await repo.createTeam({
      id: 'team_bill',
      name: 'Billing Test Co',
      plan: 'free',
      seatLimit: 3,
      retentionDays: 30,
      ingestTokenHash: await sha256Hex('tok_bill'),
      shareToken: 'share_bill',
      hashEmails: false,
      monthlyBudgetUsd: null,
      premiumSeatPriceUsd: 125,
      standardSeatPriceUsd: 25,
      slackWebhookUrl: null,
      discordWebhookUrl: null,
      billingProvider: null,
      billingCustomerId: null,
      graceUntil: null,
      createdAt: '2026-12-01T00:00:00Z',
    });

    const body = JSON.stringify({
      type: 'subscription.active',
      data: {
        customer: { customer_id: 'cus_dodo_99' },
        metadata: { team_id: 'team_bill', plan: 'team' },
      },
    });
    const ts = String(NOW_SEC);
    const sig = await signStandardWebhook(DODO_SECRET, 'wh_idem_1', ts, body);

    const first = await processBillingWebhook({
      provider: 'dodo',
      secret: DODO_SECRET,
      headers: { webhookId: 'wh_idem_1', webhookTimestamp: ts, webhookSignature: sig },
      rawBody: body,
      store: repo,
      now: NOW,
    });
    expect(first.status).toBe('processed');
    expect(first.httpStatus).toBe(200);

    const upgraded = await repo.getTeamById('team_bill');
    expect(upgraded?.plan).toBe('team');
    expect(upgraded?.seatLimit).toBe(15);
    expect(upgraded?.retentionDays).toBe(180);

    // Duplicate delivery -> idempotent no-op
    const dup = await processBillingWebhook({
      provider: 'dodo',
      secret: DODO_SECRET,
      headers: { webhookId: 'wh_idem_1', webhookTimestamp: ts, webhookSignature: sig },
      rawBody: body,
      store: repo,
      now: NOW,
    });
    expect(dup.status).toBe('duplicate');
    expect(dup.httpStatus).toBe(200);

    // Signed event referencing unknown team -> recorded in webhook_dead_letters
    const badBody = JSON.stringify({
      type: 'subscription.active',
      data: {
        customer_id: 'cus_unknown',
        metadata: { team_id: 'team_does_not_exist', plan: 'scale' },
      },
    });
    const badSig = await signStandardWebhook(POLAR_SECRET, 'wh_dlq_1', ts, badBody);
    const dlqRes = await processBillingWebhook({
      provider: 'polar',
      secret: POLAR_SECRET,
      headers: { webhookId: 'wh_dlq_1', webhookTimestamp: ts, webhookSignature: badSig },
      rawBody: badBody,
      store: repo,
      now: NOW,
    });
    expect(dlqRes.status).toBe('dead_lettered');
    expect(dlqRes.httpStatus).toBe(422);

    const dlqs = await repo.listWebhookDeadLetters();
    expect(dlqs).toHaveLength(1);
    expect(dlqs[0]!.webhookId).toBe('wh_dlq_1');
    expect(dlqs[0]!.provider).toBe('polar');
    expect(dlqs[0]!.errorMessage).toContain('No matching team');
    db.close();
  });
});
