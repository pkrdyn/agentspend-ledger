export interface SitePageContext {
  publicBaseUrl: string;
  brandName: string;
  supportEmail: string;
  githubRepoUrl: string;
  checkoutTeamUrl?: string;
  checkoutScaleUrl?: string;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return ch;
    }
  });
}

function renderSiteShell(
  title: string,
  activeNav: 'pricing' | 'privacy' | 'terms' | 'refund',
  ctx: SitePageContext,
  bodyHtml: string,
): string {
  const brand = escapeHtml(ctx.brandName);
  const email = escapeHtml(ctx.supportEmail);
  const repo = escapeHtml(ctx.githubRepoUrl);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} — ${brand}</title>
  <style>
    :root {
      --bg: #0b1020;
      --surface: #121a2f;
      --surface-2: #18233d;
      --border: #253456;
      --text: #e6edf7;
      --muted: #93a4c3;
      --accent: #38bdf8;
      --emerald: #34d399;
      --amber: #fbbf24;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: var(--sans);
      line-height: 1.65;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .wrap { max-width: 1040px; margin: 0 auto; padding: 24px 20px 64px; }
    nav {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
      gap: 14px; border-bottom: 1px solid var(--border); padding-bottom: 16px; margin-bottom: 28px;
    }
    .nav-brand { font-size: 18px; font-weight: 700; color: var(--text); }
    .nav-links { display: flex; flex-wrap: wrap; gap: 14px; font-size: 13px; }
    .nav-links a { color: var(--muted); font-weight: 500; }
    .nav-links a.active, .nav-links a:hover { color: var(--accent); }
    .card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 12px; padding: 24px; margin-bottom: 20px;
    }
    .pricing-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(225px, 1fr));
      gap: 16px; margin: 22px 0;
    }
    .tier {
      background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
      padding: 20px; display: flex; flex-direction: column; justify-content: space-between;
    }
    .tier.featured {
      border-color: rgba(56, 189, 248, 0.7);
      background: linear-gradient(180deg, rgba(56, 189, 248, 0.08), var(--surface));
    }
    .tier h2 { margin: 0 0 6px; font-size: 17px; }
    .price { font-size: 30px; font-weight: 700; margin: 8px 0; letter-spacing: -0.02em; }
    .price span { font-size: 13px; color: var(--muted); font-weight: 400; }
    .tier ul { margin: 12px 0 18px; padding-left: 18px; font-size: 13px; color: var(--muted); }
    .tier li { margin-bottom: 6px; }
    .btn {
      display: inline-block; text-align: center; padding: 10px 14px; border-radius: 8px;
      font-size: 13px; font-weight: 600; background: var(--surface-2); color: var(--text);
      border: 1px solid var(--border);
    }
    .btn.primary { background: var(--accent); color: #081224; border-color: var(--accent); }
    .btn:hover { text-decoration: none; opacity: 0.92; }
    h1 { margin: 0 0 10px; font-size: 28px; letter-spacing: -0.02em; }
    h2 { margin: 22px 0 8px; font-size: 18px; }
    p, li { font-size: 14px; color: #cbd5e1; }
    .muted { color: var(--muted); font-size: 13px; }
    code {
      font-family: var(--mono); font-size: 12px; background: #070b16;
      padding: 2px 6px; border-radius: 5px; border: 1px solid var(--border);
    }
    footer {
      margin-top: 40px; padding-top: 18px; border-top: 1px solid var(--border);
      font-size: 12px; color: var(--muted); display: flex; flex-wrap: wrap;
      justify-content: space-between; gap: 12px;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <nav>
      <a class="nav-brand" href="/">${brand}</a>
      <div class="nav-links">
        <a href="/">Dashboard</a>
        <a href="/pricing" class="${activeNav === 'pricing' ? 'active' : ''}">Pricing</a>
        <a href="/privacy" class="${activeNav === 'privacy' ? 'active' : ''}">Privacy</a>
        <a href="/terms" class="${activeNav === 'terms' ? 'active' : ''}">Terms</a>
        <a href="/refund" class="${activeNav === 'refund' ? 'active' : ''}">Refunds</a>
        <a href="${repo}" target="_blank" rel="noopener">GitHub (MIT)</a>
      </div>
    </nav>
    ${bodyHtml}
    <footer>
      <span>${brand} · Open-Source MIT Core + Hosted FinOps Collector</span>
      <span>Support: <a href="mailto:${email}">${email}</a></span>
    </footer>
  </div>
</body>
</html>`;
}

export function renderPricingHtml(ctx: SitePageContext): string {
  const email = escapeHtml(ctx.supportEmail);
  const repo = escapeHtml(ctx.githubRepoUrl);
  const teamHref = ctx.checkoutTeamUrl?.trim()
    ? escapeHtml(ctx.checkoutTeamUrl.trim())
    : `mailto:${email}?subject=${encodeURIComponent('Upgrade to AgentSpend Ledger Team ($19/mo)')}`;
  const scaleHref = ctx.checkoutScaleUrl?.trim()
    ? escapeHtml(ctx.checkoutScaleUrl.trim())
    : `mailto:${email}?subject=${encodeURIComponent('Upgrade to AgentSpend Ledger Scale ($49/mo)')}`;

  const body = `
    <h1>Simple, Flat Pricing for Engineering &amp; Finance Teams</h1>
    <p class="muted">Self-host the MIT core on your own Cloudflare account for $0, or use our hosted collector with predictable flat monthly pricing—no per-seat surprise jumps and no percentage-of-spend tax.</p>

    <div class="pricing-grid">
      <div class="tier">
        <div>
          <h2>Self-Host (MIT)</h2>
          <div class="price">$0<span> / forever</span></div>
          <p class="muted">Deploy on your own Cloudflare Workers + D1 free tier.</p>
          <ul>
            <li>Unlimited developers (within Cloudflare limits)</li>
            <li>OTLP http/json collector (Claude Code, Copilot, Codex, Gemini)</li>
            <li>Seat Right-Sizing Advisor &amp; Google Sheets IMPORTDATA</li>
            <li>Read-only MCP server + Slack/Discord digests</li>
          </ul>
        </div>
        <a class="btn" href="${repo}" target="_blank" rel="noopener">Deploy from GitHub</a>
      </div>

      <div class="tier">
        <div>
          <h2>Hosted Free</h2>
          <div class="price">$0<span> / month</span></div>
          <p class="muted">Zero setup—test live OTLP ingestion in 60 seconds.</p>
          <ul>
            <li>Up to 3 active developers</li>
            <li>30-day rolling retention</li>
            <li>Optional SHA-256 email hashing</li>
            <li>Google Sheets CSV feed + read-only MCP</li>
          </ul>
        </div>
        <a class="btn" href="/#create-workspace">Create Free Workspace</a>
      </div>

      <div class="tier featured">
        <div>
          <h2>Hosted Team</h2>
          <div class="price">$19<span> / month</span></div>
          <p class="muted">Built for 5–15 seat Claude Code / Copilot Team orgs.</p>
          <ul>
            <li>Up to 15 active developers</li>
            <li>90-day historical retention</li>
            <li>Weekly Slack &amp; Discord spend + budget alerts</li>
            <li>Seat Right-Sizing Advisor ($125 vs $25 savings)</li>
            <li>Priority email support</li>
          </ul>
        </div>
        <a class="btn primary" href="${teamHref}" ${ctx.checkoutTeamUrl?.trim() ? 'target="_blank" rel="noopener"' : ''}>Choose Team ($19/mo)</a>
      </div>

      <div class="tier">
        <div>
          <h2>Hosted Scale</h2>
          <div class="price">$49<span> / month</span></div>
          <p class="muted">For larger engineering orgs &amp; finance reporting.</p>
          <ul>
            <li>Up to 50 active developers</li>
            <li>365-day annual audit retention</li>
            <li>All Team features + finance-ready CSV &amp; MCP</li>
            <li>Multi-project &amp; multi-tool rollups</li>
            <li>Priority onboarding &amp; webhook support</li>
          </ul>
        </div>
        <a class="btn primary" href="${scaleHref}" ${ctx.checkoutScaleUrl?.trim() ? 'target="_blank" rel="noopener"' : ''}>Choose Scale ($49/mo)</a>
      </div>
    </div>

    <div class="card">
      <h2>Frequently Asked Questions</h2>
      <p><strong>What does "api_equivalent_estimate" mean?</strong><br />
      Claude Code and AI CLI OpenTelemetry metrics report estimated API-equivalent cost at list rates rather than official seat invoices. All reports clearly label figures as <code>api_equivalent_estimate</code> so finance teams can compare relative utilization across developers, models, and projects.</p>
      <p><strong>How are global taxes, invoices, and cancellations handled?</strong><br />
      Paid hosted subscriptions are processed via our Merchant of Record (Dodo Payments or Polar.sh), which handles VAT/GST/sales tax calculation, compliant tax invoices, and self-serve cancellation. See our <a href="/refund">14-day Refund Policy</a>.</p>
      <p><strong>Does AgentSpend Ledger read our source code or prompts?</strong><br />
      No. The collector only accepts aggregated OpenTelemetry metric counters (cost and token counts per hour, model, and project) and explicitly recommends setting <code>OTEL_LOGS_EXPORTER=none</code>.</p>
    </div>
  `;

  return renderSiteShell('Pricing', 'pricing', ctx, body);
}

export function renderPrivacyHtml(ctx: SitePageContext): string {
  const brand = escapeHtml(ctx.brandName);
  const email = escapeHtml(ctx.supportEmail);

  const body = `
    <div class="card">
      <h1>Privacy Policy</h1>
      <p class="muted">Last updated: December 13, 2026</p>

      <h2>1. Data We Collect</h2>
      <p>${brand} is designed around strict data minimization. When your team sends OpenTelemetry (OTLP <code>http/json</code>) metrics to our hosted collector, we store only:</p>
      <ul>
        <li>Aggregated hourly cost estimates and token counters (input, output, cache read, cache write)</li>
        <li>Tool identifier (e.g., Claude Code, Copilot, Codex, Gemini CLI), model name, and optional project tag</li>
        <li>Developer identifier: when <strong>Privacy Email Hashing</strong> is enabled (on by default for self-serve workspaces), raw emails are immediately converted to an irreversible SHA-256 hash (<code>dev_&lt;12hex&gt;</code>) before database storage</li>
        <li>Workspace configuration (team name, plan tier, optional budget threshold, and optional Slack/Discord webhook URL)</li>
      </ul>

      <h2>2. Data We Never Collect</h2>
      <p>We never collect prompts, source code, chat transcripts, file contents, or terminal logs. Our generated client config sets <code>OTEL_LOGS_EXPORTER=none</code> by default.</p>

      <h2>3. Infrastructure &amp; Payment Processors</h2>
      <p>Hosted workspaces run on Cloudflare Workers and Cloudflare D1. Payment processing, invoicing, and tax compliance for paid subscriptions are handled by our Merchant of Record (Dodo Payments or Polar.sh); we never store raw credit card numbers.</p>

      <h2>4. Retention &amp; Deletion</h2>
      <p>Hourly metric rollups are automatically pruned according to your plan retention window (30 days on Free, 90 days on Team, 365 days on Scale). To request immediate deletion of your workspace and all associated records, email <a href="mailto:${email}">${email}</a> with your workspace ID.</p>
    </div>
  `;

  return renderSiteShell('Privacy Policy', 'privacy', ctx, body);
}

export function renderTermsHtml(ctx: SitePageContext): string {
  const brand = escapeHtml(ctx.brandName);
  const email = escapeHtml(ctx.supportEmail);

  const body = `
    <div class="card">
      <h1>Terms of Service</h1>
      <p class="muted">Last updated: December 13, 2026</p>

      <h2>1. Service Scope</h2>
      <p>${brand} provides an open-source (MIT-licensed) OpenTelemetry cost-analytics collector and optional hosted subscription plans (Free, Team, Scale) for visualizing team AI coding tool usage.</p>

      <h2>2. Estimate Disclaimer</h2>
      <p>Spend metrics emitted by AI coding tools via OpenTelemetry represent estimated API-equivalent usage (<code>api_equivalent_estimate</code>), not official vendor billing invoices. You are responsible for verifying actual billed amounts with your AI tool providers.</p>

      <h2>3. Subscriptions, Billing &amp; Cancellation</h2>
      <p>Paid plans are billed monthly in USD through our Merchant of Record (Dodo Payments or Polar.sh). Subscriptions renew automatically unless cancelled prior to the next billing date through the customer billing portal or by emailing <a href="mailto:${email}">${email}</a>. Failed renewals enter a brief grace period before downgrading to the Free tier limits.</p>

      <h2>4. Acceptable Use</h2>
      <p>You agree not to send non-metric sensitive personal data, launch denial-of-service floods against shared free endpoints, or attempt to access other workspaces' tokens or data.</p>

      <h2>5. Limitation of Liability</h2>
      <p>The hosted service is provided "as is" without warranties of uninterrupted availability. To the maximum extent permitted by law, total aggregate liability for any claim relating to the hosted service is limited to the subscription fees you paid during the 3 months preceding the claim.</p>

      <h2>6. Contact</h2>
      <p>Questions about these terms may be sent to <a href="mailto:${email}">${email}</a>.</p>
    </div>
  `;

  return renderSiteShell('Terms of Service', 'terms', ctx, body);
}

export function renderRefundHtml(ctx: SitePageContext): string {
  const brand = escapeHtml(ctx.brandName);
  const email = escapeHtml(ctx.supportEmail);

  const body = `
    <div class="card">
      <h1>Refund Policy</h1>
      <p class="muted">Last updated: December 13, 2026</p>

      <h2>14-Day Money-Back Guarantee</h2>
      <p>We want you to be confident in ${brand}. If you purchase a hosted Team ($19/mo) or Scale ($49/mo) plan and it does not fit your team's workflow, you may request a <strong>full 100% refund within 14 calendar days</strong> of your initial subscription charge—no hoops required.</p>

      <h2>Renewals &amp; Cancellations</h2>
      <ul>
        <li>You can cancel your subscription at any time via the Merchant of Record customer portal (Dodo Payments / Polar.sh) so you will not be billed for the next cycle.</li>
        <li>If you were accidentally charged on a renewal within the past 7 days and did not intend to continue, email us and we will happily refund the accidental renewal.</li>
        <li>Refunds are issued back to the original payment method through our Merchant of Record and typically settle within 5–10 business days depending on your card issuer.</li>
      </ul>

      <h2>How to Request a Refund</h2>
      <p>Email <a href="mailto:${email}">${email}</a> with your workspace ID and payment receipt email, and we will process your request within 2 business days.</p>
    </div>
  `;

  return renderSiteShell('Refund Policy', 'refund', ctx, body);
}
