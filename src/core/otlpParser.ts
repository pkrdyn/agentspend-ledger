import { hashEmailToDevKey } from './crypto.js';
import type { HourlyUsageDelta, ToolName, WatermarkRecord } from './types.js';

export interface OtlpAnyValue {
  stringValue?: string;
  intValue?: string | number;
  doubleValue?: number;
  boolValue?: boolean;
}

export interface OtlpKeyValue {
  key: string;
  value?: OtlpAnyValue;
}

export interface OtlpNumberDataPoint {
  attributes?: OtlpKeyValue[];
  startTimeUnixNano?: string | number;
  timeUnixNano?: string | number;
  asDouble?: number;
  asInt?: string | number;
}

export interface OtlpHistogramDataPoint {
  attributes?: OtlpKeyValue[];
  startTimeUnixNano?: string | number;
  timeUnixNano?: string | number;
  count?: string | number;
  sum?: number;
}

export interface OtlpSum {
  dataPoints?: OtlpNumberDataPoint[];
  aggregationTemporality?: number | string;
  isMonotonic?: boolean;
}

export interface OtlpGauge {
  dataPoints?: OtlpNumberDataPoint[];
}

export interface OtlpHistogram {
  dataPoints?: OtlpHistogramDataPoint[];
  aggregationTemporality?: number | string;
}

export interface OtlpMetric {
  name: string;
  description?: string;
  unit?: string;
  sum?: OtlpSum;
  gauge?: OtlpGauge;
  histogram?: OtlpHistogram;
}

export interface OtlpScopeMetrics {
  scope?: {
    name?: string;
    version?: string;
    attributes?: OtlpKeyValue[];
  };
  metrics?: OtlpMetric[];
}

export interface OtlpResourceMetrics {
  resource?: {
    attributes?: OtlpKeyValue[];
  };
  scopeMetrics?: OtlpScopeMetrics[];
}

export interface OtlpExportMetricsRequest {
  resourceMetrics?: OtlpResourceMetrics[];
}

export interface WatermarkStore {
  get(seriesKey: string): Promise<WatermarkRecord | null>;
  set(record: WatermarkRecord): Promise<void>;
}

export class InMemoryWatermarkStore implements WatermarkStore {
  private readonly store = new Map<string, WatermarkRecord>();

  async get(seriesKey: string): Promise<WatermarkRecord | null> {
    return this.store.get(seriesKey) ?? null;
  }

  async set(record: WatermarkRecord): Promise<void> {
    this.store.set(record.seriesKey, record);
  }
}

export interface ParseOtlpOptions {
  teamId: string;
  hashEmails: boolean;
  watermarks?: WatermarkStore;
  now?: Date;
}

export interface ParseOtlpResult {
  deltas: HourlyUsageDelta[];
  processedDataPoints: number;
  ignoredMetrics: number;
  resetDetections: number;
}

type MetricKind =
  | 'cost'
  | 'tokens_by_attr'
  | 'input_tokens'
  | 'output_tokens'
  | 'cache_read_tokens'
  | 'cache_write_tokens';

function extractAttrValue(val?: OtlpAnyValue): string | undefined {
  if (!val) return undefined;
  if (typeof val.stringValue === 'string') return val.stringValue;
  if (val.intValue !== undefined) return String(val.intValue);
  if (typeof val.doubleValue === 'number') return String(val.doubleValue);
  if (typeof val.boolValue === 'boolean') return String(val.boolValue);
  return undefined;
}

function attributesToMap(attrs?: OtlpKeyValue[]): Record<string, string> {
  const result: Record<string, string> = {};
  if (!attrs) return result;
  for (const kv of attrs) {
    if (!kv || typeof kv.key !== 'string') continue;
    const v = extractAttrValue(kv.value);
    if (v !== undefined) {
      result[kv.key] = v;
    }
  }
  return result;
}

function classifyMetric(metricName: string): MetricKind | null {
  const name = metricName.trim().toLowerCase();
  if (
    name === 'claude_code.cost.usage' ||
    name === 'gen_ai.usage.cost' ||
    name === 'gen_ai.client.cost' ||
    name === 'llm.usage.cost'
  ) {
    return 'cost';
  }
  if (name === 'claude_code.token.usage' || name === 'gen_ai.client.token.usage') {
    return 'tokens_by_attr';
  }
  if (name === 'gen_ai.usage.input_tokens') return 'input_tokens';
  if (name === 'gen_ai.usage.output_tokens') return 'output_tokens';
  if (name === 'gen_ai.usage.cache_read_tokens') return 'cache_read_tokens';
  if (name === 'gen_ai.usage.cache_creation_tokens' || name === 'gen_ai.usage.cache_write_tokens') {
    return 'cache_write_tokens';
  }
  return null;
}

