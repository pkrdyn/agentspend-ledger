import type { OtlpExportMetricsRequest } from '../core/otlpParser.js';
import type { ToolName } from '../core/types.js';

export interface InitConfigOptions {
  endpoint: string;
  token: string;
  shareToken: string;
  hashEmails?: boolean;
  project?: string;
}

export interface ClaudeManagedSettings {
  env: Record<string, string>;
  _agentspend: {
    privacyHashEmails: boolean;
    exportIntervalMs: number;
    notes: string;
  };
}

export function normalizeBaseUrl(endpoint: string): string {
  return endpoint.trim().replace(/\/+$/, '').replace(/\/v1\/metrics$/, '');
}

/**
 * Generates ready-to-paste Claude Code `managed-settings.json` configured for
 * low-cost Cloudflare Workers Free tier ingestion (5-minute flush interval,
 * OTLP http/json metrics only, logs disabled).
 */
export function generateClaudeManagedSettings(
  options: InitConfigOptions,
): ClaudeManagedSettings {
  const baseUrl = normalizeBaseUrl(options.endpoint);
  const env: Record<string, string> = {
    CLAUDE_CODE_ENABLE_TELEMETRY: '1',
    OTEL_METRICS_EXPORTER: 'otlp',
    OTEL_LOGS_EXPORTER: 'none',
    OTEL_EXPORTER_OTLP_PROTOCOL: 'http/json',
    OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: `${baseUrl}/v1/metrics`,
    OTEL_EXPORTER_OTLP_HEADERS: `Authorization=Bearer ${options.token}`,
    OTEL_METRIC_EXPORT_INTERVAL: '300000',
  };

  if (options.project) {
    env['OTEL_RESOURCE_ATTRIBUTES'] = `project=${options.project}`;
  }

  return {
    env,
    _agentspend: {
      privacyHashEmails: Boolean(options.hashEmails),
      exportIntervalMs: 300000,
      notes: options.hashEmails
        ? 'Email hashing enabled on collector: raw emails are SHA-256 hashed to dev_<12hex> before D1 storage.'
        : 'Enable hash_emails on your team record to SHA-256 hash developer emails before storage.',
    },
  };
}

/**
 * Generates shell exports for OpenTelemetry GenAI-compatible AI coding CLIs
 * (Codex CLI, Gemini CLI, and GitHub Copilot OTLP bridge).
 */
export function generateShellExports(options: InitConfigOptions): string {
  const baseUrl = normalizeBaseUrl(options.endpoint);
  const project = options.project ?? 'my-repo';
  return [
    '# AgentSpend Ledger — OTLP http/json exports for Codex CLI, Gemini CLI, and Copilot OTLP bridge',
    `export OTEL_EXPORTER_OTLP_PROTOCOL="http/json"`,
    `export OTEL_EXPORTER_OTLP_METRICS_ENDPOINT="${baseUrl}/v1/metrics"`,
    `export OTEL_EXPORTER_OTLP_HEADERS="Authorization=Bearer ${options.token}"`,
    `export OTEL_METRIC_EXPORT_INTERVAL="300000"`,
    `export OTEL_LOGS_EXPORTER="none"`,
    `export OTEL_RESOURCE_ATTRIBUTES="project=${project},user.email=$(git config user.email)"`,
    '',
    '# Optional per-tool service.name hints:',
    '# Codex CLI:    OTEL_SERVICE_NAME="codex" codex ...',
    '# Gemini CLI:   OTEL_SERVICE_NAME="gemini-cli" gemini ...',
    '# Copilot:      OTEL_SERVICE_NAME="copilot" ...',
  ].join('\n');
}

export interface SheetsImportFormulas {
  summaryUrl: string;
  usersUrl: string;
  dailyUrl: string;
  summaryFormula: string;
  usersFormula: string;
  dailyFormula: string;
}

export function generateSheetsFormulas(options: {
  endpoint: string;
  shareToken: string;
}): SheetsImportFormulas {
  const baseUrl = normalizeBaseUrl(options.endpoint);
  const token = encodeURIComponent(options.shareToken);
  const summaryUrl = `${baseUrl}/t/${token}/summary.csv`;
  const usersUrl = `${baseUrl}/t/${token}/users.csv`;
  const dailyUrl = `${baseUrl}/t/${token}/daily.csv`;
  return {
    summaryUrl,
    usersUrl,
    dailyUrl,
    summaryFormula: `=IMPORTDATA("${summaryUrl}")`,
    usersFormula: `=IMPORTDATA("${usersUrl}")`,
    dailyFormula: `=IMPORTDATA("${dailyUrl}")`,
  };
}

