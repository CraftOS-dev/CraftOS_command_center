/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for product_ext.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// GET /xapi/products/{id}/github/overview
function githubOverview(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const I = require(`${__hooks}/lib_integrations.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  // V1 normalize_repo: accept owner/repo, GitHub URLs, SSH remotes -> owner/repo.
  const normalizeRepo = (value) => {
    let v = String(value || '').trim();
    if (!v) return '';
    v = v.replace(/^git@github\.com:/i, '');
    v = v.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com[/:]/i, '');
    v = v.replace(/^\/+|\/+$/g, '');
    if (v.toLowerCase().endsWith('.git')) v = v.slice(0, -4);
    const parts = v.split('/').filter((s) => s);
    return parts.length >= 2 ? parts.slice(0, 2).join('/') : v;
  };
  const unavailable = (reason) => e.json(200, { available: false, reason: reason });

  const id = e.request.pathValue('id');
  let prod;
  try { prod = e.app.findRecordById('products', id); } catch (err) { return e.json(404, { detail: 'Product not found' }); }
  const repo = normalizeRepo(prod.get('github_repo'));
  if (!repo || repo.indexOf('/') < 0) return unavailable('no_repo');
  if (!I.isAvailable()) return unavailable('bridge_unavailable');

  const info = require(`${__hooks}/lib_github.js`).get(e.app, `https://api.github.com/repos/${repo}`);
  if (!info || info.status !== 200) return unavailable('github_' + (info ? info.status : 'error'));
  const d = info.data || {};

  let readmeMd = '';
  const readme = require(`${__hooks}/lib_github.js`).get(e.app, `https://api.github.com/repos/${repo}/readme`);
  if (readme && readme.status === 200) {
    const rdata = readme.data;
    if (typeof rdata === 'string') {
      readmeMd = rdata;
    } else if (rdata && typeof rdata === 'object' && rdata.content) {
      try {
        // base64 -> utf-8 (defensive; raw+json normally yields a string)
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        const s = String(rdata.content).replace(/[^A-Za-z0-9+/=]/g, '');
        const bytes = [];
        for (let i = 0; i < s.length; i += 4) {
          const e1 = chars.indexOf(s[i]);
          const e2 = chars.indexOf(s[i + 1]);
          const e3 = chars.indexOf(s[i + 2]);
          const e4 = chars.indexOf(s[i + 3]);
          const n = (e1 << 18) | (e2 << 12) | ((e3 & 63) << 6) | (e4 & 63);
          bytes.push((n >> 16) & 0xff);
          if (s[i + 2] !== '=' && e3 >= 0) bytes.push((n >> 8) & 0xff);
          if (s[i + 3] !== '=' && e4 >= 0) bytes.push(n & 0xff);
        }
        // decode utf-8 byte sequence
        let out = '', j = 0;
        while (j < bytes.length) {
          const c = bytes[j++];
          if (c < 0x80) { out += String.fromCharCode(c); }
          else if (c < 0xe0) { out += String.fromCharCode(((c & 0x1f) << 6) | (bytes[j++] & 0x3f)); }
          else if (c < 0xf0) { out += String.fromCharCode(((c & 0x0f) << 12) | ((bytes[j++] & 0x3f) << 6) | (bytes[j++] & 0x3f)); }
          else { const cp = ((c & 0x07) << 18) | ((bytes[j++] & 0x3f) << 12) | ((bytes[j++] & 0x3f) << 6) | (bytes[j++] & 0x3f); const off = cp - 0x10000; out += String.fromCharCode(0xd800 + (off >> 10), 0xdc00 + (off & 0x3ff)); }
        }
        readmeMd = out;
      } catch (err) { readmeMd = ''; }
    }
  }

  return e.json(200, {
    available: true,
    repo: repo,
    url: d.html_url || `https://github.com/${repo}`,
    description: d.description || '',
    stars: d.stargazers_count || 0,
    forks: d.forks_count || 0,
    openIssues: d.open_issues_count || 0,
    defaultBranch: d.default_branch || 'main',
    readme: String(readmeMd).slice(0, 60000),
  });
}

// GET /xapi/products/{id}/github/issues
function githubIssues(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const I = require(`${__hooks}/lib_integrations.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const normalizeRepo = (value) => {
    let v = String(value || '').trim();
    if (!v) return '';
    v = v.replace(/^git@github\.com:/i, '');
    v = v.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com[/:]/i, '');
    v = v.replace(/^\/+|\/+$/g, '');
    if (v.toLowerCase().endsWith('.git')) v = v.slice(0, -4);
    const parts = v.split('/').filter((s) => s);
    return parts.length >= 2 ? parts.slice(0, 2).join('/') : v;
  };
  const normIssue = (it) => ({
    number: it.number,
    title: it.title || '',
    state: it.state || 'open',
    isPull: Object.prototype.hasOwnProperty.call(it, 'pull_request'),
    assignee: (it.assignee && it.assignee.login) || '',
    author: (it.user && it.user.login) || '',
    labels: (it.labels || []).filter((l) => l && typeof l === 'object').map((l) => ({ name: l.name || '', color: l.color || '737373' })),
    comments: it.comments || 0,
    url: it.html_url || '',
    updatedAt: it.updated_at || '',
    closedAt: it.closed_at || '',
  });
  const unavailable = (reason) => e.json(200, { available: false, reason: reason });

  const id = e.request.pathValue('id');
  let prod;
  try { prod = e.app.findRecordById('products', id); } catch (err) { return e.json(404, { detail: 'Product not found' }); }
  const repo = normalizeRepo(prod.get('github_repo'));
  if (!repo) return unavailable('no_repo');
  if (!I.isAvailable()) return unavailable('bridge_unavailable');

  const out = { available: true, open: [], closed: [] };
  const opened = require(`${__hooks}/lib_github.js`).get(e.app, `https://api.github.com/repos/${repo}/issues?state=open&per_page=60&sort=updated`);
  // Refused with nothing stored: say so, rather than an empty list the page
  // would take as "no open issues" and store over the last good one.
  if (!opened || opened.status !== 200) return unavailable('github_' + (opened ? opened.status : 'error'));
  out.open = (opened.data || []).filter((i) => !Object.prototype.hasOwnProperty.call(i, 'pull_request')).map(normIssue);
  const closed = require(`${__hooks}/lib_github.js`).get(e.app, `https://api.github.com/repos/${repo}/issues?state=closed&per_page=25&sort=updated`);
  if (closed && closed.status === 200) {
    out.closed = (closed.data || []).filter((i) => !Object.prototype.hasOwnProperty.call(i, 'pull_request')).map(normIssue);
  }
  return e.json(200, out);
}

// GET /xapi/products/{id}/github/pulls
function githubPulls(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const I = require(`${__hooks}/lib_integrations.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const normalizeRepo = (value) => {
    let v = String(value || '').trim();
    if (!v) return '';
    v = v.replace(/^git@github\.com:/i, '');
    v = v.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com[/:]/i, '');
    v = v.replace(/^\/+|\/+$/g, '');
    if (v.toLowerCase().endsWith('.git')) v = v.slice(0, -4);
    const parts = v.split('/').filter((s) => s);
    return parts.length >= 2 ? parts.slice(0, 2).join('/') : v;
  };
  const norm = (pr) => ({
    number: pr.number,
    title: pr.title || '',
    state: pr.state || 'open',
    draft: !!pr.draft,
    merged: !!pr.merged_at,
    author: (pr.user && pr.user.login) || '',
    url: pr.html_url || '',
    updatedAt: pr.updated_at || '',
    branch: (pr.head && pr.head.ref) || '',
  });
  const unavailable = (reason) => e.json(200, { available: false, reason: reason });

  const id = e.request.pathValue('id');
  let prod;
  try { prod = e.app.findRecordById('products', id); } catch (err) { return e.json(404, { detail: 'Product not found' }); }
  const repo = normalizeRepo(prod.get('github_repo'));
  if (!repo) return unavailable('no_repo');
  if (!I.isAvailable()) return unavailable('bridge_unavailable');

  const out = { available: true, open: [], closed: [] };
  const opened = require(`${__hooks}/lib_github.js`).get(e.app, `https://api.github.com/repos/${repo}/pulls?state=open&per_page=50&sort=updated&direction=desc`);
  // Refused with nothing stored: report it instead of an empty list (see githubIssues).
  if (!opened || opened.status !== 200) return unavailable('github_' + (opened ? opened.status : 'error'));
  out.open = (opened.data || []).map(norm);
  const closed = require(`${__hooks}/lib_github.js`).get(e.app, `https://api.github.com/repos/${repo}/pulls?state=closed&per_page=20&sort=updated&direction=desc`);
  if (closed && closed.status === 200) out.closed = (closed.data || []).map(norm);
  return e.json(200, out);
}

// POST /xapi/products/{id}/github/issues/{number}/state
function githubIssueState(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const I = require(`${__hooks}/lib_integrations.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const normalizeRepo = (value) => {
    let v = String(value || '').trim();
    if (!v) return '';
    v = v.replace(/^git@github\.com:/i, '');
    v = v.replace(/^(?:https?:\/\/)?(?:www\.)?github\.com[/:]/i, '');
    v = v.replace(/^\/+|\/+$/g, '');
    if (v.toLowerCase().endsWith('.git')) v = v.slice(0, -4);
    const parts = v.split('/').filter((s) => s);
    return parts.length >= 2 ? parts.slice(0, 2).join('/') : v;
  };

  const id = e.request.pathValue('id');
  const number = e.request.pathValue('number');
  const state = U.str(U.safeBody(e).state);
  if (state !== 'open' && state !== 'closed') return e.json(400, { detail: 'state must be "open" or "closed"' });

  let prod;
  try { prod = e.app.findRecordById('products', id); } catch (err) { return e.json(404, { detail: 'Product not found' }); }
  const repo = normalizeRepo(prod.get('github_repo'));
  if (!repo) return e.json(400, { detail: 'Product has no GitHub repo bound' });
  if (!I.isAvailable()) return e.json(503, { detail: 'Integration bridge unavailable' });

  const result = I.proxy('github', 'PATCH', `https://api.github.com/repos/${repo}/issues/${number}`, { state: state });
  if (!result || (result.status !== 200 && result.status !== 201)) {
    return e.json(502, { detail: 'GitHub returned ' + (result ? result.status : 'error') });
  }
  U.activity(e.app, {
    actor: String(a.user.get('username')),
    kind: 'github.issue_state',
    target: `${repo}#${number}`,
    summary: (state === 'closed' ? 'Closed ' : 'Reopened ') + `${repo}#${number}`,
    status: 'success',
  });
  return e.json(200, { status: 'ok', state: state });
}

module.exports = { githubOverview, githubIssues, githubPulls, githubIssueState };
