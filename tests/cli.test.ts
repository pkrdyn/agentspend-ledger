import { describe, expect, it } from 'vitest';
import {
  buildSyntheticOtlpPayload,
  generateClaudeManagedSettings,
  generateMcpClientConfig,
  generateSheetsFormulas,
  generateShellExports,
} from '../src/cli/configGenerator.js';
import { parseOtlpMetrics } from '../src/core/otlpParser.js';

describe('CLI configGenerator & synthetic OTLP payload', () => {
  it('generates Claude Code managed-settings.json with 5-minute export interval and logs disabled', () => {
    const cfg = generateClaudeManagedSettings({
      endpoint: 'https://spend.acme.workers.dev/',
      token: 'asl_tok_abc',
      shareToken: 'share_123',
      hashEmails: true,
      project: 'payments-core',
    });

    expect(cfg.env['CLAUDE_CODE_ENABLE_TELEMETRY']).toBe('1');
    expect(cfg.env['OTEL_METRICS_EXPORTER']).toBe('otlp');
    expect(cfg.env['OTEL_LOGS_EXPORTER']).toBe('none');
    expect(cfg.env['OTEL_EXPORTER_OTLP_PROTOCOL']).toBe('http/json');
    expect(cfg.env['OTEL_EXPORTER_OTLP_METRICS_ENDPOINT']).toBe(
      'https://spend.acme.workers.dev/v1/metrics',
    );
    expect(cfg.env['OTEL_EXPORTER_OTLP_HEADERS']).toBe('Authorization=Bearer asl_tok_abc');
    expect(cfg.env['OTEL_METRIC_EXPORT_INTERVAL']).toBe('300000');
    expect(cfg.env['OTEL_RESOURCE_ATTRIBUTES']).toBe('project=payments-core');
    expect(cfg._agentspend.privacyHashEmails).toBe(true);
  });

  it('generates Codex/Gemini/Copilot shell exports, Sheets IMPORTDATA formulas, and MCP config', () => {
    const shell = generateShellExports({
      endpoint: 'https://spend.acme.workers.dev',
      token: 'asl_tok_abc',
      shareToken: 'share_123',
    });
    expect(shell).toContain('OTEL_METRIC_EXPORT_INTERVAL="300000"');
    expect(shell).toContain('https://spend.acme.workers.dev/v1/metrics');

    const sheets = generateSheetsFormulas({
      endpoint: 'https://spend.acme.workers.dev',
      shareToken: 'share_123',
    });
    expect(sheets.summaryFormula).toBe(
      '=IMPORTDATA("https://spend.acme.workers.dev/t/share_123/summary.csv")',
    );
    expect(sheets.usersFormula).toContain('/users.csv');
    expect(sheets.dailyFormula).toContain('/daily.csv');

    const mcp = generateMcpClientConfig({
      endpoint: 'https://spend.acme.workers.dev',
      token: 'asl_tok_abc',
    });
    expect(JSON.stringify(mcp)).toContain('agentspend');
    expect(JSON.stringify(mcp)).toContain('https://spend.acme.workers.dev/mcp');
  });

  it('builds synthetic OTLP payloads that parse cleanly through parseOtlpMetrics', async () => {
    const payload = buildSyntheticOtlpPayload({
      userEmail: 'tester@acme.dev',
      model: 'claude-sonnet-4-6',
      project: 'checkout-web',
      costUsd: 2.34,
      now: new Date('2026-12-13T15:20:00Z'),
    });

    const parsed = await parseOtlpMetrics(payload, {
      teamId: 'team_1',
      hashEmails: false,
    });
    expect(parsed.deltas).toHaveLength(1);
    expect(parsed.deltas[0]!.costUsd).toBe(2.34);
    expect(parsed.deltas[0]!.userKey).toBe('tester@acme.dev');
    expect(parsed.deltas[0]!.bucketHour).toBe('2026-12-13T15:00:00Z');
    expect(parsed.deltas[0]!.inputTokens).toBe(24500);
  });
});
