import { base64ToBytes, hmacSha256Base64, timingSafeEqualStrings } from './crypto.js';
import {
  PLAN_ENTITLEMENTS,
  type BillingProvider,
  type PlanTier,
} from './types.js';

export interface StandardWebhookHeaders {
  webhookId: string;
  webhookTimestamp: string;
  webhookSignature: string;
}

export interface VerifyStandardWebhookOptions {
  secret: string;
  headers: StandardWebhookHeaders;
  rawBody: string;
  nowSec?: number;
  toleranceSeconds?: number;
}

export interface VerifyStandardWebhookResult {
  valid: boolean;
  reason?: string;
}

export interface BillingEntitlementUpdate {
  provider: BillingProvider;
  webhookId: string;
  eventType: string;
  teamId: string | null;
  billingCustomerId: string | null;
  plan: PlanTier;
  seatLimit: number;
  retentionDays: number;
  graceUntil: string | null;
}

export interface BillingWebhookStore {
  hasProcessedWebhook(webhookId: string): Promise<boolean>;
  recordProcessedWebhook(
    webhookId: string,
    provider: BillingProvider,
    eventType: string,
    processedAt: string,
  ): Promise<void>;
  applyBillingEntitlement(update: BillingEntitlementUpdate): Promise<boolean>;
  recordWebhookDeadLetter(entry: {
    id: string;
    provider: BillingProvider;
    webhookId: string | null;
    payload: string;
    errorMessage: string;
    createdAt: string;
  }): Promise<void>;
}

export interface ProcessBillingWebhookResult {
  status: 'processed' | 'duplicate' | 'invalid_signature' | 'dead_lettered';
  httpStatus: number;
  webhookId?: string;
  eventType?: string;
  update?: BillingEntitlementUpdate;
  error?: string;
}

const encoder = new TextEncoder();

export function decodeWebhookSecret(secret: string): Uint8Array {
  const trimmed = secret.trim();
  if (trimmed.startsWith('whsec_')) {
    return base64ToBytes(trimmed.slice('whsec_'.length));
  }
  return encoder.encode(trimmed);
}

/**
 * Generates a Standard Webhooks `v1,<base64>` HMAC-SHA256 signature over
 * `${webhookId}.${webhookTimestamp}.${rawBody}`.
 */
export async function signStandardWebhook(
  secret: string,
  webhookId: string,
  webhookTimestamp: string | number,
  rawBody: string,
): Promise<string> {
  const keyBytes = decodeWebhookSecret(secret);
  const signedPayload = `${webhookId}.${String(webhookTimestamp)}.${rawBody}`;
  const sigB64 = await hmacSha256Base64(keyBytes, signedPayload);
  return `v1,${sigB64}`;
}

/**
 * Verifies Standard Webhooks headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`)
 * used by both Dodo Payments and Polar.sh, enforcing constant-time signature matching and a
 * ±5 minute (300s) replay window.
 */
export async function verifyStandardWebhook(
  options: VerifyStandardWebhookOptions,
): Promise<VerifyStandardWebhookResult> {
  const { secret, headers, rawBody } = options;
  const tolerance = options.toleranceSeconds ?? 300;
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);

  if (!secret || !secret.trim()) {
    return { valid: false, reason: 'Webhook secret is not configured' };
  }
  if (!headers.webhookId || !headers.webhookTimestamp || !headers.webhookSignature) {
    return { valid: false, reason: 'Missing required Standard Webhooks headers' };
  }

  const tsSec = Number(headers.webhookTimestamp);
  if (!Number.isFinite(tsSec) || !Number.isInteger(tsSec)) {
    return { valid: false, reason: 'Invalid webhook-timestamp header' };
  }
  if (Math.abs(nowSec - tsSec) > tolerance) {
    return { valid: false, reason: 'Webhook timestamp outside ±5 minute replay window' };
  }

  let expectedSig: string;
  try {
    expectedSig = await signStandardWebhook(secret, headers.webhookId, headers.webhookTimestamp, rawBody);
  } catch {
    return { valid: false, reason: 'Invalid webhook secret encoding' };
  }

  // Standard Webhooks allows multiple space-delimited versioned signatures for secret rotation
  const candidates = headers.webhookSignature
    .trim()
    .split(/\s+/)
    .filter((token) => token.startsWith('v1,'));

  if (candidates.length === 0) {
    return { valid: false, reason: 'No v1 signature present in webhook-signature header' };
  }

  for (const candidate of candidates) {
    if (timingSafeEqualStrings(candidate, expectedSig)) {
      return { valid: true };
    }
  }

  return { valid: false, reason: 'Webhook HMAC signature mismatch' };
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return val !== null && typeof val === 'object' && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function readString(obj: Record<string, unknown> | null, key: string): string | null {
  if (!obj) return null;
  const v = obj[key];
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
}