export function generateMcpClientConfig(options: {
  endpoint: string;
  token: string;
}): Record<string, unknown> {
  const baseUrl = normalizeBaseUrl(options.endpoint);
  return {
    mcpServers: {
      agentspend: {
        command: 'npx',
        args: ['agentspend-ledger', 'mcp', '--endpoint', baseUrl, '--token', options.token],
      },
      'agentspend-http': {
        type: 'http',
        url: `${baseUrl}/mcp`,
        headers: {
          Authorization: `Bearer ${options.token}`,
        },
      },
    },
  };
}

export interface SyntheticOtlpOptions {
  userEmail: string;
  model: string;
  project: string;
  costUsd: number;
  tool?: ToolName;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  now?: Date;
}

export function buildSyntheticOtlpPayload(
  options: SyntheticOtlpOptions,
): OtlpExportMetricsRequest {
  const now = options.now ?? new Date();
  const timeUnixNano = `${BigInt(now.getTime()) * 1_000_000n}`;
  const startTimeUnixNano = `${BigInt(now.getTime() - 300_000) * 1_000_000n}`;
  const tool = options.tool ?? 'claude-code';
  const inputTokens = options.inputTokens ?? 24_500;
  const outputTokens = options.outputTokens ?? 6_200;
  const cacheReadTokens = options.cacheReadTokens ?? 81_000;
  const cacheWriteTokens = options.cacheWriteTokens ?? 9_400;

  const isClaude = tool === 'claude-code';
  const costMetricName = isClaude ? 'claude_code.cost.usage' : 'gen_ai.usage.cost';
  const tokenMetricName = isClaude ? 'claude_code.token.usage' : 'gen_ai.client.token.usage';
  const tokenTypeKey = isClaude ? 'type' : 'gen_ai.token.type';

  const commonAttrs = [
    { key: 'user.email', value: { stringValue: options.userEmail } },
    { key: isClaude ? 'model' : 'gen_ai.request.model', value: { stringValue: options.model } },
    { key: 'project', value: { stringValue: options.project } },
  ];

  return {
    resourceMetrics: [
      {
        resource: {
          attributes: [
            { key: 'service.name', value: { stringValue: tool } },
            { key: 'project', value: { stringValue: options.project } },
          ],
        },
        scopeMetrics: [
          {
            scope: {
              name: isClaude ? 'com.anthropic.claude_code' : `agentspend.${tool}`,
              version: '0.1.0',
            },
            metrics: [
              {
                name: costMetricName,
                unit: 'USD',
                sum: {
                  aggregationTemporality: 1,
                  isMonotonic: true,
                  dataPoints: [
                    {
                      attributes: commonAttrs,
                      startTimeUnixNano,
                      timeUnixNano,
                      asDouble: options.costUsd,
                    },
                  ],
                },
              },
              {
                name: tokenMetricName,
                unit: 'tokens',
                sum: {
                  aggregationTemporality: 1,
                  isMonotonic: true,
                  dataPoints: [
                    {
                      attributes: [
                        ...commonAttrs,
                        { key: tokenTypeKey, value: { stringValue: 'input' } },
                      ],
                      startTimeUnixNano,
                      timeUnixNano,
                      asInt: String(inputTokens),
                    },
                    {
                      attributes: [
                        ...commonAttrs,
                        { key: tokenTypeKey, value: { stringValue: 'output' } },
                      ],
                      startTimeUnixNano,
                      timeUnixNano,
                      asInt: String(outputTokens),
                    },
                    {
                      attributes: [
                        ...commonAttrs,
                        { key: tokenTypeKey, value: { stringValue: 'cacheRead' } },
                      ],
                      startTimeUnixNano,
                      timeUnixNano,
                      asInt: String(cacheReadTokens),
                    },
                    {
                      attributes: [
                        ...commonAttrs,
                        { key: tokenTypeKey, value: { stringValue: 'cacheCreation' } },
                      ],
                      startTimeUnixNano,
                      timeUnixNano,
                      asInt: String(cacheWriteTokens),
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
}
