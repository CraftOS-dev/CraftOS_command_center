/// <reference path="../pb_data/types.d.ts" />
/**
 * Background scheduler jobs (ported from V1 scheduler.py). PocketBase has no
 * per-row interval loop, so crons.pb.js registers a single once-a-minute cron
 * that calls runDue(app); each sync_jobs row carries its own interval_min +
 * last_run_at bookkeeping, exactly like the V1 asyncio loop. Every job degrades
 * to a no-op string when the CraftBot bridge is unavailable.
 */
const U = require(`${__hooks}/lib_util.js`);
const I = require(`${__hooks}/lib_integrations.js`);
const R = require(`${__hooks}/lib_revenue.js`);

function normalizeRepo(raw) {
  let s = String(raw || '').trim();
  if (!s) return '';
  s = s.replace(/^https?:\/\/github\.com\//i, '').replace(/^git@github\.com:/i, '').replace(/\.git$/i, '');
  const parts = s.split('/').filter(Boolean);
  if (parts.length >= 2) return parts[0] + '/' + parts[1];
  return s;
}

function jobIntegrationStatus(app) {
  if (!I.isAvailable()) return 'skipped:bridge_unavailable';
  const items = I.available();
  const col = app.findCollectionByNameOrId('integration_status_cache');
  for (const it of items) {
    const iid = it && it.id;
    if (!iid) continue;
    let row = U.firstOrNull(app, 'integration_status_cache', 'integration_id = {:i}', { i: iid });
    if (!row) { row = new Record(col); row.set('integration_id', iid); }
    row.set('connected', !!it.connected);
    row.set('last_checked', U.nowIso());
    app.save(row);
  }
  return 'ok:' + items.length + ' integrations';
}

function jobStripeRevenue(app) {
  if (!I.isAvailable()) return 'skipped:bridge_unavailable';
  const result = I.proxy('stripe', 'GET', 'https://api.stripe.com/v1/subscriptions?status=active&limit=100&expand[]=data.discounts.coupon');
  if (!result || result.status !== 200) return 'error:' + (result && result.status);
  const data = result.data || {};
  const subs = Array.isArray(data.data) ? data.data : [];
  // MRR computed per-currency, net of discounts, converted to USD.
  const agg = R.computeMrr(app, subs);
  const period = U.todayStr().slice(0, 7);
  let row = U.firstOrNull(app, 'revenues', 'period_month = {:p}', { p: period });
  if (!row) { row = new Record(app.findCollectionByNameOrId('revenues')); row.set('period_month', period); }
  row.set('mrr', agg.mrrUsd);
  row.set('arr', agg.arrUsd);
  row.set('customer_count', agg.customerCount);
  row.set('synced_at', U.nowIso());
  app.save(row);
  try {
    U.activity(app, {
      actor: 'scheduler',
      kind: 'revenue.sync',
      target: 'stripe_revenue',
      summary: 'MRR $' + agg.mrrUsd + ' (gross $' + agg.grossUsd + ') from ' +
        JSON.stringify(agg.byCurrency) + ' · ' + agg.customerCount + ' customers' +
        (agg.unknownCurrencies.length ? ' · unmapped currencies: ' + agg.unknownCurrencies.join(',') : ''),
      status: 'success',
    });
  } catch (err) { /* logging must never break the job */ }
  return 'ok:mrr=' + row.get('mrr') + ' native=' + JSON.stringify(agg.byCurrency);
}

function jobDiscordPulse(app) {
  if (!I.isAvailable()) return 'skipped:bridge_unavailable';
  const guildId = U.getSetting(app, 'discord_guild_id', '').trim();
  if (!guildId) return 'skipped:no_guild_configured';
  const chanRes = I.proxy('discord', 'GET', 'https://discord.com/api/v10/guilds/' + guildId + '/channels');
  if (!chanRes || chanRes.status !== 200) return 'error:channels';
  const channels = chanRes.data || [];
  const now = Date.now();
  const cut28 = now - 28 * 86400000, cut7 = now - 7 * 86400000;
  const daily = {}, d7 = {}, last = {};
  for (const ch of channels) {
    if ([0, 5].indexOf(ch.type || 0) < 0) continue;
    if (!ch.id) continue;
    const msgRes = I.proxy('discord', 'GET', 'https://discord.com/api/v10/channels/' + ch.id + '/messages?limit=100');
    if (!msgRes || msgRes.status !== 200) continue;
    for (const msg of (msgRes.data || [])) {
      const ts = msg.timestamp || '';
      const when = new Date(ts).getTime();
      if (isNaN(when) || when < cut28) continue;
      const author = (msg.author || {}).id;
      if (!author) continue;
      const day = new Date(when).toISOString().slice(0, 10);
      if (!daily[author]) daily[author] = {};
      daily[author][day] = (daily[author][day] || 0) + 1;
      if (when >= cut7) d7[author] = (d7[author] || 0) + 1;
      if (ts > (last[author] || '')) last[author] = ts;
    }
  }
  const dayKeys = [];
  for (let i = 27; i >= 0; i--) dayKeys.push(new Date(now - i * 86400000).toISOString().slice(0, 10));
  let updated = 0;
  const members = app.findRecordsByFilter('team_members', "id != ''", '', 0, 0).filter(Boolean);
  for (const m of members) {
    const did = String(m.get('discord_id') || '').trim();
    if (!did) { m.set('discord_daily_28d', dayKeys.map((d) => ({ date: d, count: 0 }))); app.save(m); continue; }
    const bucket = daily[did] || {};
    m.set('discord_msg_count_7d', d7[did] || 0);
    if (last[did]) m.set('discord_last_seen', last[did]);
    m.set('discord_daily_28d', dayKeys.map((d) => ({ date: d, count: bucket[d] || 0 })));
    app.save(m);
    updated++;
  }
  return 'ok:updated=' + updated;
}

function jobGithubStars(app) {
  let repo = normalizeRepo(U.getSetting(app, 'github_stars_repo', ''));
  if (!repo || repo.indexOf('/') < 0) {
    const p = U.firstOrNull(app, 'products', "github_repo != ''", {});
    repo = p ? normalizeRepo(p.get('github_repo')) : '';
  }
  if (!repo || repo.indexOf('/') < 0) return 'skipped:no_repo_configured';
  // A public repo's star count needs no auth, so fetch it directly from GitHub
  // rather than through the GitHub integration — the integration stops working
  // the moment it is disconnected in CraftBot, which silently froze this metric.
  // GitHub requires a User-Agent header or it returns 403. Throw on failure so
  // the job is recorded as errored (not a false "success" with no snapshot).
  let res;
  try {
    res = $http.send({
      url: 'https://api.github.com/repos/' + repo,
      method: 'GET',
      headers: { 'User-Agent': 'CraftOS-Command-Center', 'Accept': 'application/vnd.github+json' },
      timeout: 20,
    });
  } catch (err) {
    throw new Error('github fetch failed: ' + err);
  }
  if (!res || res.statusCode !== 200) throw new Error('github http ' + (res && res.statusCode));
  const stars = parseInt((res.json || {}).stargazers_count || 0, 10) || 0;
  const snap = new Record(app.findCollectionByNameOrId('repo_star_snapshots'));
  snap.set('repo', repo); snap.set('stars', stars); snap.set('recorded_at', U.nowIso());
  app.save(snap);
  const cutoff = new Date(Date.now() - 90 * 86400000).toISOString().replace('Z', '').replace(/\.\d+/, '');
  const old = app.findRecordsByFilter('repo_star_snapshots', 'recorded_at < {:c}', '', 0, 0, { c: cutoff }).filter(Boolean);
  for (const o of old) app.delete(o);
  return 'ok:stars=' + stars;
}

function jobContentPerformance(app) {
  if (!I.isAvailable()) return 'skipped:bridge_unavailable';
  const re = /(?:twitter|x)\.com\/[^/]+\/status\/(\d+)/;
  const items = app.findRecordsByFilter('content_items', "status = 'published' && url != ''", '', 0, 0).filter(Boolean);
  const byTweet = {};
  for (const it of items) { const m = re.exec(String(it.get('url') || '')); if (m) byTweet[m[1]] = it; }
  const ids = Object.keys(byTweet);
  if (!ids.length) return 'skipped:no_tweet_urls';
  let updated = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const result = I.proxy('twitter', 'GET', 'https://api.twitter.com/2/tweets?ids=' + chunk.join(',') + '&tweet.fields=public_metrics');
    if (!result || result.status !== 200) continue;
    for (const tw of ((result.data || {}).data || [])) {
      const item = byTweet[String(tw.id)];
      if (!item) continue;
      const mm = tw.public_metrics || {};
      item.set('performance', {
        likes: mm.like_count || 0, replies: mm.reply_count || 0,
        reposts: (mm.retweet_count || 0) + (mm.quote_count || 0), impressions: mm.impression_count || 0,
        syncedAt: U.nowIso(),
      });
      app.save(item); updated++;
    }
  }
  return 'ok:updated=' + updated;
}

