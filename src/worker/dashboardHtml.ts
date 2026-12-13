import type { SitePageContext } from './sitePagesHtml.js';

function escAttr(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] ?? c),
  );
}

export function renderDashboardHtml(publicBaseUrl: string, siteCtx?: SitePageContext): string {
  const safeBase = escAttr(publicBaseUrl.replace(/\/+$/, ''));
  const brand = escAttr(siteCtx?.brandName ?? 'AgentSpend Ledger');
  const repoUrl = escAttr(siteCtx?.githubRepoUrl ?? 'https://github.com/PavanNeerudu/agentspend-ledger');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${brand} — $0/mo Team AI Coding Spend &amp; Seat Right-Sizing</title>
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
      --rose: #fb7185;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: var(--sans);
      line-height: 1.5;
    }
    .wrap { max-width: 1220px; margin: 0 auto; padding: 24px 20px 64px; }
    header {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
      gap: 16px; border-bottom: 1px solid var(--border); padding-bottom: 18px; margin-bottom: 24px;
    }
    .brand h1 { margin: 0; font-size: 24px; letter-spacing: -0.02em; }
    .brand p { margin: 4px 0 0; color: var(--muted); font-size: 13px; }
    .badges { display: flex; flex-wrap: wrap; gap: 8px; }
    .badge {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px;
      border-radius: 999px; font-size: 12px; font-weight: 600;
      background: var(--surface-2); border: 1px solid var(--border); color: var(--text);
    }
    .badge.green { border-color: rgba(52, 211, 153, 0.45); color: var(--emerald); }
    .badge.blue { border-color: rgba(56, 189, 248, 0.45); color: var(--accent); }
    .badge.amber { border-color: rgba(251, 191, 36, 0.45); color: var(--amber); }
    .grid-4 {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 16px; margin-bottom: 24px;
    }
    .grid-2 {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
      gap: 18px; margin-bottom: 24px;
    }
    .card {
      background: var(--surface); border: 1px solid var(--border);
      border-radius: 12px; padding: 18px 20px;
    }
    .card.savings {
      background: linear-gradient(135deg, rgba(16, 185, 129, 0.14), rgba(18, 26, 47, 0.95));
      border-color: rgba(52, 211, 153, 0.45);
    }
    .kpi-label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
    .kpi-value { font-size: 28px; font-weight: 700; margin: 6px 0 4px; letter-spacing: -0.02em; }
    .kpi-sub { font-size: 12px; color: var(--muted); }
    .kpi-value.green { color: var(--emerald); }
    .section-head {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline;
      gap: 8px; margin-bottom: 14px;
    }
    .section-head h2 { margin: 0; font-size: 16px; }
    .section-head span { font-size: 12px; color: var(--muted); }
    .progress-track {
      height: 8px; border-radius: 999px; background: var(--surface-2); overflow: hidden; margin-top: 8px;
    }
    .progress-fill { height: 100%; background: var(--accent); transition: width 0.3s ease; }
    .progress-fill.warn { background: var(--amber); }
    .progress-fill.danger { background: var(--rose); }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid var(--border); }
    th { color: var(--muted); font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    tr:last-child td { border-bottom: none; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .mono { font-family: var(--mono); font-size: 12px; }
    .pill {
      display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 600;
      background: var(--surface-2); border: 1px solid var(--border);
    }
    .pill.premium { color: #c084fc; border-color: rgba(192, 132, 252, 0.4); }
    .pill.standard { color: var(--accent); border-color: rgba(56, 189, 248, 0.35); }
    .pill.reclaim { color: var(--rose); border-color: rgba(251, 113, 133, 0.45); }
    .pill.downgrade { color: var(--emerald); border-color: rgba(52, 211, 153, 0.45); }
    .bar-row { margin-bottom: 11px; }
    .bar-meta { display: flex; justify-content: space-between; font-size: 12px; margin-bottom: 4px; }
    .bar-bg { height: 8px; border-radius: 6px; background: var(--surface-2); overflow: hidden; }
    .bar-fg { height: 100%; border-radius: 6px; background: linear-gradient(90deg, var(--accent), #818cf8); }
    .trend-chart {
      display: flex; align-items: flex-end; gap: 4px; height: 120px; padding-top: 12px;
    }
    .trend-bar {
      flex: 1; background: rgba(56, 189, 248, 0.72); border-radius: 3px 3px 0 0; min-height: 3px;
      position: relative;
    }
    .trend-bar:hover { background: var(--emerald); }
    .tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
    .tab-btn {
      background: var(--surface-2); color: var(--muted); border: 1px solid var(--border);
      padding: 7px 12px; border-radius: 8px; cursor: pointer; font-size: 12px; font-weight: 600;
    }
    .tab-btn.active { background: var(--accent); color: #081224; border-color: var(--accent); }
    .code-wrap { position: relative; }
    pre {
      margin: 0; padding: 14px 16px; border-radius: 10px; background: #070b16;
      border: 1px solid var(--border); overflow-x: auto; font-family: var(--mono);
      font-size: 12px; color: #dbeafe; max-height: 300px;
    }
    .copy-btn {
      position: absolute; top: 10px; right: 10px;
      background: var(--surface-2); color: var(--text); border: 1px solid var(--border);
      padding: 5px 10px; border-radius: 6px; cursor: pointer; font-size: 12px; font-weight: 600;
    }
    .copy-btn:hover { border-color: var(--accent); color: var(--accent); }
    .links-row { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px; font-size: 12px; }
    .links-row a { color: var(--accent); text-decoration: none; }
    .links-row a:hover { text-decoration: underline; }
    .top-nav {
      display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
      gap: 12px; margin-bottom: 18px; padding-bottom: 12px; border-bottom: 1px solid var(--border);
      font-size: 13px;
    }
    .top-nav a { color: var(--muted); text-decoration: none; font-weight: 500; }
    .top-nav a:hover, .top-nav a.active { color: var(--accent); }
    .nav-group { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; }
    .cta-btn {
      background: var(--accent); color: #081224 !important; padding: 6px 12px; border-radius: 8px;
      font-weight: 700 !important; border: none; cursor: pointer; font-size: 12px;
    }
    .ghost-btn {
      background: var(--surface-2); color: var(--text); padding: 6px 12px; border-radius: 8px;
      font-weight: 600; border: 1px solid var(--border); cursor: pointer; font-size: 12px;
    }
    .form-grid {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px;
      align-items: end;
    }
    .field label { display: block; font-size: 11px; color: var(--muted); margin-bottom: 4px; text-transform: uppercase; letter-spacing: 0.04em; }
    .field input[type="text"], .field input[type="number"], .field input[type="password"] {
      width: 100%; background: #070b16; color: var(--text); border: 1px solid var(--border);
      border-radius: 8px; padding: 8px 10px; font-size: 13px; font-family: var(--sans);
    }
    .check-label { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); padding: 8px 0; cursor: pointer; }
    .token-box {
      margin-top: 14px; padding: 14px; border-radius: 10px;
      background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(52, 211, 153, 0.45);
      font-size: 13px; display: none;
    }
    .token-box code {
      font-family: var(--mono); background: #070b16; padding: 3px 6px; border-radius: 6px;
      border: 1px solid var(--border); word-break: break-all; display: inline-block;
    }
    .err-msg { color: var(--rose); font-size: 12px; margin-top: 8px; }
    footer { margin-top: 32px; color: var(--muted); font-size: 12px; text-align: center; }
    footer a { color: var(--muted); text-decoration: none; }
    footer a:hover { color: var(--accent); text-decoration: underline; }
    @media (max-width: 640px) {
      .grid-2 { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="wrap" data-base-url="${safeBase}">
    <nav class="top-nav">
      <div class="nav-group">
        <a href="/" class="active">${brand}</a>
        <a href="/pricing">Pricing</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="/refund">Refunds</a>
        <a href="${repoUrl}" target="_blank" rel="noopener">GitHub (MIT)</a>
      </div>
      <div class="nav-group">
        <button type="button" class="ghost-btn" id="mode-toggle-btn" style="display:none;">Back to 40-Seat Demo</button>
        <a href="#create-workspace" class="cta-btn">Create Free Workspace ($0)</a>
      </div>
    </nav>
    <header>
      <div class="brand">
        <h1>${brand}</h1>
        <p id="org-subtitle">Loading 40-seat Team-plan demo org…</p>
      </div>
      <div class="badges">
        <span class="badge green">$0/mo Cloudflare Worker + D1</span>
        <span class="badge blue">OTLP http/json · Claude Code · Copilot · Codex · Gemini</span>
        <span class="badge amber">Basis: api_equivalent_estimate</span>
      </div>
    </header>

    <section class="card" id="create-workspace" style="margin-bottom:24px;">
      <div class="section-head">
        <h2>Start Tracking Your Team in 60 Seconds (Free up to 3 Seats · $0/mo)</h2>
        <span>Self-serve OTLP collector · Upgrade anytime on <a href="/pricing" style="color:var(--accent);">Pricing</a></span>
      </div>
      <div class="grid-2" style="margin-bottom:0;">
        <form id="register-form">
          <div class="form-grid">
            <div class="field">
              <label for="org-name">Organization Name</label>
              <input id="org-name" type="text" required minlength="2" maxlength="80" placeholder="e.g. Acme Engineering" />
            </div>
            <div class="field">
              <label for="org-budget">Monthly Budget (USD, optional)</label>
              <input id="org-budget" type="number" min="1" step="1" placeholder="e.g. 1500" />
            </div>
          </div>
          <label class="check-label">
            <input id="org-hash-emails" type="checkbox" checked />
            Hash developer emails via SHA-256 (<code>dev_&lt;12hex&gt;</code>) before storage (recommended)
          </label>
          <button type="submit" class="cta-btn" id="register-submit">Create Free Workspace</button>
          <div class="err-msg" id="register-error"></div>
        </form>
        <form id="connect-form">
          <div class="field" style="margin-bottom:10px;">
            <label for="existing-token">Already have an ingest token? View Live Workspace</label>
            <input id="existing-token" type="password" placeholder="Paste asl_live_... token (kept in browser session only)" />
          </div>
          <button type="submit" class="ghost-btn">Load My Live Workspace</button>
          <div class="err-msg" id="connect-error"></div>
        </form>
      </div>
      <div class="token-box" id="created-workspace-box"></div>
    </section>

    <section class="grid-4">
      <div class="card">
        <div class="kpi-label">30-Day API-Eq Spend</div>
        <div class="kpi-value" id="kpi-spend">—</div>
        <div class="kpi-sub" id="kpi-tokens">api_equivalent_estimate</div>
      </div>
      <div class="card">
        <div class="kpi-label">Active / Total Seats</div>
        <div class="kpi-value" id="kpi-seats">—</div>
        <div class="kpi-sub" id="kpi-seat-cost">Monthly seat spend: —</div>
      </div>
      <div class="card">
        <div class="kpi-label">Monthly Budget</div>
        <div class="kpi-value" id="kpi-budget">—</div>
        <div class="progress-track"><div class="progress-fill" id="budget-bar" style="width:0%"></div></div>
        <div class="kpi-sub" id="kpi-budget-status">—</div>
      </div>
      <div class="card savings">
        <div class="kpi-label">Projected Right-Sizing Savings</div>
        <div class="kpi-value green" id="kpi-savings-mo">—</div>
        <div class="kpi-sub" id="kpi-savings-yr">—</div>
      </div>
    </section>

    <section class="card" style="margin-bottom:24px;">
      <div class="section-head">
        <h2>Seat Right-Sizing Advisor (Premium $125 vs Standard $25 + Idle ≥14d)</h2>
        <span id="rightsizing-meta">—</span>
      </div>
      <div class="grid-2" style="margin-bottom:0;">
        <div>
          <h3 style="margin:0 0 8px;font-size:13px;color:var(--emerald);">Downgrade Premium → Standard (&lt;$35/30d spend)</h3>
          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr><th>Developer</th><th class="num">30d Spend</th><th class="num">Save/mo</th><th>Action</th></tr>
              </thead>
              <tbody id="downgrade-rows"></tbody>
            </table>
          </div>
        </div>
        <div>
          <h3 style="margin:0 0 8px;font-size:13px;color:var(--rose);">Unused Idle Seats (≥14 days inactive)</h3>
          <div style="overflow-x:auto;">
            <table>
              <thead>
                <tr><th>Developer</th><th>Tier</th><th class="num">Idle</th><th class="num">Save/mo</th></tr>
              </thead>
              <tbody id="idle-rows"></tbody>
            </table>
          </div>
        </div>
      </div>
    </section>

    <section class="card" style="margin-bottom:24px;">
      <div class="section-head">
        <h2>Daily Spend Trend (Last 30 Days · API-Equivalent Estimate)</h2>
        <span id="trend-range">—</span>
      </div>
      <div class="trend-chart" id="trend-chart"></div>
    </section>

    <section class="grid-2">
      <div class="card">
        <div class="section-head">
          <h2>Spend by Model</h2>
          <span>api_equivalent_estimate</span>
        </div>
        <div id="model-bars"></div>
      </div>
      <div class="card">
        <div class="section-head">
          <h2>Spend by Project</h2>
          <span>Active developers &amp; share</span>
        </div>
        <div id="project-bars"></div>
      </div>
    </section>

    <section class="card" style="margin-bottom:24px;">
      <div class="section-head">
        <h2>Top Developers (30-Day Rolling)</h2>
        <span>OAuth Team-plan &amp; multi-tool visibility</span>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Developer</th>
              <th>Seat Tier</th>
              <th>Tools</th>
              <th>Top Model</th>
              <th class="num">Total Tokens</th>
              <th class="num">30d API-Eq Cost</th>
            </tr>
          </thead>
          <tbody id="top-users-rows"></tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <div class="section-head">
        <h2>Zero-Friction Setup &amp; Integrations</h2>
        <span>One-click copy · No Google OAuth/CASA required</span>
      </div>
      <div class="tabs">
        <button class="tab-btn active" data-tab="claude">Claude Code managed-settings.json</button>
        <button class="tab-btn" data-tab="sheets">Google Sheets IMPORTDATA</button>
        <button class="tab-btn" data-tab="mcp">Read-Only MCP Config</button>
        <button class="tab-btn" data-tab="shell">Codex / Gemini / Copilot Env</button>
      </div>
      <div class="code-wrap">
        <button class="copy-btn" id="copy-btn" type="button">Copy</button>
        <pre id="snippet-code">Loading configuration snippets…</pre>
      </div>
      <div class="links-row" id="csv-links-row">
        <a id="link-summary-csv" href="/t/demo/summary.csv" target="_blank" rel="noopener">Preview summary.csv</a>
        <a id="link-users-csv" href="/t/demo/users.csv" target="_blank" rel="noopener">Preview users.csv</a>
        <a id="link-daily-csv" href="/t/demo/daily.csv" target="_blank" rel="noopener">Preview daily.csv</a>
        <a href="/api/demo/summary" target="_blank" rel="noopener">Raw Demo JSON API</a>
      </div>
    </section>

    <footer>
      ${brand} · Open-Source MIT Self-Host or Hosted Team ($19/mo) / Scale ($49/mo) ·
      <a href="/pricing">Pricing</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/refund">Refunds</a>
    </footer>
  </div>

  <script>
    (function () {
      const fmtUsd = (n) => '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const fmtInt = (n) => Number(n || 0).toLocaleString('en-US');
      const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

      let snippets = {};
      let activeTab = 'claude';

      function setSnippet(tab) {
        activeTab = tab;
        document.querySelectorAll('.tab-btn').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-tab') === tab);
        });
        document.getElementById('snippet-code').textContent = snippets[tab] || '';
      }

      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => setSnippet(btn.getAttribute('data-tab')));
      });

      document.getElementById('copy-btn').addEventListener('click', async () => {
        const text = document.getElementById('snippet-code').textContent || '';
        try {
          await navigator.clipboard.writeText(text);
          const btn = document.getElementById('copy-btn');
          btn.textContent = 'Copied!';
          setTimeout(() => (btn.textContent = 'Copy'), 1500);
        } catch {
          // Fallback ignored in headless browsers
        }
      });

      function renderPayload(data, isLiveWorkspace) {
        const { summary, topUsers, byModel, byProject, dailyTrend, rightsizing, configs, shareToken } = data;
        document.getElementById('mode-toggle-btn').style.display = isLiveWorkspace ? 'inline-block' : 'none';
        document.getElementById('org-subtitle').textContent =
          summary.teamName + ' · Plan: ' + summary.plan.toUpperCase() + ' · Window: last ' + summary.windowDays + ' days' +
          (isLiveWorkspace ? ' (Live Workspace)' : ' (Demo Org)');

        document.getElementById('kpi-spend').textContent = fmtUsd(summary.totalCostUsd);
        document.getElementById('kpi-tokens').textContent =
          fmtInt(summary.totalTokens) + ' tokens (' + summary.basis + ')';

        document.getElementById('kpi-seats').textContent = summary.activeSeats + ' / ' + summary.totalSeats;
        document.getElementById('kpi-seat-cost').textContent =
          'Current seats: ' + fmtUsd(rightsizing.currentMonthlySeatCostUsd) + '/mo → Optimized: ' + fmtUsd(rightsizing.optimizedMonthlySeatCostUsd) + '/mo';

        const ba = summary.budgetAlert;
        document.getElementById('kpi-budget').textContent =
          ba.monthlyBudgetUsd ? ba.usedPct.toFixed(1) + '%' : 'Not set';
        const bar = document.getElementById('budget-bar');
        bar.className = 'progress-fill';
        bar.style.width = Math.min(100, ba.usedPct || 0) + '%';
        if (ba.level === 'exceeded_100') bar.classList.add('danger');
        else if (ba.level === 'warning_80') bar.classList.add('warn');
        document.getElementById('kpi-budget-status').textContent =
          ba.monthlyBudgetUsd ? fmtUsd(ba.monthlySpendUsd) + ' of ' + fmtUsd(ba.monthlyBudgetUsd) + ' (' + ba.level + ')' : 'Configure monthly_budget_usd';

        document.getElementById('kpi-savings-mo').textContent = fmtUsd(rightsizing.totalProjectedMonthlySavingsUsd) + '/mo';
        document.getElementById('kpi-savings-yr').textContent =
          fmtUsd(rightsizing.totalProjectedAnnualSavingsUsd) + '/yr (' +
          rightsizing.downgradeCandidates.length + ' downgrades + ' +
          rightsizing.idleSeats.length + ' idle reclaims)';

        document.getElementById('rightsizing-meta').textContent =
          rightsizing.premiumSeats + ' Premium + ' + rightsizing.standardSeats + ' Standard seats analyzed';

        document.getElementById('downgrade-rows').innerHTML = rightsizing.downgradeCandidates.length
          ? rightsizing.downgradeCandidates.map((c) =>
              '<tr><td class="mono">' + esc(c.displayLabel) + '</td>' +
              '<td class="num">' + fmtUsd(c.spend30dUsd) + '</td>' +
              '<td class="num" style="color:var(--emerald);font-weight:600;">' + fmtUsd(c.projectedMonthlySavingsUsd) + '</td>' +
              '<td><span class="pill downgrade">→ Standard</span></td></tr>'
            ).join('')
          : '<tr><td colspan="4" style="color:var(--muted);">No downgrade candidates yet.</td></tr>';

        document.getElementById('idle-rows').innerHTML = rightsizing.idleSeats.length
          ? rightsizing.idleSeats.map((s) =>
              '<tr><td class="mono">' + esc(s.displayLabel) + '</td>' +
              '<td><span class="pill ' + esc(s.seatTier) + '">' + esc(s.seatTier) + '</span></td>' +
              '<td class="num">' + esc(s.daysIdle) + 'd</td>' +
              '<td class="num" style="color:var(--rose);font-weight:600;">' + fmtUsd(s.monthlySeatCostUsd) + '</td></tr>'
            ).join('')
          : '<tr><td colspan="4" style="color:var(--muted);">No idle seats detected.</td></tr>';

        const maxDaily = Math.max(1, ...dailyTrend.map((d) => d.costUsd));
        document.getElementById('trend-range').textContent =
          dailyTrend.length ? dailyTrend[0].date + ' → ' + dailyTrend[dailyTrend.length - 1].date : 'Awaiting first OTLP payload';
        document.getElementById('trend-chart').innerHTML = dailyTrend.map((d) => {
          const pct = Math.max(3, Math.round((d.costUsd / maxDaily) * 100));
          return '<div class="trend-bar" style="height:' + pct + '%" title="' + esc(d.date + ': ' + fmtUsd(d.costUsd) + ' (' + d.activeUsers + ' active devs)') + '"></div>';
        }).join('');

        document.getElementById('model-bars').innerHTML = byModel.length
          ? byModel.map((m) =>
              '<div class="bar-row"><div class="bar-meta"><span class="mono">' + esc(m.model) +
              '</span><span>' + fmtUsd(m.costUsd) + ' (' + m.sharePct.toFixed(1) + '%)</span></div>' +
              '<div class="bar-bg"><div class="bar-fg" style="width:' + Math.min(100, m.sharePct) + '%"></div></div></div>'
            ).join('')
          : '<p style="color:var(--muted);font-size:13px;">No model metrics ingested yet.</p>';

        document.getElementById('project-bars').innerHTML = byProject.length
          ? byProject.slice(0, 8).map((p) =>
              '<div class="bar-row"><div class="bar-meta"><span class="mono">' + esc(p.project) +
              '</span><span>' + fmtUsd(p.costUsd) + ' · ' + p.activeUsers + ' devs (' + p.sharePct.toFixed(1) + '%)</span></div>' +
              '<div class="bar-bg"><div class="bar-fg" style="width:' + Math.min(100, p.sharePct) + '%"></div></div></div>'
            ).join('')
          : '<p style="color:var(--muted);font-size:13px;">No project metrics ingested yet.</p>';

        document.getElementById('top-users-rows').innerHTML = topUsers.length
          ? topUsers.map((u) =>
              '<tr><td class="mono">' + esc(u.displayLabel) + '</td>' +
              '<td><span class="pill ' + esc(u.seatTier) + '">' + esc(u.seatTier) + '</span></td>' +
              '<td class="mono">' + esc(u.tools.join(', ')) + '</td>' +
              '<td class="mono">' + esc(u.topModel) + '</td>' +
              '<td class="num">' + fmtInt(u.totalTokens) + '</td>' +
              '<td class="num" style="font-weight:600;">' + fmtUsd(u.costUsd) + '</td></tr>'
            ).join('')
          : '<tr><td colspan="6" style="color:var(--muted);">Send your first OTLP payload to populate developer rows.</td></tr>';

        const tok = encodeURIComponent(shareToken || 'demo');
        document.getElementById('link-summary-csv').href = '/t/' + tok + '/summary.csv';
        document.getElementById('link-users-csv').href = '/t/' + tok + '/users.csv';
        document.getElementById('link-daily-csv').href = '/t/' + tok + '/daily.csv';

        snippets = {
          claude: JSON.stringify(configs.managedSettings, null, 2),
          sheets: [
            '# Paste into cell A1 of three tabs in Google Sheets (Zero OAuth / Zero CASA):',
            'Summary tab: ' + configs.sheets.summaryFormula,
            'Users tab:   ' + configs.sheets.usersFormula,
            'Daily tab:   ' + configs.sheets.dailyFormula,
          ].join('\\n'),
          mcp: JSON.stringify(configs.mcpConfig, null, 2),
          shell: configs.shellExports,
        };
        setSnippet(activeTab);
      }

      function loadDemo() {
        try { sessionStorage.removeItem('asl_token'); } catch {}
        fetch('/api/demo/summary')
          .then((r) => r.json())
          .then((data) => renderPayload(data, false))
          .catch((err) => {
            document.getElementById('org-subtitle').textContent = 'Error loading demo analytics: ' + err;
          });
      }

      async function loadWorkspace(token) {
        const res = await fetch('/api/team/summary', {
          headers: { Authorization: 'Bearer ' + token },
        });
        if (!res.ok) {
          throw new Error('Invalid token or workspace not found (HTTP ' + res.status + ')');
        }
        const data = await res.json();
        renderPayload(data, true);
      }

      document.getElementById('mode-toggle-btn').addEventListener('click', loadDemo);

      document.getElementById('register-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('register-error');
        const boxEl = document.getElementById('created-workspace-box');
        errEl.textContent = '';
        const name = document.getElementById('org-name').value.trim();
        const budgetRaw = document.getElementById('org-budget').value.trim();
        const hashEmails = document.getElementById('org-hash-emails').checked;
        const body = {
          name,
          hashEmails,
          monthlyBudgetUsd: budgetRaw ? Number(budgetRaw) : null,
        };
        try {
          const res = await fetch('/api/teams/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          const data = await res.json();
          if (!res.ok) {
            errEl.textContent = data.error || 'Could not create workspace';
            return;
          }
          try { sessionStorage.setItem('asl_token', data.ingestToken); } catch {}
          boxEl.style.display = 'block';
          boxEl.innerHTML =
            '<strong>Workspace created (' + esc(data.teamId) + ') — copy your one-time ingest token now:</strong><br/>' +
            '<div style="margin:8px 0;"><code>' + esc(data.ingestToken) + '</code></div>' +
            '<div>Smoke-test command: <code>' + esc(data.testIngestCommand) + '</code></div>';
          await loadWorkspace(data.ingestToken);
          snippets = {
            claude: JSON.stringify(data.configs.managedSettings, null, 2),
            sheets: [
              '# Paste into cell A1 of three tabs in Google Sheets (Zero OAuth / Zero CASA):',
              'Summary tab: ' + data.configs.sheets.summaryFormula,
              'Users tab:   ' + data.configs.sheets.usersFormula,
              'Daily tab:   ' + data.configs.sheets.dailyFormula,
            ].join('\\n'),
            mcp: JSON.stringify(data.configs.mcpConfig, null, 2),
            shell: data.configs.shellExports,
          };
          setSnippet('claude');
        } catch (err) {
          errEl.textContent = 'Request failed: ' + err;
        }
      });

      document.getElementById('connect-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('connect-error');
        errEl.textContent = '';
        const token = document.getElementById('existing-token').value.trim();
        if (!token) {
          errEl.textContent = 'Paste your Bearer ingest token first.';
          return;
        }
        try {
          await loadWorkspace(token);
          try { sessionStorage.setItem('asl_token', token); } catch {}
        } catch (err) {
          errEl.textContent = String(err.message || err);
        }
      });

      let saved = '';
      try { saved = sessionStorage.getItem('asl_token') || ''; } catch {}
      if (saved) {
        loadWorkspace(saved).catch(loadDemo);
      } else {
        loadDemo();
      }
    })();
  </script>
</body>
</html>`;
}
