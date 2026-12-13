import { describe, expect, it } from 'vitest';
import {
  InMemoryWatermarkStore,
  floorToUtcHourIso,
  parseOtlpMetrics,
  type OtlpExportMetricsRequest,
} from '../src/core/otlpParser.js';
import { hashEmailToDevKey } from '../src/core/crypto.js';

const BASE_TIME_NS = '1797164700000000000'; // 2026-12-13T12:25:00.000Z -> bucket 2026-12-13T12:00:00Z
const SAME_HOUR_LATER_NS = '1797166200000000000'; // 2026-12-13T12:50:00.000Z -> bucket 2026-12-13T12:00:00Z

describe('otlpParser', () => {
  it('parses Claude Code cost and token usage (input, output, cacheRead, cacheCreation) and coalesces within UTC hour', async () => {
    const payload: OtlpExportMetricsRequest = {
      resourceMetrics: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'claude-code' } },
              { key: 'project', value: { stringValue: 'payments-core' } },
            ],
          },
          scopeMetrics: [
            {
              scope: { name: 'com.anthropic.claude_code' },
              metrics: [
                {
                  name: 'claude_code.cost.usage',
                  sum: {
                    aggregationTemporality: 1,
                    dataPoints: [
                      {
                        attributes: [
                          { key: 'user.email', value: { stringValue: 'alice@acme.dev' } },
                          { key: 'model', value: { stringValue: 'claude-sonnet-4-6' } },
                        ],
                        timeUnixNano: BASE_TIME_NS,
                        asDouble: 1.25,
                      },
                      {
                        attributes: [
                          { key: 'user.email', value: { stringValue: 'alice@acme.dev' } },
                          { key: 'model', value: { stringValue: 'claude-sonnet-4-6' } },
                        ],
                        timeUnixNano: SAME_HOUR_LATER_NS,
                        asDouble: 0.75,
                      },
                    ],
                  },
                },
                {
                  name: 'claude_code.token.usage',
                  sum: {
                    aggregationTemporality: 'AGGREGATION_TEMPORALITY_DELTA',
                    dataPoints: [
                      {
                        attributes: [
                          { key: 'user.email', value: { stringValue: 'alice@acme.dev' } },
                          { key: 'model', value: { stringValue: 'claude-sonnet-4-6' } },
                          { key: 'type', value: { stringValue: 'input' } },
                        ],
                        timeUnixNano: BASE_TIME_NS,
                        asInt: '12000',
                      },
                      {
                        attributes: [
                          { key: 'user.email', value: { stringValue: 'alice@acme.dev' } },
                          { key: 'model', value: { stringValue: 'claude-sonnet-4-6' } },
                          { key: 'type', value: { stringValue: 'output' } },
                        ],
                        timeUnixNano: BASE_TIME_NS,
                        asInt: 3400,
                      },
                      {
                        attributes: [
                          { key: 'user.email', value: { stringValue: 'alice@acme.dev' } },
                          { key: 'model', value: { stringValue: 'claude-sonnet-4-6' } },
                          { key: 'type', value: { stringValue: 'cacheRead' } },
                        ],
                        timeUnixNano: BASE_TIME_NS,
                        asInt: '55000',
                      },
                      {
                        attributes: [
                          { key: 'user.email', value: { stringValue: 'alice@acme.dev' } },
                          { key: 'model', value: { stringValue: 'claude-sonnet-4-6' } },
                          { key: 'type', value: { stringValue: 'cacheCreation' } },
                        ],
                        timeUnixNano: BASE_TIME_NS,
                        asInt: '8000',
                      },
                    ],
                  },
                },
                {
                  name: 'unrelated.cpu.metric',
                  gauge: { dataPoints: [{ asDouble: 0.5 }] },
                },
              ],
            },
          ],
        },
      ],
    };

    const result = await parseOtlpMetrics(payload, {
      teamId: 'team_1',
      hashEmails: false,
    });

    expect(result.ignoredMetrics).toBe(1);
    expect(result.processedDataPoints).toBe(6);
    expect(result.deltas).toHaveLength(1);
    const d = result.deltas[0]!;
    expect(d.bucketHour).toBe('2026-12-13T12:00:00Z');
    expect(d.userKey).toBe('alice@acme.dev');
    expect(d.tool).toBe('claude-code');
    expect(d.model).toBe('claude-sonnet-4-6');
    expect(d.project).toBe('payments-core');
    expect(d.costUsd).toBe(2.0);
    expect(d.inputTokens).toBe(12000);
    expect(d.outputTokens).toBe(3400);
    expect(d.cacheReadTokens).toBe(55000);
    expect(d.cacheWriteTokens).toBe(8000);
    expect(d.eventCount).toBe(6);
  });

  it('parses GenAI OTel conventions across Copilot, Codex CLI, and Gemini CLI (including histogram sum)', async () => {
    const payload: OtlpExportMetricsRequest = {
      resourceMetrics: [
        {
          resource: {
            attributes: [
              { key: 'service.name', value: { stringValue: 'codex-cli' } },
              { key: 'repo', value: { stringValue: 'infra-terraform' } },
            ],
          },
          scopeMetrics: [
            {
              metrics: [
                {
                  name: 'gen_ai.usage.cost',
                  sum: {
                    aggregationTemporality: 1,
                    dataPoints: [
                      {
                        attributes: [
                          { key: 'user.id', value: { stringValue: 'bob@acme.dev' } },
                          { key: 'gen_ai.request.model', value: { stringValue: 'gpt-5.3-codex' } },
                        ],
                        timeUnixNano: BASE_TIME_NS,
                        asDouble: 0.88,
                      },
                    ],
                  },
                },
                {
                  name: 'gen_ai.client.token.usage',
                  histogram: {
                    aggregationTemporality: 1,
                    dataPoints: [
                      {
                        attributes: [
                          { key: 'user.id', value: { stringValue: 'bob@acme.dev' } },
                          { key: 'gen_ai.request.model', value: { stringValue: 'gpt-5.3-codex' } },
                          { key: 'gen_ai.token.type', value: { stringValue: 'input' } },
                        ],
                        timeUnixNano: BASE_TIME_NS,
                        sum: 18500,
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          resource: {
            attributes: [{ key: 'service.name', value: { stringValue: 'gemini-cli' } }],
          },
          scopeMetrics: [
            {
              metrics: [
                {
                  name: 'gen_ai.usage.cost',
                  sum: {
                    aggregationTemporality: 1,
                    dataPoints: [
                      {
                        attributes: [
                          { key: 'user.email', value: { stringValue: 'maya@acme.dev' } },
                          { key: 'gen_ai.request.model', value: { stringValue: 'gemini-2.5-pro' } },
                        ],
                        timeUnixNano: BASE_TIME_NS,
                        asDouble: 0.42,
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
        {
          resource: {
            attributes: [{ key: 'service.name', value: { stringValue: 'github-copilot' } }],
          },
          scopeMetrics: [
            {
              metrics: [
                {
                  name: 'gen_ai.usage.cost',
                  sum: {
                    aggregationTemporality: 1,
                    dataPoints: [
                      {
                        attributes: [
                          { key: 'user.email', value: { stringValue: 'sam@acme.dev' } },
                          { key: 'gen_ai.request.model', value: { stringValue: 'claude-sonnet-4-6' } },
                        ],
                        timeUnixNano: BASE_TIME_NS,
                        asDouble: 0.31,
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
    };

    const result = await parseOtlpMetrics(payload, { teamId: 'team_1', hashEmails: false });
    expect(result.deltas).toHaveLength(3);

    const codex = result.deltas.find((d) => d.tool === 'codex')!;
    expect(codex.model).toBe('gpt-5.3-codex');
    expect(codex.project).toBe('infra-terraform');
    expect(codex.costUsd).toBe(0.88);
    expect(codex.inputTokens).toBe(18500);

    const gemini = result.deltas.find((d) => d.tool === 'gemini-cli')!;
    expect(gemini.model).toBe('gemini-2.5-pro');
    expect(gemini.project).toBe('gemini-cli');
    expect(gemini.costUsd).toBe(0.42);

    const copilot = result.deltas.find((d) => d.tool === 'copilot')!;
    expect(copilot.costUsd).toBe(0.31);
  });

  it('computes accurate deltas for cumulative counters and detects process restarts', async () => {
    const watermarks = new InMemoryWatermarkStore();

    const makeCumulativePayload = (
      val: number,
      startTimeUnixNano: string,
      timeUnixNano: string,
    ): OtlpExportMetricsRequest => ({
      resourceMetrics: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'claude-code' } }] },
          scopeMetrics: [
            {
              metrics: [
                {
                  name: 'claude_code.cost.usage',
                  sum: {
                    aggregationTemporality: 2,
                    isMonotonic: true,
                    dataPoints: [
                      {
                        attributes: [
                          { key: 'user.email', value: { stringValue: 'dev@acme.dev' } },
                          { key: 'model', value: { stringValue: 'claude-opus-4-6' } },
                          { key: 'project', value: { stringValue: 'api' } },
                        ],
                        startTimeUnixNano,
                        timeUnixNano,
                        asDouble: val,
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
    });

    // Observation 1: cumulative counter starts at 1.50
    const r1 = await parseOtlpMetrics(
      makeCumulativePayload(1.5, '1797160000000000000', BASE_TIME_NS),
      { teamId: 'team_1', hashEmails: false, watermarks },
    );
    expect(r1.deltas[0]!.costUsd).toBe(1.5);
    expect(r1.resetDetections).toBe(0);

    // Observation 2: cumulative counter advances to 2.25 -> delta must be 0.75
    const r2 = await parseOtlpMetrics(
      makeCumulativePayload(2.25, '1797160000000000000', SAME_HOUR_LATER_NS),
      { teamId: 'team_1', hashEmails: false, watermarks },
    );
    expect(r2.deltas[0]!.costUsd).toBe(0.75);
    expect(r2.resetDetections).toBe(0);

    // Observation 3: duplicate value (2.25) -> delta 0, skipped
    const r3 = await parseOtlpMetrics(
      makeCumulativePayload(2.25, '1797160000000000000', SAME_HOUR_LATER_NS),
      { teamId: 'team_1', hashEmails: false, watermarks },
    );
    expect(r3.deltas).toHaveLength(0);

    // Observation 4: process restarted! Counter drops to 0.40 with new startTime -> reset detected, full 0.40 recorded
    const r4 = await parseOtlpMetrics(
      makeCumulativePayload(0.4, '1797166000000000000', SAME_HOUR_LATER_NS),
      { teamId: 'team_1', hashEmails: false, watermarks },
    );
    expect(r4.resetDetections).toBe(1);
    expect(r4.deltas[0]!.costUsd).toBe(0.4);

    // Observation 5: process restarts again without startTime change, value drops from 0.40 -> 0.15 -> reset detected
    const r5 = await parseOtlpMetrics(
      makeCumulativePayload(0.15, '1797166000000000000', SAME_HOUR_LATER_NS),
      { teamId: 'team_1', hashEmails: false, watermarks },
    );
    expect(r5.resetDetections).toBe(1);
    expect(r5.deltas[0]!.costUsd).toBe(0.15);
  });

  it('hashes raw developer emails to deterministic SHA-256 dev_<12hex> keys when hashEmails is enabled', async () => {
    const payload: OtlpExportMetricsRequest = {
      resourceMetrics: [
        {
          scopeMetrics: [
            {
              metrics: [
                {
                  name: 'claude_code.cost.usage',
                  sum: {
                    aggregationTemporality: 1,
                    dataPoints: [
                      {
                        attributes: [
                          { key: 'user.email', value: { stringValue: 'Alice.Smith@Acme.DEV' } },
                          { key: 'model', value: { stringValue: 'claude-sonnet-4-6' } },
                        ],
                        timeUnixNano: BASE_TIME_NS,
                        asDouble: 0.5,
                      },
                      {
                        attributes: [
                          { key: 'user.email', value: { stringValue: '  alice.smith@acme.dev  ' } },
                          { key: 'model', value: { stringValue: 'claude-sonnet-4-6' } },
                        ],
                        timeUnixNano: SAME_HOUR_LATER_NS,
                        asDouble: 0.25,
                      },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
    };

    const expectedKey = await hashEmailToDevKey('alice.smith@acme.dev');
    expect(expectedKey).toMatch(/^dev_[0-9a-f]{12}$/);

    const result = await parseOtlpMetrics(payload, {
      teamId: 'team_1',
      hashEmails: true,
    });

    expect(result.deltas).toHaveLength(1);
    const d = result.deltas[0]!;
    expect(d.userKey).toBe(expectedKey);
    expect(d.displayLabel).toBe(expectedKey);
    expect(d.displayLabel).not.toContain('@');
    expect(d.costUsd).toBe(0.75);
  });

  it('floors timestamps cleanly to UTC hour ISO strings', () => {
    expect(floorToUtcHourIso(new Date('2026-12-13T12:59:59.999Z'))).toBe('2026-12-13T12:00:00Z');
  });
});