function jobGdriveDataRoom(app) {
  if (!I.isAvailable()) return 'skipped:bridge_unavailable';
  const folderId = U.getSetting(app, 'gdrive_data_room_folder_id', '').trim();
  if (!folderId) return 'skipped:no_folder_configured';
  const q = "'" + folderId + "' in parents and trashed = false";
  // `google_drive` is the connected Google integration id (google_workspace is
  // not a real integration here). Shared-drive params surface files that live in
  // a Shared Drive / shared-with-me, not just the account's My Drive.
  const url = 'https://www.googleapis.com/drive/v3/files?q=' + encodeURIComponent(q) +
    '&fields=files(id,name,mimeType,webViewLink,modifiedTime,size,parents)&pageSize=200' +
    '&orderBy=' + encodeURIComponent('modifiedTime desc') +
    '&supportsAllDrives=true&includeItemsFromAllDrives=true';
  const result = I.proxy('google_drive', 'GET', url);
  if (!result || result.status !== 200) return 'error:' + (result && result.status);
  const files = (result.data || {}).files || [];
  const existing = app.findRecordsByFilter('gdrive_data_room_items', "id != ''", '', 0, 0).filter(Boolean);
  for (const x of existing) app.delete(x);
  const col = app.findCollectionByNameOrId('gdrive_data_room_items');
  for (const f of files) {
    const r = new Record(col);
    r.set('file_id', f.id || ''); r.set('name', f.name || ''); r.set('mime_type', f.mimeType || '');
    r.set('web_view_link', f.webViewLink || ''); r.set('modified_at', f.modifiedTime || '');
    r.set('size_bytes', parseInt(f.size || 0, 10) || 0); r.set('parent_id', (f.parents || [folderId])[0]);
    r.set('synced_at', U.nowIso());
    app.save(r);
  }
  return 'ok:files=' + files.length;
}