function resolveTokenBucket(
  kind: MetricKind,
  attrs: Record<string, string>,
): 'input' | 'output' | 'cacheRead' | 'cacheWrite' | null {
  if (kind === 'input_tokens') return 'input';
  if (kind === 'output_tokens') return 'output';
  if (kind === 'cache_read_tokens') return 'cacheRead';
  if (kind === 'cache_write_tokens') return 'cacheWrite';
  if (kind !== 'tokens_by_attr') return null;

  const rawType = (attrs['type'] ?? attrs['gen_ai.token.type'] ?? attrs['token.type'] ?? '')
    .trim()
    .toLowerCase();
  if (rawType === 'input' || rawType === 'prompt') return 'input';
  if (rawType === 'output' || rawType === 'completion') return 'output';
  if (rawType === 'cacheread' || rawType === 'cache_read' || rawType === 'cached_input') {
    return 'cacheRead';
  }
  if (
    rawType === 'cachecreation' ||
    rawType === 'cache_creation' ||
    rawType === 'cachewrite' ||
    rawType === 'cache_write'
  ) {
    return 'cacheWrite';
  }
  return null;
}

function detectTool(
  metricName: string,
  scopeName: string | undefined,
  attrs: Record<string, string>,
): ToolName {
  const hints = [
    attrs['tool'],
    attrs['agent.tool'],
    attrs['gen_ai.system'],
    attrs['gen_ai.provider.name'],
    attrs['service.name'],
    scopeName,
    metricName,
  ]
    .filter((v): v is string => typeof v === 'string' && v.length > 0)
    .map((v) => v.toLowerCase());

  for (const h of hints) {
    if (h.includes('claude_code') || h.includes('claude-code') || h.includes('claude') || h.includes('anthropic')) {
      return 'claude-code';
    }
    if (h.includes('copilot') || h.includes('github')) {
      return 'copilot';
    }
    if (h.includes('codex') || h.includes('openai')) {
      return 'codex';
    }
    if (h.includes('gemini') || h.includes('google')) {
      return 'gemini-cli';
    }
  }
  return 'unknown';
}

function extractRawUser(attrs: Record<string, string>): string {
  const candidate =
    attrs['user.email'] ??
    attrs['developer.email'] ??
    attrs['enduser.id'] ??
    attrs['user.id'] ??
    attrs['user'] ??
    'anonymous';
  const trimmed = candidate.trim();
  return trimmed.length > 0 ? trimmed : 'anonymous';
}

function extractModel(attrs: Record<string, string>): string {
  const candidate =
    attrs['model'] ??
    attrs['gen_ai.request.model'] ??
    attrs['gen_ai.response.model'] ??
    attrs['llm.model'] ??
    'unknown';
  const trimmed = candidate.trim();
  return trimmed.length > 0 ? trimmed : 'unknown';
}

function extractProject(attrs: Record<string, string>): string {
  const candidate =
    attrs['project'] ??
    attrs['project.name'] ??
    attrs['repo'] ??
    attrs['repository'] ??
    attrs['git.repo'] ??
    attrs['service.namespace'] ??
    attrs['service.name'] ??
    'default';
  const trimmed = candidate.trim();
  return trimmed.length > 0 ? trimmed : 'default';
}

export function parseUnixNanoToDate(raw: string | number | undefined, fallback: Date): Date {
  if (raw === undefined || raw === null || raw === '') {
    return fallback;
  }
  try {
    const str = typeof raw === 'number' ? Math.trunc(raw).toString() : raw.trim();
    if (!/^\d+$/.test(str)) {
      return fallback;
    }
    const ns = BigInt(str);
    if (ns <= 0n) return fallback;
    // Detect whether input is nanoseconds (>= 1e16), milliseconds (>= 1e12), or seconds
    let ms: number;
    if (ns >= 10_000_000_000_000_000n) {
      ms = Number(ns / 1_000_000n);
    } else if (ns >= 1_000_000_000_000n) {
      ms = Number(ns);
    } else {
      ms = Number(ns * 1_000n);
    }
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? fallback : d;
  } catch {
    return fallback;
  }
}

