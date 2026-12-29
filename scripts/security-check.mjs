#!/usr/bin/env node
/**
 * Deterministic security & anti-hijacking monitor for WordFlow Open PWA.
 * Designed to run on a schedule in GitHub Actions (zero external dependencies).
 * Optionally pushes every patrol result row to Google Sheets via Apps Script webhook.
 */

const TARGET_ORIGIN = (process.env.TARGET_ORIGIN || 'https://wordflow-open.pages.dev').replace(/\/+$/, '');
const EXPECTED_OWNER = process.env.EXPECTED_OWNER || 'yliu0989-ship-it';
const EXPECTED_REPO = process.env.EXPECTED_REPO || 'wordflow-open';
const EXPECTED_CF_ACTOR = process.env.EXPECTED_CF_ACTOR || '';

const failures = [];
const notes = [];
const summary = {
  httpStatus: 'ERR',
  headers: '未检查',
  scriptsAndSw: '未检查',
  committer: '未检查',
};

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

async function checkLiveSite() {
  const res = await fetchWithRetry(`${TARGET_ORIGIN}/`);
  summary.httpStatus = String(res.status);
  if (res.status !== 200) {
    fail(`Homepage returned HTTP ${res.status} (expected 200)`);
    return;
  }
  ok(`Homepage HTTP 200 at ${TARGET_ORIGIN}/`);

  const h = res.headers;
  const headerErrorsBefore = failures.length;

  const hsts = h.get('strict-transport-security') || '';
  if (!/max-age=\d+/i.test(hsts) || !/includesubdomains/i.test(hsts)) {
    fail(`Missing or weakened Strict-Transport-Security header: "${hsts}"`);
  } else {
    ok('HSTS header intact');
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
      fail(`CSP header missing required directive: ${token}`);
    }
  }
  if (/unsafe-inline|unsafe-eval/i.test(csp)) {
    fail(`CSP header contains forbidden unsafe directive: "${csp}"`);
  } else if (csp) {
    ok('Strict CSP header intact (no unsafe-inline / unsafe-eval)');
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
      fail(`Header ${name} mismatch: got "${actual}", expected "${expected}"`);
    }
  }
  summary.headers = failures.length === headerErrorsBefore ? '完好 (HSTS/严格CSP/DENY)' : '异常';
  ok('Anti-clickjacking & isolation headers intact');

  const html = await res.text();
  const assetErrorsBefore = failures.length;
  if (!/<title>[^<]*(词间|WordFlow)[^<]*<\/title>/i.test(html)) {
    fail('Homepage <title> no longer matches WordFlow / 词间 (possible defacement)');
  } else {
    ok('Homepage title intact');
  }

  const scriptRegex = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  const scripts = [...html.matchAll(scriptRegex)];
  if (scripts.length === 0) {
    fail('Homepage contains 0 <script> tags (unexpected HTML response)');
  }
  for (const match of scripts) {
    const attrs = match[1] || '';
    const body = (match[2] || '').trim();
    const srcMatch = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (!srcMatch) {
      fail(`Detected unauthorized inline <script> without src: "${body.slice(0, 80)}"`);
      continue;
    }
    if (body.length > 0) {
      fail(`Detected unexpected inline body inside <script src="${srcMatch[1]}">`);
    }
    if (!isRelativeOrSameOrigin(srcMatch[1])) {
      fail(`Detected external third-party script src: "${srcMatch[1]}"`);
    }
  }
  ok(`Verified ${scripts.length} script tag(s) are strictly same-origin with zero inline code`);

  const linkRegex = /<link\b([^>]*)>/gi;
  for (const match of html.matchAll(linkRegex)) {
    const attrs = match[1] || '';
    if (!/\brel\s*=\s*["'][^"']*stylesheet[^"']*["']/i.test(attrs)) continue;
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i);
    if (hrefMatch && !isRelativeOrSameOrigin(hrefMatch[1])) {
      fail(`Detected external third-party stylesheet href: "${hrefMatch[1]}"`);
    }
  }
  ok('Verified stylesheets are strictly same-origin');

  const swRes = await fetchWithRetry(`${TARGET_ORIGIN}/sw.js`);
  if (swRes.status !== 200) {
    fail(`Service worker /sw.js returned HTTP ${swRes.status}`);
  } else {
    const swText = await swRes.text();
    if (!swText.includes('url.origin !== self.location.origin')) {
      fail('Service worker /sw.js missing same-origin guard (possible SW tampering)');
    } else {
      ok('Service worker /sw.js intact');
    }
  }

  const manifestRes = await fetchWithRetry(`${TARGET_ORIGIN}/manifest.webmanifest`);
  if (manifestRes.status !== 200) {
    fail(`Manifest /manifest.webmanifest returned HTTP ${manifestRes.status}`);
  } else {
    const manifest = await manifestRes.json().catch(() => null);
    if (!manifest || typeof manifest.name !== 'string') {
      fail('Manifest /manifest.webmanifest is invalid JSON');
    } else {
      ok('PWA manifest intact');
    }
  }

  summary.scriptsAndSw =
    failures.length === assetErrorsBefore ? `${scripts.length}同源脚本/零内联/SW完好` : '异常';
}

async function checkGitHubIntegrity() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY || `${EXPECTED_OWNER}/${EXPECTED_REPO}`;
  if (!token) {
    summary.committer = '本地运行未校验';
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
    summary.committer = `API错误(${res.status})`;
    fail(`GitHub API commits check failed with HTTP ${res.status}`);
    return null;
  }
  const commits = await res.json();
  if (!Array.isArray(commits) || commits.length === 0) {
    summary.committer = '空提交';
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
  summary.committer = [...authors].join(', ') || EXPECTED_OWNER;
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
    summary.httpStatus,
    summary.headers,
    summary.scriptsAndSw,
    summary.committer,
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
  await checkLiveSite();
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