function jobCompanyWorkbooks(app) {
  // Workbook watcher: mirror company_os workbook edits into PB. The importer's
  // --if-changed mode compares file mtimes/sizes and exits fast when nothing
  // moved, so this is cheap to run every couple of minutes.
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const res = CD.runImport(app, true);
  if (!res || !res.ok) {
    throw new Error('workbook import: ' + String((res && (res.error || (res.errors || []).join('; '))) || 'unknown').slice(0, 300));
  }
  if (!res.ran || !res.ran.length) return 'ok:unchanged';
  return 'ok:' + JSON.stringify(res.counts || {});
}

function jobResearchRefresh(app) {
  let days = parseInt(U.getSetting(app, 'research_refresh_days', '7') || '7', 10);
  if (isNaN(days)) days = 7;
  if (days <= 0) return 'skipped:disabled';
  const cutoff = new Date(Date.now() - days * 86400000).toISOString().replace('Z', '').replace(/\.\d+/, '');
  const topics = app.findRecordsByFilter('research_topics', "last_run_at = '' || last_run_at < {:c}", 'last_run_at', 0, 0, { c: cutoff }).filter(Boolean);
  let launched = 0;
  for (const topic of topics) {
    if (launched >= 3) break;
    const active = U.firstOrNull(app, 'research_runs', "topic_id = {:t} && status = 'running'", { t: topic.id });
    if (active) continue;
    const run = new Record(app.findCollectionByNameOrId('research_runs'));
    run.set('topic_id', topic.id); run.set('status', 'running'); run.set('stage', 'planning');
    app.save(run);
    try { require(`${__hooks}/lib_research.js`).executeRun(app, run.id); } catch (err) { /* research module optional */ }
    launched++;
  }
  return 'ok:refreshed=' + launched;
}