export function floorToUtcHourIso(date: Date): string {
  const floored = new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      date.getUTCHours(),
      0,
      0,
      0,
    ),
  );
  return floored.toISOString().replace('.000Z', 'Z');
}

function isCumulativeTemporality(temporality: number | string | undefined): boolean {
  if (temporality === 2) return true;
  if (typeof temporality === 'string') {
    const upper = temporality.toUpperCase();
    return upper === '2' || upper === 'AGGREGATION_TEMPORALITY_CUMULATIVE' || upper === 'CUMULATIVE';
  }
  return false;
}

function parseNumericValue(dp: OtlpNumberDataPoint): number | null {
  if (typeof dp.asDouble === 'number' && Number.isFinite(dp.asDouble)) {
    return dp.asDouble;
  }
  if (dp.asInt !== undefined) {
    const n = typeof dp.asInt === 'number' ? dp.asInt : Number(dp.asInt);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Parses an OTLP http/json ExportMetricsServiceRequest into coalesced hourly usage deltas.
 * Supports Claude Code and OpenTelemetry GenAI conventions, delta & cumulative temporality
 * with process-restart reset detection, and optional SHA-256 email hashing before storage.
 */
export async function parseOtlpMetrics(
  payload: OtlpExportMetricsRequest,
  options: ParseOtlpOptions,
): Promise<ParseOtlpResult> {
  const now = options.now ?? new Date();
  const watermarks = options.watermarks ?? new InMemoryWatermarkStore();
  const coalesced = new Map<string, HourlyUsageDelta>();
  const emailHashCache = new Map<string, string>();

  let processedDataPoints = 0;
  let ignoredMetrics = 0;
  let resetDetections = 0;

  async function resolveUser(rawUser: string): Promise<{ userKey: string; displayLabel: string }> {
    if (!options.hashEmails || rawUser === 'anonymous') {
      return { userKey: rawUser, displayLabel: rawUser };
    }
    const normalized = rawUser.trim().toLowerCase();
    // Hash email addresses (or any non-dev_ identifier when hashEmails is enabled)
    let hashed = emailHashCache.get(normalized);
    if (!hashed) {
      hashed = await hashEmailToDevKey(normalized);
      emailHashCache.set(normalized, hashed);
    }
    return { userKey: hashed, displayLabel: hashed };
  }

  const resourceMetrics = Array.isArray(payload?.resourceMetrics) ? payload.resourceMetrics : [];

  for (const rm of resourceMetrics) {
    const resourceAttrs = attributesToMap(rm.resource?.attributes);
    const scopeMetrics = Array.isArray(rm.scopeMetrics) ? rm.scopeMetrics : [];

    for (const sm of scopeMetrics) {
      const scopeAttrs = attributesToMap(sm.scope?.attributes);
      const scopeName = sm.scope?.name;
      const metrics = Array.isArray(sm.metrics) ? sm.metrics : [];

      for (const metric of metrics) {
        if (!metric || typeof metric.name !== 'string') continue;
        const kind = classifyMetric(metric.name);
        if (!kind) {
          ignoredMetrics++;
          continue;
        }

        const extractedPoints: Array<{
          attrs: Record<string, string>;
          value: number;
          cumulative: boolean;
          startTimeUnixNano: string | null;
          timeUnixNano?: string | number;
        }> = [];

        if (metric.sum && Array.isArray(metric.sum.dataPoints)) {
          const cumulative = isCumulativeTemporality(metric.sum.aggregationTemporality);
          for (const dp of metric.sum.dataPoints) {
            const val = parseNumericValue(dp);
            if (val === null) continue;
            extractedPoints.push({
              attrs: { ...resourceAttrs, ...scopeAttrs, ...attributesToMap(dp.attributes) },
              value: val,
              cumulative,
              startTimeUnixNano:
                dp.startTimeUnixNano !== undefined ? String(dp.startTimeUnixNano) : null,
              timeUnixNano: dp.timeUnixNano,
            });
          }
        } else if (metric.gauge && Array.isArray(metric.gauge.dataPoints)) {
          for (const dp of metric.gauge.dataPoints) {
            const val = parseNumericValue(dp);
            if (val === null) continue;
            extractedPoints.push({
              attrs: { ...resourceAttrs, ...scopeAttrs, ...attributesToMap(dp.attributes) },
              value: val,
              cumulative: false,
              startTimeUnixNano:
                dp.startTimeUnixNano !== undefined ? String(dp.startTimeUnixNano) : null,
              timeUnixNano: dp.timeUnixNano,
            });
          }
        } else if (metric.histogram && Array.isArray(metric.histogram.dataPoints)) {
          const cumulative = isCumulativeTemporality(metric.histogram.aggregationTemporality);
          for (const dp of metric.histogram.dataPoints) {
            if (typeof dp.sum !== 'number' || !Number.isFinite(dp.sum)) continue;
            extractedPoints.push({
              attrs: { ...resourceAttrs, ...scopeAttrs, ...attributesToMap(dp.attributes) },
              value: dp.sum,
              cumulative,
              startTimeUnixNano:
                dp.startTimeUnixNano !== undefined ? String(dp.startTimeUnixNano) : null,
              timeUnixNano: dp.timeUnixNano,
            });
          }
        }

        for (const pt of extractedPoints) {
          const tokenBucket = kind === 'cost' ? null : resolveTokenBucket(kind, pt.attrs);
          if (kind !== 'cost' && !tokenBucket) {
            continue;
          }

          const tool = detectTool(metric.name, scopeName, pt.attrs);
          const rawUser = extractRawUser(pt.attrs);
          const { userKey, displayLabel } = await resolveUser(rawUser);
          const model = extractModel(pt.attrs);
          const project = extractProject(pt.attrs);
          const observedDate = parseUnixNanoToDate(pt.timeUnixNano, now);
          const observedAt = observedDate.toISOString();
          const bucketHour = floorToUtcHourIso(observedDate);

          let deltaValue = pt.value;

          if (pt.cumulative) {
            const seriesKey = [
              metric.name.toLowerCase(),
              tokenBucket ?? 'cost',
              userKey,
              tool,
              model,
              project,
            ].join('|');

            const prev = await watermarks.get(seriesKey);
            if (!prev) {
              deltaValue = pt.value;
            } else {
              const startChanged =
                pt.startTimeUnixNano !== null &&
                prev.startTimeUnixNano !== null &&
                pt.startTimeUnixNano !== prev.startTimeUnixNano;
              if (startChanged || pt.value < prev.lastValue) {
                resetDetections++;
                deltaValue = pt.value;
              } else {
                deltaValue = pt.value - prev.lastValue;
              }
            }

            await watermarks.set({
              teamId: options.teamId,
              seriesKey,
              lastValue: pt.value,
              startTimeUnixNano: pt.startTimeUnixNano,
              updatedAt: observedAt,
            });
          }

          if (deltaValue <= 0) {
            processedDataPoints++;
            continue;
          }

          const coalesceKey = [bucketHour, userKey, tool, model, project].join('\u0000');
          let entry = coalesced.get(coalesceKey);
          if (!entry) {
            entry = {
              bucketHour,
              userKey,
              displayLabel,
              tool,
              model,
              project,
              costUsd: 0,
              inputTokens: 0,
              outputTokens: 0,
              cacheReadTokens: 0,
              cacheWriteTokens: 0,
              eventCount: 0,
              observedAt,
            };
            coalesced.set(coalesceKey, entry);
          }

          if (observedAt > entry.observedAt) {
            entry.observedAt = observedAt;
          }

          if (kind === 'cost') {
            entry.costUsd = roundUsd(entry.costUsd + deltaValue);
          } else if (tokenBucket === 'input') {
            entry.inputTokens += Math.round(deltaValue);
          } else if (tokenBucket === 'output') {
            entry.outputTokens += Math.round(deltaValue);
          } else if (tokenBucket === 'cacheRead') {
            entry.cacheReadTokens += Math.round(deltaValue);
          } else if (tokenBucket === 'cacheWrite') {
            entry.cacheWriteTokens += Math.round(deltaValue);
          }

          entry.eventCount += 1;
          processedDataPoints++;
        }
      }
    }
  }

  return {
    deltas: Array.from(coalesced.values()),
    processedDataPoints,
    ignoredMetrics,
    resetDetections,
  };
}

function roundUsd(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}
