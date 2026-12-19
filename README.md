# AgentSpend Ledger

> **Open-source $0/mo Cloudflare Worker OTLP Collector, CLI (`agentspend-ledger`), Live Dashboard, Self-Serve Workspace Signup, Google Sheets `IMPORTDATA` Feed, Slack/Discord Weekly Digest, Read-Only MCP Server, and India-Ready Dodo/Polar Billing Adapter for Team AI Coding Spend.**

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**Live Demo & Hosted Free Tier:** [https://agentspend-ledger.pkrdyn.workers.dev](https://agentspend-ledger.pkrdyn.workers.dev) · **Pricing ($0 Free / $19 Team / $49 Scale):** [/pricing](https://agentspend-ledger.pkrdyn.workers.dev/pricing)  
Try the 40-seat interactive demo immediately, spin up a Hosted Free workspace (up to 3 active developers) in 60 seconds, or self-host the entire MIT stack on your own Cloudflare account for $0/mo.

## Why AgentSpend Ledger?

Engineering leaders and finance teams on **Team-plan AI coding subscriptions (10–150 seats)** face a costly blind spot (documented across `anthropics/claude-code#27780`, `#69304`, and `#58286`):

- Anthropic's Analytics API is **Enterprise-only**; Team-plan orgs using OAuth login lose per-developer, per-model, and per-project spend visibility.
- Teams run mixed toolchains across **Claude Code, GitHub Copilot, OpenAI Codex CLI, and Gemini CLI**.
- Over-provisioned **Premium ($125/mo) vs Standard ($25/mo)** seats and idle licenses quietly waste **$1,000–$3,000+/mo**.

AgentSpend Ledger ingests standard **OpenTelemetry OTLP `http/json`** metrics directly on a **$0/mo Cloudflare Worker + D1 SQLite database**, coalesces events into hourly rollups, and surfaces actionable Seat Right-Sizing recommendations everywhere managers already work:

- **Live Web Dashboard (`GET /`)** — 40-seat interactive demo out of the box, developer/model/project breakdowns, daily trend chart, Seat Right-Sizing Advisor, and one-click copyable setup snippets.
- **Zero-OAuth Google Sheets (`=IMPORTDATA(...)`)** — `/t/:shareToken/summary.csv`, `users.csv`, `daily.csv` with RFC-4180 compliance and CSV formula-injection neutralization (no Google Workspace OAuth / CASA review!).
- **Slack & Discord Weekly Digest + Budget Alerts** — Cloudflare Cron Trigger sends Block Kit / Discord Embed digests and 80% / 100% budget alerts.
- **Read-Only MCP Server (`POST /mcp` + `agentspend mcp` stdio)** — Ask Claude Desktop, Claude Code, Cursor, or VS Code Copilot: *"Which Premium seats spent under $35 this month?"* using 5 strictly read-only tools (`top_users`, `spend_by_model`, `spend_by_project`, `idle_seats`, `seat_rightsizing`).
- **Privacy-First by Default** — Optional `hash_emails` SHA-256 hashes developer emails (`dev_<12hex>`) via Web Crypto *before* anything hits D1.
- **Transparent Cost Labeling** — Every dollar metric is explicitly tagged `"basis": "api_equivalent_estimate"`.
- **India-Ready Hosted Billing** — Standard Webhooks HMAC-SHA256 verified, replay-protected (±5 min), idempotent, dead-letter-backed adapters for **Dodo Payments** and **Polar.sh** (Free 3 seats → Team $19/mo 15 seats → Scale $49/mo 50 seats).

---

## Architecture ($0/mo Free-Tier Budget)

| Component | Cloudflare Free Tier | How AgentSpend Stays Well Inside Limits |
| --- | --- | --- |
| Collector + Dashboard + MCP + CSV | Workers Free (100k req/day, 10ms CPU) | Lean Hono Worker; CLI configures `OTEL_METRIC_EXPORT_INTERVAL=300000` (5-min batching) and `OTEL_LOGS_EXPORTER=none` |
| Storage | D1 Free (5M reads/day, 100k writes/day, 5GB) | Hourly `UPSERT` coalescing by `(team_id, bucket_hour, user_key, tool, model, project)` + cumulative watermark table |
| Weekly Digest & Retention Pruning | Cron Triggers Free (5 schedules) | Single Monday 09:00 UTC Cron sends Slack/Discord digests & prunes rows past `retention_days` |

---

## Quick Start (Local Demo in 10 Seconds)

```bash
npm install
npm run demo          # Prints full 40-seat org analytics + Seat Right-Sizing savings report
npm run demo:serve    # Opens interactive live dashboard at http://localhost:8787
```

Generate ready-to-paste configs for Claude Code, Codex/Gemini/Copilot, Google Sheets, and MCP:

```bash
npx tsx src/cli/agentspend.ts init \
  --endpoint https://agentspend-ledger.your-subdomain.workers.dev \
  --token asl_your_team_token \
  --share-token your_share_token \
  --hash-emails
```

Verify OTLP ingestion against a running local or deployed collector:

```bash
npx tsx src/cli/agentspend.ts test-ingest \
  --endpoint http://localhost:8787 \
  --token asl_demo_ingest_token
```

Run the local Read-Only MCP server in demo mode (for Claude Desktop / Claude Code / Cursor):

```bash
npx tsx src/cli/agentspend.ts mcp --demo
```

---

## API & Endpoints

| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET /` | Public | Live interactive AgentSpend Ledger Dashboard (40-seat demo org + self-serve Free workspace creator + live workspace viewer) |
| `GET /pricing`, `/privacy`, `/terms`, `/refund` | Public | Public pricing & legal pages configured via `wrangler.toml` `[vars]` (ready for Dodo Payments / Polar.sh verification) |
| `POST /api/teams/register` | Public | Self-serve Free workspace creation (3 seats, 30d retention, one-time Bearer token & setup snippets) |
| `GET /health` | Public | Health check |
| `POST /v1/metrics` | `Bearer <ingest_token>` | OTLP `http/json` `ExportMetricsServiceRequest` collector (Claude Code + GenAI OTel) |
| `POST /mcp` | `Bearer <ingest_token>` | Streamable HTTP JSON-RPC 2.0 Read-Only MCP endpoint (5 tools) |
| `GET /api/demo/summary` | Public | Demo org analytics JSON |
| `GET /api/team/summary` | `Bearer <ingest_token>` | Authenticated team analytics JSON |
| `GET /t/:shareToken/summary.csv` | Unlisted share token | Google Sheets `=IMPORTDATA(...)` summary feed |
| `GET /t/:shareToken/users.csv` | Unlisted share token | Per-developer CSV feed |
| `GET /t/:shareToken/daily.csv` | Unlisted share token | Daily trend CSV feed |
| `POST /billing/webhook/dodo` | Standard Webhooks HMAC | Dodo Payments lifecycle webhook (`subscription.*`) |
| `POST /billing/webhook/polar` | Standard Webhooks HMAC | Polar.sh lifecycle webhook (`customer.state_changed`, `subscription.*`) |

---

## Development & Verification

```bash
npm run typecheck     # Strict TypeScript check
npm test              # Full Vitest suite (in-memory node:sqlite D1 adapter)
npm run build         # Bundles dist/cli/agentspend.js + dist/worker/index.js
npm run launch:check  # Preflight check for Cloudflare, D1, npm, GitHub, and legal vars
```

## Deploying Free to Cloudflare Workers + D1

See [`LAUNCH_PLAYBOOK.md`](LAUNCH_PLAYBOOK.md) for the complete step-by-step guide covering:
1. $0 Cloudflare Workers + D1 deployment (`wrangler d1 create`, migrations, secrets)
2. Publishing `agentspend-ledger` to GitHub & npm
3. Sharing an authentic OSS solution in `anthropics/claude-code#27780`
4. Setting up Dodo Payments or Polar.sh from India (sole proprietor / individual)
5. 3-week validation kill criteria
