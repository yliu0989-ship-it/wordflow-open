#!/usr/bin/env node
/**
 * Deterministic security & anti-hijacking monitor for WordFlow Open PWA.
 * Supports monitoring multiple deployment origins (Cloudflare Pages + EdgeOne Pages)
 * and appends every patrol run to Google Sheets via Apps Script webhook when configured.
 */

const rawOrigins =
  process.env.TARGET_ORIGINS ||
  process.env.TARGET_ORIGIN ||
  'https://wordflow-open.pages.dev,https://wordflow-open-dpt4nwe1z2cc.edgeone.dev';

const TARGET_ORIGINS = rawOrigins
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const EXPECTED_OWNER = process.env.EXPECTED_OWNER || 'yliu0989-ship-it';
const EXPECTED_REPO = process.env.EXPECTED_REPO || 'wordflow-open';
const EXPECTED_CF_ACTOR = process.env.EXPECTED_CF_ACTOR || '';

const failures = [];
const notes = [];
const httpStatuses = [];
let allHeadersOk = true;
let allAssetsOk = true;
let committerSummary = '未检查';

function fail(message) {
  failures.push(message);
}

function ok(message) {
  notes.push(`OK: ${message}`);
}

async function fetchWithRetry(url, options = {}, attempts = 2) {
  let lastError;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
        ...options,
      });
      return res;
    } catch (err) {
      lastError = err;
      if (i + 1 < attempts) await new Promise((r) => setTimeout(r, 3000));
    }
  }
  throw lastError;
}

function isRelativeOrSameOrigin(rawUrl) {
  const value = rawUrl.trim();
  if (!value) return false;
  if (/^(?:https?:|\/\/|data:|javascript:|blob:)/i.test(value)) return false;
  return true;
}

function shortHost(origin) {
  try {
    return new URL(origin).hostname;
  } catch {
    return origin;
  }
}

