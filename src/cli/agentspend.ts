import * as http from 'node:http';
import {
  getDailyTrend,
  getSeatRightsizingReport,
  getSpendByModel,
  getSpendByProject,
  getTeamSummary,
  getTopUsers,
} from '../core/analytics.js';
import {
  DEMO_INGEST_TOKEN,
  DEMO_SHARE_TOKEN,
  generateDemoDataset,
} from '../core/demoData.js';
import { renderSummaryCsv } from '../core/sheetsExport.js';
import { runStdioMcpServer } from '../mcp/stdioServer.js';
import { LedgerRepository } from '../store/repository.js';
import { SqliteD1Database } from '../store/sqliteD1.js';
import { createWorkerApp } from '../worker/app.js';
import {
  buildSyntheticOtlpPayload,
  generateClaudeManagedSettings,
  generateMcpClientConfig,
  generateSheetsFormulas,
  generateShellExports,
  normalizeBaseUrl,
} from './configGenerator.js';

interface ParsedArgs {
  command: string;
  flags: Record<string, string | boolean>;
}

function parseCliArgs(argv: string[]): ParsedArgs {
  const [command = 'help', ...rest] = argv;
  const flags: Record<string, string | boolean> = {};

  for (let i = 0; i < rest.length; i++) {
    const token = rest[i]!;
    if (!token.startsWith('--')) continue;
    const eqIdx = token.indexOf('=');
    if (eqIdx !== -1) {
      flags[token.slice(2, eqIdx)] = token.slice(eqIdx + 1);
      continue;
    }
    const key = token.slice(2);
    const next = rest[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next;
      i++;
    } else {
      flags[key] = true;
    }
  }

  return { command, flags };
}

function getStringFlag(flags: Record<string, string | boolean>, key: string, fallback: string): string {
  const val = flags[key];
  return typeof val === 'string' && val.length > 0 ? val : fallback;
}

