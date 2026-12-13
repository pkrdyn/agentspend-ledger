# AgentSpend Ledger — $0 Launch & Validation Playbook

A practical, zero-upfront-cost blueprint to ship AgentSpend Ledger on Cloudflare Workers Free + D1 Free, distribute via MIT open source + npm, bill globally from India via Dodo Payments or Polar.sh, and validate paying demand within 21 days.

---

## 1. Deploy Free on Cloudflare Workers + D1 ($0/mo)

1. **Authenticate Wrangler** (one-time):
   ```bash
   npx wrangler login
   ```
2. **Create the D1 database**:
   ```bash
   npx wrangler d1 create agentspend-db
   ```
   Copy the returned `database_id` into `wrangler.toml` replacing `REPLACE_WITH_YOUR_D1_DATABASE_ID`, and update `PUBLIC_BASE_URL`, `SUPPORT_EMAIL`, and `GITHUB_REPO_URL` in `wrangler.toml`.
3. **Apply the initial SQLite schema**:
   ```bash
   npm run db:migrate:remote
   ```
4. **Set webhook signing secrets** (when billing is ready):
   ```bash
   npx wrangler secret put DODO_WEBHOOK_SECRET
   npx wrangler secret put POLAR_WEBHOOK_SECRET
   ```
5. **Run preflight check & deploy the Worker + Cron Trigger**:
   ```bash
   npm run launch:check
   npm run deploy
   ```
6. **Provision your first workspace (Self-Serve — Zero SQL Required)**:
   - Open your deployed URL `https://agentspend-ledger.<subdomain>.workers.dev/#create-workspace` and click **Create Free Workspace**, OR call `POST /api/teams/register`:
     ```bash
     curl -X POST https://agentspend-ledger.<subdomain>.workers.dev/api/teams/register \
       -H "Content-Type: application/json" \
       -d '{"name":"My Org","hashEmails":true,"monthlyBudgetUsd":1000}'
     ```
7. **Smoke-test live OTLP ingestion**:
   ```bash
   npx agentspend-ledger test-ingest --endpoint https://agentspend-ledger.<subdomain>.workers.dev --token <PASTE_INGEST_TOKEN>
   ```

---

## 2. Publish Open-Source Repo & `agentspend-ledger` CLI to GitHub + npm

1. **GitHub repository (Recommended: Free GitHub Org under your existing `PavanNeerudu` account)**:
   - Keep your existing personal GitHub login (`PavanNeerudu`) so your commits/comments have real credibility and don't trigger new-account spam filters.
   - Create a **free GitHub Organization** (e.g., `ledgercraft-labs` or `agentspend-ledger`) and create a public MIT repo `agentspend-ledger` inside it with topics: `claude-code`, `opentelemetry`, `otlp`, `finops`, `mcp`, `cloudflare-workers`.
   - Push this repo (`git remote add origin <url> && git push -u origin main`).
2. **Publish `agentspend-ledger` to npm** (note: bare `agentspend` is already taken on npm, so `package.json` uses the available name `agentspend-ledger`):
   ```bash
   npm run typecheck
   npm test
   npm run build
   npm login
   npm publish --access public
   ```
   Verify `npx agentspend-ledger init` and `npx agentspend-ledger demo` work cleanly from a fresh shell.

---

## 3. Distribution: Helpful OSS Launch in `anthropics/claude-code#27780`

Do **not** spam sales pitches. Lead with genuine open-source utility directly addressing the exact pain reported in `#27780`, `#69304`, and `#58286`:

1. Post a concise, technical reply in `anthropics/claude-code#27780` (and cross-link in relevant Claude Code / Engineering Manager communities — Hacker News Show HN, r/ClaudeAI, FinOps Slack):
   - Explain clearly how Claude Code's built-in OTel metrics (`claude_code.cost.usage`, `claude_code.token.usage`) + `managed-settings.json` (`OTEL_METRIC_EXPORT_INTERVAL=300000`, `OTEL_LOGS_EXPORTER=none`) work on Team OAuth seats without Enterprise Analytics API.
   - Link the MIT self-host repo + live 40-seat demo dashboard + `=IMPORTDATA(...)` Google Sheets feed + optional SHA-256 email hashing.
   - Mention transparently that costs are labeled `api_equivalent_estimate` and that a hosted Team ($19/mo) / Scale ($49/mo) tier exists only for teams who don't want to manage their own Cloudflare account.

---