async function checkLiveSite(origin) {
  const host = shortHost(origin);
  let res;
  try {
    res = await fetchWithRetry(`${origin}/`);
  } catch (err) {
    httpStatuses.push(`${host}:ERR`);
    allHeadersOk = false;
    allAssetsOk = false;
    fail(`[${host}] Unreachable: ${err instanceof Error ? err.message : String(err)}`);
    return;
  }

  httpStatuses.push(`${host}:${res.status}`);
  if (res.status !== 200) {
    allHeadersOk = false;
    allAssetsOk = false;
    fail(`[${host}] Homepage returned HTTP ${res.status} (expected 200)`);
    return;
  }
  ok(`[${host}] Homepage HTTP 200`);

  const h = res.headers;
  const headerErrorsBefore = failures.length;

  const hsts = h.get('strict-transport-security') || '';
  if (!/max-age=\d+/i.test(hsts) || !/includesubdomains/i.test(hsts)) {
    fail(`[${host}] Missing or weakened Strict-Transport-Security header: "${hsts}"`);
  }

  const csp = h.get('content-security-policy') || '';
  const requiredCspTokens = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'none'",
  ];
  for (const token of requiredCspTokens) {
    if (!csp.includes(token)) {
      fail(`[${host}] CSP header missing required directive: ${token}`);
    }
  }
  if (/unsafe-inline|unsafe-eval/i.test(csp)) {
    fail(`[${host}] CSP header contains forbidden unsafe directive: "${csp}"`);
  }

  const exactHeaders = [
    ['x-frame-options', 'DENY'],
    ['x-content-type-options', 'nosniff'],
    ['referrer-policy', 'no-referrer'],
    ['cross-origin-opener-policy', 'same-origin'],
    ['cross-origin-resource-policy', 'same-origin'],
  ];
  for (const [name, expected] of exactHeaders) {
    const actual = (h.get(name) || '').trim();
    if (actual.toLowerCase() !== expected.toLowerCase()) {
      fail(`[${host}] Header ${name} mismatch: got "${actual}", expected "${expected}"`);
    }
  }

  if (failures.length > headerErrorsBefore) {
    allHeadersOk = false;
  } else {
    ok(`[${host}] All security & anti-hijacking headers intact`);
  }

  const html = await res.text();
  const assetErrorsBefore = failures.length;
  if (!/<title>[^<]*(词间|WordFlow)[^<]*<\/title>/i.test(html)) {
    fail(`[${host}] Homepage <title> no longer matches WordFlow / 词间 (possible defacement)`);
  }

  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const scripts = [...html.matchAll(scriptRegex)];
  if (scripts.length === 0) {
    fail(`[${host}] Homepage contains 0 <script> tags (unexpected HTML response)`);
  }
  for (const match of scripts) {
    const attrs = match[1] || '';
    const body = (match[2] || '').trim();
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (!srcMatch) {
      fail(`[${host}] Detected unauthorized inline <script> without src: "${body.slice(0, 80)}"`);
      continue;
    }
    if (body.length > 0) {
      fail(`[${host}] Detected unexpected inline body inside <script src="${srcMatch[1]}">`);
    }
    if (!isRelativeOrSameOrigin(srcMatch[1])) {
      fail(`[${host}] Detected external third-party script src: "${srcMatch[1]}"`);
    }
  }

  const linkRegex = /<link\b([^>]*)>/gi;
  for (const match of html.matchAll(linkRegex)) {
    const attrs = match[1] || '';
    if (!/\brel\s*=\s*["'][^"']*stylesheet[^"']*["']/i.test(attrs)) continue;
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (hrefMatch && !isRelativeOrSameOrigin(hrefMatch[1])) {
      fail(`[${host}] Detected external third-party stylesheet href: "${hrefMatch[1]}"`);
    }
  }

  const swRes = await fetchWithRetry(`${origin}/sw.js`);
  if (swRes.status !== 200) {
    fail(`[${host}] Service worker /sw.js returned HTTP ${swRes.status}`);
  } else {
    const swText = await swRes.text();
    if (!swText.includes('url.origin !== self.location.origin')) {
      fail(`[${host}] Service worker /sw.js missing same-origin guard (possible SW tampering)`);
    }
  }

  const manifestRes = await fetchWithRetry(`${origin}/manifest.webmanifest`);
  if (manifestRes.status !== 200) {
    fail(`[${host}] Manifest /manifest.webmanifest returned HTTP ${manifestRes.status}`);
  } else {
    const manifest = await manifestRes.json().catch(() => null);
    if (!manifest || typeof manifest.name !== 'string') {
      fail(`[${host}] Manifest /manifest.webmanifest is invalid JSON`);
    }
  }

  if (failures.length > assetErrorsBefore) {
    allAssetsOk = false;
  } else {
    ok(`[${host}] Verified ${scripts.length} same-origin script(s), stylesheets, /sw.js, and manifest`);
  }
}

async function checkGitHubIntegrity() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY || `${EXPECTED_OWNER}/${EXPECTED_REPO}`;
  if (!token) {
    committerSummary = '本地运行未校验';
    notes.push('INFO: GITHUB_TOKEN not set; skipping GitHub API committer check.');
    return null;
  }

  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const res = await fetchWithRetry(`https://api.github.com/repos/${repo}/commits?sha=main&per_page=5`, { headers });
  if (!res.ok) {
    committerSummary = `API错误(${res.status})`;
    fail(`GitHub API commits check failed with HTTP ${res.status}`);
    return null;
  }
  const commits = await res.json();
  if (!Array.isArray(commits) || commits.length === 0) {
    committerSummary = '空提交';
    fail('GitHub API returned no commits on main');
    return null;
  }

  const headSha = commits[0].sha;
  const authors = new Set();
  for (const item of commits) {
    const login = item.author?.login || item.committer?.login || '';
    if (login) authors.add(login);
    if (login && login.toLowerCase() !== EXPECTED_OWNER.toLowerCase()) {
      fail(`Unexpected committer "${login}" found on main at commit ${item.sha?.slice(0, 7)}`);
    }
  }
  committerSummary = [...authors].join(', ') || EXPECTED_OWNER;
  ok(`GitHub main HEAD ${headSha.slice(0, 7)} verified (all recent commits by ${EXPECTED_OWNER})`);
  return headSha;
}

