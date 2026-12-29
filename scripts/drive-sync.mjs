#!/usr/bin/env node
/**
 * Syncs GitHub project modifications (pushes) and user feedback (issues, comments, PRs)
 * into the owner's Google Drive spreadsheet via a Google Apps Script webhook.
 */

import fs from 'node:fs';

const webhookUrl = (process.env.GDRIVE_WEBHOOK_URL || '').trim();
const webhookSecret = (process.env.GDRIVE_WEBHOOK_SECRET || '').trim();
const eventName = process.env.GITHUB_EVENT_NAME || '';
const eventPath = process.env.GITHUB_EVENT_PATH || '';

function classifyCommit(message) {
  const first = (message || '').split('\n')[0].trim();
  if (/^feat[:(]/i.test(first)) return '新功能';
  if (/^fix[:(]/i.test(first)) return '修复';
  if (/^ci[:(]/i.test(first)) return '安全/CI';
  if (/^docs?[:(]/i.test(first)) return '文档';
  if (/^refactor[:(]/i.test(first)) return '重构';
  return '修改';
}

function buildPayload(event, name) {
  const now = new Date().toISOString();

  if (name === 'push') {
    const commits = Array.isArray(event.commits) ? event.commits : [];
    const rows = commits.map((c) => {
      const sha = String(c.id || '').slice(0, 7);
      const author = c.author?.username || c.author?.name || event.pusher?.name || 'unknown';
      const msg = String(c.message || '').split('\n')[0].slice(0, 200);
      return [c.timestamp || now, sha, author, msg, classifyCommit(msg), c.url || event.compare || ''];
    });
    return rows.length ? { sheet: '项目修改记录', rows } : null;
  }

  if (name === 'issues' && event.issue) {
    const issue = event.issue;
    const labels = (issue.labels || []).map((l) => l.name).filter(Boolean).join(', ') || '无';
    const row = [
      issue.updated_at || issue.created_at || now,
      `Issue (${event.action || 'event'})`,
      `#${issue.number}`,
      String(issue.title || '').slice(0, 200),
      issue.user?.login || 'unknown',
      issue.state || 'open',
      labels,
      issue.html_url || '',
      '',
    ];
    return { sheet: 'GitHub用户反馈', rows: [row] };
  }

  if (name === 'issue_comment' && event.comment && event.issue) {
    const comment = event.comment;
    const issue = event.issue;
    const snippet = String(comment.body || '').replace(/\s+/g, ' ').trim().slice(0, 180);
    const row = [
      comment.created_at || now,
      issue.pull_request ? 'PR 评论' : 'Issue 评论',
      `#${issue.number}`,
      `${String(issue.title || '').slice(0, 80)} — ${snippet}`,
      comment.user?.login || 'unknown',
      issue.state || 'open',
      'comment',
      comment.html_url || issue.html_url || '',
      '',
    ];
    return { sheet: 'GitHub用户反馈', rows: [row] };
  }

  if (name === 'pull_request' && event.pull_request) {
    const pr = event.pull_request;
    const labels = (pr.labels || []).map((l) => l.name).filter(Boolean).join(', ') || '无';
    const status = pr.merged ? 'merged' : pr.state || 'open';
    const row = [
      pr.updated_at || pr.created_at || now,
      `PR (${event.action || 'event'})`,
      `#${pr.number}`,
      String(pr.title || '').slice(0, 200),
      pr.user?.login || 'unknown',
      status,
      labels,
      pr.html_url || '',
      '',
    ];
    return { sheet: 'GitHub用户反馈', rows: [row] };
  }

  return null;
}

async function main() {
  if (!webhookUrl) {
    console.log('INFO: GDRIVE_WEBHOOK_URL secret is not configured yet; skipping Google Drive sync.');
    return;
  }
  if (!eventPath || !fs.existsSync(eventPath)) {
    console.log('INFO: No GITHUB_EVENT_PATH found; nothing to sync.');
    return;
  }

  const event = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  const payload = buildPayload(event, eventName);
  if (!payload) {
    console.log(`INFO: Event "${eventName}" produced no rows to sync.`);
    return;
  }

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ secret: webhookSecret, ...payload }),
    redirect: 'follow',
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`Google Drive webhook failed with HTTP ${res.status}`);
  }
  console.log(`OK: Synced ${payload.rows.length} row(s) to Google Drive tab "${payload.sheet}".`);
}

main().catch((err) => {
  console.error('Drive sync error:', err);
  process.exitCode = 1;
});