function inferPlanTier(...candidates: Array<string | null | undefined>): PlanTier {
  for (const raw of candidates) {
    if (!raw) continue;
    const lower = raw.toLowerCase();
    if (lower.includes('scale') || lower.includes('50')) return 'scale';
    if (lower.includes('team') || lower.includes('15') || lower.includes('pro')) return 'team';
    if (lower.includes('free')) return 'free';
  }
  return 'team';
}

function addDaysIso(now: Date, days: number): string {
  return new Date(now.getTime() + days * 86_400_000).toISOString();
}

export function normalizeDodoWebhook(
  webhookId: string,
  payload: unknown,
  now: Date = new Date(),
): BillingEntitlementUpdate {
  const root = asRecord(payload);
  if (!root) {
    throw new Error('Dodo webhook payload must be a JSON object');
  }

  const eventType = readString(root, 'type') ?? readString(root, 'event_type');
  if (!eventType) {
    throw new Error('Dodo webhook missing event type');
  }

  const data = asRecord(root['data']) ?? root;
  const metadata = asRecord(data['metadata']) ?? asRecord(root['metadata']);
  const customer = asRecord(data['customer']);

  const teamId =
    readString(metadata, 'team_id') ??
    readString(metadata, 'teamId') ??
    readString(data, 'team_id');
  const billingCustomerId =
    readString(customer, 'customer_id') ??
    readString(customer, 'id') ??
    readString(data, 'customer_id');

  if (!teamId && !billingCustomerId) {
    throw new Error('Dodo webhook missing both metadata.team_id and customer_id');
  }

  const planHint = inferPlanTier(
    readString(metadata, 'plan'),
    readString(data, 'product_name'),
    readString(data, 'product_id'),
  );

  switch (eventType) {
    case 'subscription.active':
    case 'subscription.renewed': {
      const ent = PLAN_ENTITLEMENTS[planHint];
      return {
        provider: 'dodo',
        webhookId,
        eventType,
        teamId,
        billingCustomerId,
        plan: ent.plan,
        seatLimit: ent.seatLimit,
        retentionDays: ent.retentionDays,
        graceUntil: null,
      };
    }
    case 'subscription.on_hold': {
      const ent = PLAN_ENTITLEMENTS[planHint];
      return {
        provider: 'dodo',
        webhookId,
        eventType,
        teamId,
        billingCustomerId,
        plan: ent.plan,
        seatLimit: ent.seatLimit,
        retentionDays: ent.retentionDays,
        graceUntil: readString(data, 'grace_until') ?? addDaysIso(now, 7),
      };
    }
    case 'subscription.cancelled': {
      const ent = PLAN_ENTITLEMENTS[planHint];
      const graceUntil =
        readString(data, 'next_billing_date') ??
        readString(data, 'expires_at') ??
        readString(data, 'current_period_end') ??
        addDaysIso(now, 7);
      return {
        provider: 'dodo',
        webhookId,
        eventType,
        teamId,
        billingCustomerId,
        plan: ent.plan,
        seatLimit: ent.seatLimit,
        retentionDays: ent.retentionDays,
        graceUntil,
      };
    }
    case 'subscription.expired': {
      const free = PLAN_ENTITLEMENTS.free;
      return {
        provider: 'dodo',
        webhookId,
        eventType,
        teamId,
        billingCustomerId,
        plan: free.plan,
        seatLimit: free.seatLimit,
        retentionDays: free.retentionDays,
        graceUntil: null,
      };
    }
    default:
      throw new Error(`Unsupported Dodo webhook event type: ${eventType}`);
  }
}

