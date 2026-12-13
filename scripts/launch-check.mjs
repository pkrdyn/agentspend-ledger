#!/usr/bin/env node
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const wranglerToml = readFileSync(resolve(root, 'wrangler.toml'), 'utf8');
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));

function checkCmd(cmd) {
  try {
    const out = execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    return { ok: true, out };
  } catch (err) {
    const msg = (err.stderr || err.stdout || err.message || '').toString().trim();
    return { ok: false, out: msg };
  }
}

console.log('=== AgentSpend Ledger — Launch Preflight Check ===\n');

const checks = [];

const hasDbId = !wranglerToml.includes('REPLACE_WITH_YOUR_D1_DATABASE_ID');
checks.push({
  name: 'wrangler.toml D1 database_id configured',
  ok: hasDbId,
  fix: 'Run: npx wrangler d1 create agentspend-db  (then paste database_id into wrangler.toml)',
});

const hasPublicUrl = !wranglerToml.includes('your-subdomain.workers.dev');
checks.push({
  name: 'wrangler.toml PUBLIC_BASE_URL updated',
  ok: hasPublicUrl,
  fix: 'Set PUBLIC_BASE_URL in wrangler.toml to your real https://agentspend-ledger.<subdomain>.workers.dev URL',
});

const hasSupportEmail = !wranglerToml.includes('support@agentspend-ledger.example');
checks.push({
  name: 'wrangler.toml SUPPORT_EMAIL set (required for Dodo/Polar MoR review)',
  ok: hasSupportEmail,
  fix: 'Set SUPPORT_EMAIL in wrangler.toml to a monitored email before submitting to Dodo Payments / Polar.sh',
});

const wranglerAuth = checkCmd('npx --no-install wrangler whoami');
const isWranglerLoggedIn = wranglerAuth.ok && !wranglerAuth.out.includes('not authenticated');
checks.push({
  name: 'Cloudflare Wrangler authenticated',
  ok: isWranglerLoggedIn,
  fix: 'Run: npx wrangler login',
});

const npmAuth = checkCmd('npm whoami');
checks.push({
  name: `npm authenticated (package: ${pkg.name})`,
  ok: npmAuth.ok,
  fix: 'Run: npm login  (then: npm publish --access public)',
});

const gitRemote = checkCmd('git remote -v');
checks.push({
  name: 'GitHub remote origin configured',
  ok: gitRemote.ok && gitRemote.out.includes('origin'),
  fix: 'Create repo on GitHub, then run: git remote add origin <repo-url> && git push -u origin main',
});

let failed = 0;
for (const c of checks) {
  const icon = c.ok ? '[PASS]' : '[TODO]';
  console.log(`${icon} ${c.name}`);
  if (!c.ok) {
    failed++;
    console.log(`       -> ${c.fix}`);
  }
}

console.log('');
if (failed === 0) {
  console.log('All launch prerequisites look ready! Run: npm run db:migrate:remote && npm run deploy');
} else {
  console.log(`${failed} item(s) still need your one-time account setup. See LAUNCH_PLAYBOOK.md for step-by-step details.`);
}