async function checkCloudflareOptional(githubHeadSha) {
  const cfToken = process.env.CLOUDFLARE_API_TOKEN;
  const cfAccount = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!cfToken || !cfAccount) {
    notes.push('INFO: Optional CLOUDFLARE_API_TOKEN/CLOUDFLARE_ACCOUNT_ID not configured; skipped CF API check.');
    return;
  }

  const headers = { Authorization: `Bearer ${cfToken}` };
  const projRes = await fetchWithRetry(
    `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/pages/projects/${EXPECTED_REPO}`,
    { headers },
  );
  if (!projRes.ok) {
    fail(`Cloudflare Pages project check failed with HTTP ${projRes.status}`);
    return;
  }
  const projData = await projRes.json();
  const proj = projData.result;
  if (proj?.source?.config?.owner !== EXPECTED_OWNER || proj?.source?.config?.repo_name !== EXPECTED_REPO) {
    fail(`Cloudflare Pages source repo mismatch: ${proj?.source?.config?.owner}/${proj?.source?.config?.repo_name}`);
  }
  const domains = proj?.domains || [];
  if (domains.some((d) => d !== `${EXPECTED_REPO}.pages.dev`)) {
    fail(`Unexpected custom domains attached to Pages project: ${domains.join(', ')}`);
  }
  const latestCommit = proj?.canonical_deployment?.deployment_trigger?.metadata?.commit_hash;
  if (githubHeadSha && latestCommit && latestCommit !== githubHeadSha) {
    fail(
      `Cloudflare live deployment commit (${latestCommit.slice(0, 7)}) does not match GitHub main HEAD (${githubHeadSha.slice(0, 7)})`,
    );
  } else {
    ok('Cloudflare Pages project source, domains, and deployment commit match GitHub main');
  }

  const since = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  const auditRes = await fetchWithRetry(
    `https://api.cloudflare.com/client/v4/accounts/${cfAccount}/audit_logs?since=${encodeURIComponent(since)}&per_page=20`,
    { headers },
  );
  if (auditRes.ok) {
    const auditData = await auditRes.json();
    const events = Array.isArray(auditData.result) ? auditData.result : [];
    for (const ev of events) {
      const actor = ev.actor?.email || '';
      if (EXPECTED_CF_ACTOR && actor && actor.toLowerCase() !== EXPECTED_CF_ACTOR.toLowerCase()) {
        fail(`Unexpected Cloudflare audit actor "${actor}" performed "${ev.action?.type || 'unknown'}"`);
      }
    }
    ok(`Checked ${events.length} Cloudflare audit log event(s) in the last 2 hours`);
  }
}

async function reportToGoogleDrive(timestamp) {
  const webhookUrl = (process.env.GDRIVE_WEBHOOK_URL || '').trim();
  const webhookSecret = (process.env.GDRIVE_WEBHOOK_SECRET || '').trim();
  if (!webhookUrl) {
    notes.push('INFO: GDRIVE_WEBHOOK_URL not configured; skipping Google Drive patrol log append.');
    return;
  }

  const serverUrl = process.env.GITHUB_SERVER_URL || 'https://github.com';
  const repo = process.env.GITHUB_REPOSITORY || `${EXPECTED_OWNER}/${EXPECTED_REPO}`;
  const runId = process.env.GITHUB_RUN_ID || '';
  const runUrl = runId ? `${serverUrl}/${repo}/actions/runs/${runId}` : `${serverUrl}/${repo}/actions`;

  const row = [
    timestamp,
    failures.length === 0 ? 'PASS' : 'FAIL',
    httpStatuses.join(' | '),
    allHeadersOk ? `双站完好 (${TARGET_ORIGINS.length}站 HSTS/严格CSP/DENY)` : '异常',
    allAssetsOk ? `双站同源脚本/零内联/SW完好` : '异常',
    committerSummary,
    failures.length === 0 ? '无' : failures.join(' | ').slice(0, 500),
    runUrl,
  ];

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: webhookSecret, sheet: '巡检日志', rows: [row] }),
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) {
      notes.push(`WARN: Google Drive webhook returned HTTP ${res.status}`);
    } else {
      ok('Patrol log appended to Google Drive spreadsheet (巡检日志)');
    }
  } catch (err) {
    notes.push(`WARN: Failed to push patrol log to Google Drive: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function main() {
  const timestamp = new Date().toISOString();
  console.log(`=== WordFlow Open Security Monitor (${timestamp}) ===`);
  for (const origin of TARGET_ORIGINS) {
    await checkLiveSite(origin);
  }
  const headSha = await checkGitHubIntegrity();
  await checkCloudflareOptional(headSha);
  await reportToGoogleDrive(timestamp);

  for (const line of notes) console.log(line);

  if (failures.length > 0) {
    console.error('\n!!! SECURITY MONITOR ALERT !!!');
    for (const f of failures) console.error(`- FAIL: ${f}`);
    process.exitCode = 1;
  } else {
    console.log('\nALL SECURITY CHECKS PASSED.');
  }
}

main().catch((err) => {
  console.error('Monitor crashed:', err);
  process.exitCode = 1;
});