// Operating loops: keep unattended runs moving (one step per tick) and fire
// cadence-due runs. Logic lives in lib_loops.js.
function jobLoopsAdvance(app) {
  return require(`${__hooks}/lib_loops.js`).jobAdvance(app);
}

function jobLoopsDue(app) {
  return require(`${__hooks}/lib_loops.js`).jobDue(app);
}

function jobSnsSync(app) {
  return require(`${__hooks}/lib_sns.js`).jobSync(app);
}

// Operations > Metrics / KPIs history (metric_points). Logic lives in lib_metrics.js.
function jobMetricsSnapshot(app) {
  return require(`${__hooks}/lib_metrics.js`).snapshot(app);
}

const JOBS = {
  integration_status: jobIntegrationStatus,
  stripe_revenue: jobStripeRevenue,
  discord_pulse: jobDiscordPulse,
  gdrive_data_room: jobGdriveDataRoom,
  github_stars: jobGithubStars,
  content_performance: jobContentPerformance,
  company_workbooks: jobCompanyWorkbooks,
  research_refresh: jobResearchRefresh,
  loops_advance: jobLoopsAdvance,
  loops_due: jobLoopsDue,
  sns_sync: jobSnsSync,
  metrics_snapshot: jobMetricsSnapshot,
};

// Runs one sync_jobs row now, with the same bookkeeping the cron uses.
// Returns { name, ok, result | error, skipped? }.
function runOne(app, job) {
  const name = String(job.get('name'));
  const fn = JOBS[name];
  if (!fn) return { name: name, ok: false, error: 'unknown job' };
  // Each cron tick runs in its own goroutine: a job still running from an
  // earlier tick must not start a second copy (two overlapping workbook
  // imports tripped the rate limit and retried forever). Boot clears it.
  if (job.get('last_status') === 'running') return { name: name, ok: true, skipped: 'already running' };
  job.set('last_status', 'running');
  try { app.save(job); } catch { /* ignore */ }
  let out;
  try {
    const result = fn(app);
    job.set('last_status', 'success'); job.set('last_error', ''); job.set('last_run_at', U.nowIso());
    console.log('[scheduler] ' + name + ' -> ' + result);
    out = { name: name, ok: true, result: String(result) };
  } catch (err) {
    job.set('last_status', 'error'); job.set('last_error', String(err)); job.set('last_run_at', U.nowIso());
    console.log('[scheduler] ' + name + ' failed: ' + err);
    out = { name: name, ok: false, error: String(err) };
  }
  try { app.save(job); } catch { /* ignore */ }
  return out;
}

function runDue(app) {
  let jobs;
  try { jobs = app.findRecordsByFilter('sync_jobs', "id != ''", '', 0, 0).filter(Boolean); } catch { return; }
  const now = Date.now();
  for (const job of jobs) {
    if (job.get('enabled') !== true) continue;
    if (!JOBS[String(job.get('name'))]) continue;
    const interval = (U.num(job.get('interval_min')) || 60) * 60000;
    // last_run_at is UTC stored without its 'Z' (U.nowIso); a zone-less
    // string parses as LOCAL time, which aged every job by the UTC offset
    // and ran all of them every minute.
    const lastStr = String(job.get('last_run_at') || '');
    const lastMs = lastStr ? new Date(lastStr.endsWith('Z') ? lastStr : lastStr + 'Z').getTime() : 0;
    if (lastMs && now - lastMs < interval) continue;
    runOne(app, job);
  }
}

/** Runs the named jobs now, in order (enabled or not). */
function runNow(app, names) {
  const out = [];
  for (const name of names) {
    let job;
    try { job = app.findFirstRecordByFilter('sync_jobs', 'name = {:n}', { n: name }); } catch { job = null; }
    if (!job) { out.push({ name: name, ok: false, error: 'no sync job named ' + name }); continue; }
    out.push(runOne(app, job));
  }
  return out;
}

module.exports = { runDue, runNow, JOBS };