## 4. Setting Up India-Ready Global Billing (Dodo Payments or Polar.sh)

Both **Dodo Payments** and **Polar.sh** act as **Merchant of Record (MoR)** — they handle global sales tax/VAT/GST compliance, accept international cards, support individual/sole-proprietor accounts from India, and deliver **Standard Webhooks** (`webhook-id`, `webhook-timestamp`, `webhook-signature`) natively supported by AgentSpend Ledger.
*(Reminder: Lemon Squeezy stopped accepting new signups on Nov 16, 2026 and shuts down March 31, 2027, and Stripe India is invite-only and excludes individuals.)*

Your deployed Worker already serves the required public **`/pricing`**, **`/privacy`**, **`/terms`**, and **`/refund`** pages — just set `SUPPORT_EMAIL`, `CHECKOUT_TEAM_URL`, and `CHECKOUT_SCALE_URL` in `wrangler.toml` and redeploy.

### Option A: Dodo Payments (India-founded MoR, accepts Individual + PAN)
1. Sign up as an Individual / Sole Proprietor (PAN + real Indian bank account + live product URL showing `/pricing`, `/privacy`, `/terms`, `/refund`).
   - *Payout note (late 2026):* Dodo discontinued native INR wallets — balances settle in USD/GBP/EUR wallets and wire to your Indian bank account (request FIRA for your export tax records).
2. Create two recurring monthly products:
   - **AgentSpend Team** — `$19/mo` (set product metadata `plan=team`)
   - **AgentSpend Scale** — `$49/mo` (set product metadata `plan=scale`)
   - Paste their checkout URLs into `CHECKOUT_TEAM_URL` and `CHECKOUT_SCALE_URL` in `wrangler.toml`.
3. Pass `metadata.team_id = "<team_id>"` when creating checkout sessions.
4. Configure Webhook URL: `https://<your-worker>/billing/webhook/dodo`
   - Subscribe to: `subscription.active`, `subscription.renewed`, `subscription.on_hold`, `subscription.cancelled`, `subscription.expired`.
   - Copy the `whsec_...` secret and run `npx wrangler secret put DODO_WEBHOOK_SECRET`.

### Option B: Polar.sh (Developer-focused MoR, INR payouts via Stripe Connect Express)
1. Create a Polar organization and connect your real Indian bank account via Stripe Connect Express onboarding (confirm individual eligibility during onboarding).
2. Create two recurring products:
   - **AgentSpend Team** — `$19/mo` (metadata `plan=team`)
   - **AgentSpend Scale** — `$49/mo` (metadata `plan=scale`)
   - Paste their checkout URLs into `CHECKOUT_TEAM_URL` and `CHECKOUT_SCALE_URL` in `wrangler.toml`.
3. Pass `external_id = "<team_id>"` (or checkout metadata `team_id`).
4. Configure Webhook URL: `https://<your-worker>/billing/webhook/polar`
   - Subscribe to: `subscription.active`, `customer.state_changed`, `subscription.canceled`, `subscription.revoked`.
   - Copy the webhook secret and run `npx wrangler secret put POLAR_WEBHOOK_SECRET`.

---

## 5. 3-Week Validation Kill Criteria (No Sunk-Cost Drift)

Track weekly metrics strictly for 21 days after launch:

| Signal | Green Light (Double Down) | Yellow (Pivot Positioning) | Red Light (Kill / Archive OSS) |
| --- | --- | --- | --- |
| GitHub Stars / `npx agentspend` installs | ≥150 stars or ≥50 active collector deploys | 30–149 stars, low hosted conversion | <20 installs after launch posts |
| Active teams ingesting ≥5 seats/week | ≥10 teams | 3–9 teams | ≤2 teams |
| Hosted paying customers ($19 or $49/mo) | **≥3 paying teams ($57–$147 MRR)** by Day 21 | 1–2 paying teams or strong self-host enterprise requests | **0 paying teams** and 0 booked onboarding calls by Day 21 |

**Decision rule on Day 21:**
- **Green:** Invest in automated self-serve team onboarding + Stripe/Dodo portal + Okta/GitHub team sync + per-PR cost attribution.
- **Yellow:** Interview the 3–9 active self-hosters to learn why they didn't pay (usually SSO, SOC-2 posture, or Jira/Linear attribution) before building another line of code.
- **Red:** Keep the MIT repo clean as a portfolio/community asset ($0/mo maintenance) and move cleanly to the next bet.