function fmtUsd(n: number): string {
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function printHelp(): void {
  console.log(`AgentSpend Ledger CLI (v0.1.0)
$0/mo Cloudflare Worker OTLP Collector + Seat Right-Sizing Advisor + Read-Only MCP

Usage:
  agentspend-ledger init [--endpoint <url>] [--token <token>] [--share-token <token>] [--project <name>] [--hash-emails] [--json]
  agentspend-ledger test-ingest --endpoint <url> --token <token> [--user <email>] [--model <model>] [--project <name>] [--cost <usd>]
  agentspend-ledger mcp [--endpoint <url> --token <token> | --demo]
  agentspend-ledger demo [--serve] [--port 8787]
`);
}

function runInit(flags: Record<string, string | boolean>): void {
  const endpoint = getStringFlag(
    flags,
    'endpoint',
    process.env['AGENTSPEND_ENDPOINT'] ?? 'https://agentspend-ledger.your-subdomain.workers.dev',
  );
  const token = getStringFlag(
    flags,
    'token',
    process.env['AGENTSPEND_TOKEN'] ?? 'asl_replace_with_team_ingest_token',
  );
  const shareToken = getStringFlag(flags, 'share-token', 'replace_with_share_token');
  const project = typeof flags['project'] === 'string' ? flags['project'] : undefined;
  const hashEmails = Boolean(flags['hash-emails']);

  const managedSettings = generateClaudeManagedSettings({
    endpoint,
    token,
    shareToken,
    hashEmails,
    project,
  });
  const shellExports = generateShellExports({ endpoint, token, shareToken, project });
  const sheets = generateSheetsFormulas({ endpoint, shareToken });
  const mcpConfig = generateMcpClientConfig({ endpoint, token });

  if (flags['json']) {
    console.log(
      JSON.stringify({ managedSettings, shellExports, sheets, mcpConfig }, null, 2),
    );
    return;
  }

  console.log('=== 1. Claude Code managed-settings.json ===');
  console.log(JSON.stringify(managedSettings, null, 2));
  console.log('\n=== 2. Codex CLI / Gemini CLI / Copilot Shell Exports ===');
  console.log(shellExports);
  console.log('\n=== 3. Google Sheets IMPORTDATA Formulas (Zero OAuth / Zero CASA) ===');
  console.log(`Summary tab: ${sheets.summaryFormula}`);
  console.log(`Users tab:   ${sheets.usersFormula}`);
  console.log(`Daily tab:   ${sheets.dailyFormula}`);
  console.log('\n=== 4. Read-Only MCP Config (Claude Desktop / Claude Code / Cursor / VS Code) ===');
  console.log(JSON.stringify(mcpConfig, null, 2));
}

async function runTestIngest(flags: Record<string, string | boolean>): Promise<void> {
  const endpoint = normalizeBaseUrl(
    getStringFlag(flags, 'endpoint', process.env['AGENTSPEND_ENDPOINT'] ?? 'http://localhost:8787'),
  );
  const token = getStringFlag(
    flags,
    'token',
    process.env['AGENTSPEND_TOKEN'] ?? DEMO_INGEST_TOKEN,
  );
  const userEmail = getStringFlag(flags, 'user', 'dev.test@acme.dev');
  const model = getStringFlag(flags, 'model', 'claude-sonnet-4-6');
  const project = getStringFlag(flags, 'project', 'payments-core');
  const costUsd = Number(getStringFlag(flags, 'cost', '1.42'));

  const payload = buildSyntheticOtlpPayload({
    userEmail,
    model,
    project,
    costUsd: Number.isFinite(costUsd) ? costUsd : 1.42,
  });

  const url = `${endpoint}/v1/metrics`;
  console.log(`Sending synthetic OTLP http/json payload to ${url} ...`);
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  if (!res.ok) {
    console.error(`Ingest failed (HTTP ${res.status}): ${text}`);
    process.exitCode = 1;
    return;
  }

  console.log(`Ingest verified (HTTP ${res.status}):`);
  try {
    console.log(JSON.stringify(JSON.parse(text), null, 2));
  } catch {
    console.log(text);
  }
}

async function runDemo(flags: Record<string, string | boolean>): Promise<void> {
  const dataset = await generateDemoDataset();
  const sqlite = new SqliteD1Database(':memory:');
  const repo = new LedgerRepository(sqlite);

  await repo.createTeam(dataset.team);
  for (const seat of dataset.seats) {
    await repo.upsertSeat(seat);
  }
  await repo.insertUsageRows(dataset.usage);

  const seats = await repo.listSeats(dataset.team.id);
  const usage = await repo.getHourlyUsage(dataset.team.id);
  const summary = getTeamSummary(usage, seats, dataset.team, { days: 30, now: dataset.now });
  const topUsers = getTopUsers(usage, seats, { days: 30, limit: 8, now: dataset.now });
  const byModel = getSpendByModel(usage, { days: 30, now: dataset.now });
  const byProject = getSpendByProject(usage, { days: 30, now: dataset.now });
  const daily = getDailyTrend(usage, { days: 30, now: dataset.now });
  const rightsizing = getSeatRightsizingReport(usage, seats, dataset.team, {
    days: 30,
    downgradeThresholdUsd: 35,
    idleDays: 14,
    now: dataset.now,
  });

  console.log('========================================================================');
  console.log(`  AgentSpend Ledger — 40-Seat Demo Org Report (${dataset.team.name})`);
  console.log('========================================================================');
  console.log(`Cost Basis:             ${summary.basis}`);
  console.log(`30-Day API-Eq Spend:    ${fmtUsd(summary.totalCostUsd)} (${summary.totalTokens.toLocaleString('en-US')} tokens)`);
  console.log(`Seats (Active / Total): ${summary.activeSeats} / ${summary.totalSeats} (plan: ${summary.plan}, limit: ${summary.seatLimit})`);
  console.log(`Budget Status:          ${summary.budgetAlert.level.toUpperCase()} (${summary.budgetAlert.usedPct.toFixed(1)}% of ${fmtUsd(summary.budgetAlert.monthlyBudgetUsd ?? 0)})`);
  console.log(`Daily Buckets Tracked:  ${daily.length} days`);

  console.log('\n--- Seat Right-Sizing Advisor ---');
  console.log(`Current Monthly Seat Cost:   ${fmtUsd(rightsizing.currentMonthlySeatCostUsd)} (${rightsizing.premiumSeats} Premium @ $${rightsizing.premiumSeatPriceUsd} + ${rightsizing.standardSeats} Standard @ $${rightsizing.standardSeatPriceUsd})`);
  console.log(`Downgrade Candidates (<$35): ${rightsizing.downgradeCandidates.length} Premium → Standard seats → Save ${fmtUsd(rightsizing.downgradeMonthlySavingsUsd)}/mo`);
  console.log(`Idle Seats (≥14d inactive):  ${rightsizing.idleSeats.length} seats → Save ${fmtUsd(rightsizing.idleMonthlySavingsUsd)}/mo`);
  console.log(`Projected Monthly Savings:   ${fmtUsd(rightsizing.totalProjectedMonthlySavingsUsd)}/mo`);
  console.log(`Projected Annual Savings:    ${fmtUsd(rightsizing.totalProjectedAnnualSavingsUsd)}/yr (optimized seat cost: ${fmtUsd(rightsizing.optimizedMonthlySeatCostUsd)}/mo)`);

  console.log('\n--- Top 8 Developers (30d API-Equivalent Estimate) ---');
  for (let i = 0; i < topUsers.length; i++) {
    const u = topUsers[i]!;
    console.log(
      `  ${String(i + 1).padStart(2, ' ')}. ${u.displayLabel.padEnd(28)} ${u.seatTier.padEnd(9)} ${fmtUsd(u.costUsd).padStart(9)}  [${u.tools.join(', ')}] (${u.topModel})`,
    );
  }

  console.log('\n--- Spend by Model ---');
  for (const m of byModel) {
    console.log(
      `  • ${m.model.padEnd(22)} ${fmtUsd(m.costUsd).padStart(10)} (${m.sharePct.toFixed(1)}%)`,
    );
  }

  console.log('\n--- Top Projects ---');
  for (const p of byProject.slice(0, 6)) {
    console.log(
      `  • ${p.project.padEnd(22)} ${fmtUsd(p.costUsd).padStart(10)} (${p.sharePct.toFixed(1)}%, ${p.activeUsers} devs)`,
    );
  }

  console.log('\n--- Google Sheets IMPORTDATA Preview (first 5 lines of summary.csv) ---');
  const csvPreview = renderSummaryCsv(summary, rightsizing).split('\r\n').slice(0, 5);
  for (const line of csvPreview) {
    console.log(`  ${line}`);
  }

  if (!flags['serve']) {
    console.log('\nTip: Run `npm run demo:serve` to open the live local dashboard at http://localhost:8787');
    sqlite.close();
    return;
  }

  const port = Number(getStringFlag(flags, 'port', '8787')) || 8787;
  const app = createWorkerApp({
    db: sqlite,
    demoDataset: dataset,
    nowFn: () => dataset.now,
    publicBaseUrl: `http://localhost:${port}`,
  });

  const server = http.createServer(async (req, res) => {
    try {
      const origin = `http://${req.headers.host ?? `localhost:${port}`}`;
      const url = new URL(req.url ?? '/', origin);
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const method = req.method ?? 'GET';
      const body = method !== 'GET' && method !== 'HEAD' ? Buffer.concat(chunks) : undefined;
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (Array.isArray(v)) {
          for (const item of v) headers.append(k, item);
        } else if (v !== undefined) {
          headers.set(k, v);
        }
      }
      const webReq = new Request(url.toString(), { method, headers, body });
      const webRes = await app.fetch(webReq);
      res.statusCode = webRes.status;
      webRes.headers.forEach((v, k) => res.setHeader(k, v));
      const buf = Buffer.from(await webRes.arrayBuffer());
      res.end(buf);
    } catch (err) {
      res.statusCode = 500;
      res.end(err instanceof Error ? err.message : String(err));
    }
  });

  server.listen(port, () => {
    console.log(`\nLive AgentSpend Demo Server running at http://localhost:${port}`);
    console.log(`  Dashboard:   http://localhost:${port}/`);
    console.log(`  Sheets CSV:  http://localhost:${port}/t/${DEMO_SHARE_TOKEN}/summary.csv`);
    console.log(`  OTLP Ingest: POST http://localhost:${port}/v1/metrics (Bearer ${DEMO_INGEST_TOKEN})`);
    console.log(`  MCP HTTP:    POST http://localhost:${port}/mcp (Bearer ${DEMO_INGEST_TOKEN})`);
  });
}

async function main(): Promise<void> {
  const { command, flags } = parseCliArgs(process.argv.slice(2));

  switch (command) {
    case 'init':
      runInit(flags);
      break;
    case 'test-ingest':
      await runTestIngest(flags);
      break;
    case 'mcp':
      await runStdioMcpServer({
        demo: Boolean(flags['demo']),
        endpoint:
          typeof flags['endpoint'] === 'string'
            ? flags['endpoint']
            : process.env['AGENTSPEND_ENDPOINT'],
        token:
          typeof flags['token'] === 'string' ? flags['token'] : process.env['AGENTSPEND_TOKEN'],
      });
      break;
    case 'demo':
      await runDemo(flags);
      break;
    case '--help':
    case '-h':
    case 'help':
      printHelp();
      break;
    default:
      console.error(`Unknown command: ${command}`);
      printHelp();
      process.exitCode = 1;
  }
}

void main();