export function normalizePolarWebhook(
  webhookId: string,
  payload: unknown,
  now: Date = new Date(),
): BillingEntitlementUpdate {
  const root = asRecord(payload);
  if (!root) {
    throw new Error('Polar webhook payload must be a JSON object');
  }

  const eventType = readString(root, 'type');
  if (!eventType) {
    throw new Error('Polar webhook missing event type');
  }

  const data = asRecord(root['data']) ?? root;
  const metadata = asRecord(data['metadata']) ?? asRecord(root['metadata']);
  const product = asRecord(data['product']);
  const productMetadata = asRecord(product?.['metadata']);
  const customer = asRecord(data['customer']);

  const teamId =
    readString(metadata, 'team_id') ??
    readString(metadata, 'teamId') ??
    readString(data, 'external_id') ??
    readString(customer, 'external_id');
  const billingCustomerId =
    readString(data, 'customer_id') ??
    readString(customer, 'id') ??
    (eventType === 'customer.state_changed' ? readString(data, 'id') : null);

  if (!teamId && !billingCustomerId) {
    throw new Error('Polar webhook missing both metadata.team_id/external_id and customer_id');
  }

  const planHint = inferPlanTier(
    readString(metadata, 'plan'),
    readString(productMetadata, 'plan'),
    readString(product, 'name'),
    readString(data, 'product_id'),
  );

  switch (eventType) {
    case 'subscription.active': {
      const ent = PLAN_ENTITLEMENTS[planHint];
      return {
        provider: 'polar',
        webhookId,
        eventType,
        teamId,
        billingCustomerId,
        plan: ent.plan,
        seatLimit: ent.seatLimit,
        retentionDays: ent.retentionDays,
        graceUntil: null,
      };
    }
    case 'customer.state_changed': {
      const activeSubs = Array.isArray(data['active_subscriptions'])
        ? data['active_subscriptions']
        : [];
      if (activeSubs.length > 0) {
        const firstSub = asRecord(activeSubs[0]);
        const subMeta = asRecord(firstSub?.['metadata']);
        const subProduct = asRecord(firstSub?.['product']);
        const resolved = inferPlanTier(
          readString(subMeta, 'plan'),
          readString(subProduct, 'name'),
          readString(firstSub, 'product_id'),
          readString(metadata, 'plan'),
        );
        const ent = PLAN_ENTITLEMENTS[resolved];
        return {
          provider: 'polar',
          webhookId,
          eventType,
          teamId,
          billingCustomerId,
          plan: ent.plan,
          seatLimit: ent.seatLimit,
          retentionDays: ent.retentionDays,
          graceUntil: null,
        };
      }
      const free = PLAN_ENTITLEMENTS.free;
      return {
        provider: 'polar',
        webhookId,
        eventType,
        teamId,
        billingCustomerId,
        plan: free.plan,
        seatLimit: free.seatLimit,
        retentionDays: free.retentionDays,
        graceUntil: null,
      };
    }
    case 'subscription.canceled': {
      const ent = PLAN_ENTITLEMENTS[planHint];
      const graceUntil =
        readString(data, 'current_period_end') ??
        readString(data, 'ends_at') ??
        addDaysIso(now, 7);
      return {
        provider: 'polar',
        webhookId,
        eventType,
        teamId,
        billingCustomerId,
        plan: ent.plan,
        seatLimit: ent.seatLimit,
        retentionDays: ent.retentionDays,
        graceUntil,
      };
    }
    case 'subscription.revoked': {
      const free = PLAN_ENTITLEMENTS.free;
      return {
        provider: 'polar',
        webhookId,
        eventType,
        teamId,
        billingCustomerId,
        plan: free.plan,
        seatLimit: free.seatLimit,
        retentionDays: free.retentionDays,
        graceUntil: null,
      };
    }
    default:
      throw new Error(`Unsupported Polar webhook event type: ${eventType}`);
  }
}

export function normalizeBillingWebhook(
  provider: BillingProvider,
  webhookId: string,
  payload: unknown,
  now: Date = new Date(),
): BillingEntitlementUpdate {
  return provider === 'dodo'
    ? normalizeDodoWebhook(webhookId, payload, now)
    : normalizePolarWebhook(webhookId, payload, now);
}

/**
 * Full billing webhook pipeline:
 * 1. Standard Webhooks HMAC + replay verification
 * 2. Idempotency check via `webhook_events`
 * 3. Provider normalization (Dodo Payments or Polar.sh)
 * 4. Atomic team entitlement update + idempotency recording
 * 5. Dead-letter capture on malformed/unmatched/failing events
 */
export async function processBillingWebhook(params: {
  provider: BillingProvider;
  secret: string;
  headers: StandardWebhookHeaders;
  rawBody: string;
  store: BillingWebhookStore;
  now?: Date;
  toleranceSeconds?: number;
}): Promise<ProcessBillingWebhookResult> {
  const now = params.now ?? new Date();
  const verification = await verifyStandardWebhook({
    secret: params.secret,
    headers: params.headers,
    rawBody: params.rawBody,
    nowSec: Math.floor(now.getTime() / 1000),
    toleranceSeconds: params.toleranceSeconds,
  });

  if (!verification.valid) {
    return {
      status: 'invalid_signature',
      httpStatus: 401,
      error: verification.reason,
    };
  }

  const webhookId = params.headers.webhookId;
  if (await params.store.hasProcessedWebhook(webhookId)) {
    return {
      status: 'duplicate',
      httpStatus: 200,
      webhookId,
    };
  }

  try {
    const parsed = JSON.parse(params.rawBody) as unknown;
    const update = normalizeBillingWebhook(params.provider, webhookId, parsed, now);
    const updated = await params.store.applyBillingEntitlement(update);
    if (!updated) {
      throw new Error(
        `No matching team found for team_id=${update.teamId ?? 'null'} customer_id=${update.billingCustomerId ?? 'null'}`,
      );
    }
    await params.store.recordProcessedWebhook(
      webhookId,
      params.provider,
      update.eventType,
      now.toISOString(),
    );
    return {
      status: 'processed',
      httpStatus: 200,
      webhookId,
      eventType: update.eventType,
      update,
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    await params.store.recordWebhookDeadLetter({
      id: crypto.randomUUID(),
      provider: params.provider,
      webhookId,
      payload: params.rawBody,
      errorMessage,
      createdAt: now.toISOString(),
    });
    return {
      status: 'dead_lettered',
      httpStatus: 422,
      webhookId,
      error: errorMessage,
    };
  }
}
