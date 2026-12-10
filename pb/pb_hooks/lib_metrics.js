/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations > Metrics / KPIs: live company metrics and their history.
 *
 *   snapshot(app)        the hourly `metrics_snapshot` sync job. Writes today's
 *                        value per metric into metric_points and recovers
 *                        earlier days from the sources that keep them:
 *                          github.stars:<owner/repo>   every product repo (GitHub API);
 *                                                      history from repo_star_snapshots
 *                                                      and the repo's metric-observations.csv
 *                          social.followers:<platform> sns_accounts; history from sns_snapshots
 *                          crm.status:<Status>, crm.total   the CRM mirror (crm_records)
 *                          web.visitors / web.pageviews / web.new_visitors
 *                                                      craftbot.live daily, from PostHog
 *                        plus the 30-day top events and countries (app_settings).
 *   dashboard(app, days) everything the page draws, computed from metric_points
 *                        and the live collections (Stripe revenues, the cash
 *                        ledger, the CRM), with each source's freshness.
 *
 * Require INSIDE handlers (Goja pooled VMs).
 */

var STATUS_ORDER = ['Researching', 'Verified', 'Contacted', 'Replied', 'Qualified', 'Accepted', 'Declined'];
var SOCIAL_PLATFORMS = ['linkedin', 'discord', 'youtube', 'x', 'facebook', 'tiktok'];
var SOCIAL_LABELS = { linkedin: 'LinkedIn', discord: 'Discord', youtube: 'YouTube', x: 'X', facebook: 'Facebook', tiktok: 'TikTok' };
var STATE_KEY = 'metrics_snapshot_state';
var WEB_KEY = 'metrics_web_breakdown';
var MAIN_REPO = 'CraftOS-dev/CraftBot';
var DAY_MS = 86400000;

function today() { return new Date().toISOString().slice(0, 10); }
function dayOffset(day, n) { return new Date(new Date(day + 'T00:00:00Z').getTime() + n * DAY_MS).toISOString().slice(0, 10); }

function normalizeRepo(raw) {
  var s = String(raw || '').trim();
  s = s.replace(/^https?:\/\/github\.com\//i, '').replace(/^git@github\.com:/i, '').replace(/\.git$/i, '');
  var parts = s.split('/').filter(Boolean);
  return parts.length >= 2 ? parts[0] + '/' + parts[1] : '';
}

/** Product repos, CraftBot first: [{ repo, name }]. */
function productRepos(app) {
  var out = [];
  var seen = {};
  var rows = [];
  try { rows = app.findRecordsByFilter('products', "github_repo != ''", 'created', 0, 0).filter(Boolean); } catch (err) { rows = []; }
  for (var i = 0; i < rows.length; i++) {
    var repo = normalizeRepo(rows[i].get('github_repo'));
    if (!repo || seen[repo]) continue;
    seen[repo] = 1;
    out.push({ repo: repo, name: String(rows[i].get('name') || repo) });
  }
  if (!seen[MAIN_REPO]) out.unshift({ repo: MAIN_REPO, name: 'CraftBot' });
  out.sort(function (a, b) { return a.repo === MAIN_REPO ? -1 : b.repo === MAIN_REPO ? 1 : 0; });
  return out;
}

function queryAll(app, sql, shape, params) {
  var rows = arrayOf(new DynamicModel(shape));
  var q = app.db().newQuery(sql);
  if (params) q = q.bind(params);
  q.all(rows);
  return rows;
}

// ---- metric_points writes ----------------------------------------------------

/** Existing points for these metric prefixes: { 'metric|day': { id, value } }. */
function existingPoints(app, prefixes) {
  var out = {};
  for (var i = 0; i < prefixes.length; i++) {
    var rows = queryAll(app, 'SELECT id, metric, day, value FROM metric_points WHERE metric LIKE {:p}',
      { id: '', metric: '', day: '', value: 0 }, { p: prefixes[i] + '%' });
    for (var r = 0; r < rows.length; r++) out[rows[r].metric + '|' + rows[r].day] = { id: rows[r].id, value: rows[r].value };
  }
  return out;
}

/** Writes one point. onlyIfMissing keeps a value already stored for that day. */
function put(app, have, metric, day, value, source, onlyIfMissing) {
  var key = metric + '|' + day;
  var v = Number(value);
  if (!isFinite(v)) return false;
  var cur = have[key];
  if (cur) {
    if (onlyIfMissing || cur.value === v) return false;
    var rec = app.findRecordById('metric_points', cur.id);
    rec.set('value', v);
    rec.set('source', source);
    app.save(rec);
    cur.value = v;
    return true;
  }
  var rec2 = new Record(app.findCollectionByNameOrId('metric_points'));
  rec2.set('metric', metric);
  rec2.set('day', day);
  rec2.set('value', v);
  rec2.set('source', source);
  app.save(rec2);
  have[key] = { id: rec2.id, value: v };
  return true;
}

// ---- sources -------------------------------------------------------------------

/** Header value from a $http.send response (header maps hold arrays). */
function header(res, name) {
  var h = (res && res.headers) || {};
  var v = h[name] || h[name.toLowerCase()];
  return v && typeof v === 'object' && v.length !== undefined ? String(v[0]) : String(v || '');
}

function snapGithub(app, have, day) {
  // One public, unauthenticated request per owner lists every repo with its
  // star count. GitHub allows 60 such requests an hour per IP, shared by
  // everything on this machine, so never one request per repo.
  var repos = productRepos(app);
  var owners = {};
  repos.forEach(function (r) { owners[r.repo.split('/')[0]] = 1; });
  var stars = {};
  var errors = [];
  for (var owner in owners) {
    var res;
    try {
      res = $http.send({
        url: 'https://api.github.com/users/' + owner + '/repos?per_page=100&type=owner',
        method: 'GET',
        headers: { 'User-Agent': 'CraftOS-Command-Center', 'Accept': 'application/vnd.github+json' },
        timeout: 20,
      });
    } catch (err) { errors.push(owner + ': ' + err); continue; }
    if (res && (res.statusCode === 403 || res.statusCode === 429) && header(res, 'X-Ratelimit-Remaining') === '0') {
      var reset = parseInt(header(res, 'X-Ratelimit-Reset'), 10);
      errors.push('GitHub rate limit reached (60 requests an hour without a token)' +
        (reset ? '; resets at ' + new Date(reset * 1000).toISOString().slice(11, 16) + ' UTC' : ''));
      continue;
    }
    if (!res || res.statusCode !== 200) { errors.push(owner + ': GitHub HTTP ' + (res && res.statusCode)); continue; }
    var list = res.json || [];
    for (var k = 0; k < list.length; k++) {
      if (list[k] && list[k].full_name) stars[String(list[k].full_name).toLowerCase()] = list[k];
    }
  }
  // The same listing is each repo's overview data: store it for the Product
  // pages, plus the README from raw.githubusercontent.com (outside the API
  // limit) every 6 hours, so a refused live call still has data to serve.
  var G = require(`${__hooks}/lib_github.js`);
  for (var i = 0; i < repos.length; i++) {
    var item = stars[repos[i].repo.toLowerCase()];
    if (item) {
      put(app, have, 'github.stars:' + repos[i].repo, day, parseInt(item.stargazers_count || 0, 10) || 0, 'github', false);
      G.remember(app, 'https://api.github.com/repos/' + repos[i].repo, item);
    }
    // The README comes from outside the API, so it is stored even while the
    // API budget is spent (the branch from the listing, else 'main').
    var readmeUrl = 'https://api.github.com/repos/' + repos[i].repo + '/readme';
    if (Date.now() - G.storedAt(app, readmeUrl) < 6 * 3600000) continue;
    try {
      var rr = $http.send({
        url: 'https://raw.githubusercontent.com/' + repos[i].repo + '/' + ((item && item.default_branch) || 'main') + '/README.md',
        method: 'GET',
        headers: { 'User-Agent': 'CraftOS-Command-Center' },
        timeout: 20,
      });
      if (rr && rr.statusCode === 200) G.remember(app, readmeUrl, typeof rr.raw === 'string' ? rr.raw : toString(rr.body));
    } catch (err) { /* README stays as stored */ }
  }

  // History: daily maximum of the hourly star snapshots (kept 90 days there).
  var snaps = queryAll(app,
    'SELECT repo, substr(recorded_at, 1, 10) AS day, max(stars) AS stars FROM repo_star_snapshots GROUP BY repo, day',
    { repo: '', day: '', stars: 0 });
  for (var s = 0; s < snaps.length; s++) {
    var repo = normalizeRepo(snaps[s].repo);
    if (repo && snaps[s].day && snaps[s].day < day) put(app, have, 'github.stars:' + repo, snaps[s].day, snaps[s].stars, 'github', true);
  }
  // Older history recorded in the company repo (metric-observations.csv).
  try {
    var CD = require(`${__hooks}/lib_company_docs.js`);
    var csv = CD.parseCsv(toString($os.readFile($filepath.join(CD.repoRoot(), 'roadmaps-and-performance', 'metric-observations.csv'))));
    var hdr = csv[0] || [];
    var idx = {};
    for (var h = 0; h < hdr.length; h++) idx[hdr[h]] = h;
    for (var r = 1; r < csv.length; r++) {
      var row = csv[r];
      if (row[idx.metric] !== 'GitHub stars') continue;
      var area = String(row[idx.business_area] || '');
      var repoName = area === 'CraftBot' ? MAIN_REPO : normalizeRepo(area);
      var d = String(row[idx.period_end] || row[idx.period_start] || '').slice(0, 10);
      if (repoName && /^\d{4}-\d{2}-\d{2}$/.test(d) && d < day) put(app, have, 'github.stars:' + repoName, d, row[idx.value], 'history', true);
    }
  } catch (err) { /* no history file */ }
  return errors.join('; ');
}

function snapSocial(app, have, day) {
  var accounts = [];
  try { accounts = app.findRecordsByFilter('sns_accounts', "id != ''", '', 0, 0).filter(Boolean); } catch (err) { accounts = []; }
  for (var i = 0; i < accounts.length; i++) {
    var p = String(accounts[i].get('platform') || '');
    var f = Number(accounts[i].get('followers')) || 0;
    if (p && f > 0) put(app, have, 'social.followers:' + p, day, f, 'social', false);
  }
  var snaps = queryAll(app, 'SELECT platform, day, followers FROM sns_snapshots WHERE followers > 0',
    { platform: '', day: '', followers: 0 });
  for (var s = 0; s < snaps.length; s++) {
    if (snaps[s].day && snaps[s].day < day) put(app, have, 'social.followers:' + snaps[s].platform, snaps[s].day, snaps[s].followers, 'social', true);
  }
  return '';
}

function snapCrm(app, have, day) {
  var rows = queryAll(app, 'SELECT status, count(*) AS n FROM crm_records GROUP BY status', { status: '', n: 0 });
  var total = 0;
  var counts = {};
  for (var i = 0; i < rows.length; i++) { counts[rows[i].status || 'Unspecified'] = rows[i].n; total += rows[i].n; }
  for (var s = 0; s < STATUS_ORDER.length; s++) put(app, have, 'crm.status:' + STATUS_ORDER[s], day, counts[STATUS_ORDER[s]] || 0, 'crm', false);
  put(app, have, 'crm.total', day, total, 'crm', false);
  return '';
}

function posthogRows(query) {
  var bridge = require(`${__hooks}/_craftbot_bridge.js`);
  var res = bridge.callAction('run_posthog_query', { query: query, refresh: 'blocking' });
  if (!res || res.status !== 200) {
    throw new Error('posthog ' + (res ? res.status + ' ' + String(res.error || res.data || '').slice(0, 160) : 'no response'));
  }
  var data = res.data;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { data = {}; } }
  var qr = (data && data.result) ? data.result : (data || {});
  return qr.results || (data && data.results) || [];
}

function snapWeb(app, have, day) {
  var U = require(`${__hooks}/lib_util.js`);
  // First run recovers 90 days; afterwards the last 7 are re-read so a day
  // still in progress (and late events) settle.
  var window = Object.keys(have).some(function (k) { return k.indexOf('web.visitors|') === 0; }) ? 7 : 90;
  try {
    var daily = posthogRows(
      'SELECT toDate(timestamp) AS day, count(DISTINCT person_id) AS visitors, countIf(event = \'$pageview\') AS pageviews ' +
      'FROM events WHERE timestamp >= now() - INTERVAL ' + window + ' DAY GROUP BY day ORDER BY day');
    for (var i = 0; i < daily.length; i++) {
      var d = String(daily[i][0] || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue;
      put(app, have, 'web.visitors', d, daily[i][1], 'posthog', false);
      put(app, have, 'web.pageviews', d, daily[i][2], 'posthog', false);
    }
    var fresh = posthogRows(
      'SELECT toDate(first_seen) AS day, count() AS people FROM ' +
      '(SELECT person_id, min(timestamp) AS first_seen FROM events GROUP BY person_id) ' +
      'WHERE first_seen >= now() - INTERVAL ' + window + ' DAY GROUP BY day ORDER BY day');
    for (var j = 0; j < fresh.length; j++) {
      var d2 = String(fresh[j][0] || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(d2)) put(app, have, 'web.new_visitors', d2, fresh[j][1], 'posthog', false);
    }
    // Product events per day (the Investor dashboard's users and activation):
    // a full year on the first run, then the last 7 days so late events settle.
    var pWindow = Object.keys(have).some(function (k) { return k.indexOf('product.signups|') === 0; }) ? 7 : 365;
    var product = posthogRows(
      "SELECT toDate(timestamp) AS day, countIf(event = 'signup_completed') AS signups, " +
      "countIf(event = 'instance_created') AS instances, countIf(event = 'waitlist_joined') AS waitlist " +
      'FROM events WHERE timestamp >= now() - INTERVAL ' + pWindow + ' DAY ' +
      "AND event IN ('signup_completed', 'instance_created', 'waitlist_joined') GROUP BY day ORDER BY day");
    for (var k = 0; k < product.length; k++) {
      var d3 = String(product[k][0] || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d3)) continue;
      put(app, have, 'product.signups', d3, product[k][1], 'posthog', false);
      put(app, have, 'product.instances', d3, product[k][2], 'posthog', false);
      put(app, have, 'product.waitlist', d3, product[k][3], 'posthog', false);
    }
    // Days with no product events are zero; mark today so a quiet day still counts as measured.
    if (!have['product.signups|' + day]) {
      put(app, have, 'product.signups', day, 0, 'posthog', true);
      put(app, have, 'product.instances', day, 0, 'posthog', true);
      put(app, have, 'product.waitlist', day, 0, 'posthog', true);
    }
    var events = posthogRows(
      'SELECT event, count() AS n, count(DISTINCT person_id) AS people FROM events ' +
      'WHERE timestamp >= now() - INTERVAL 30 DAY GROUP BY event ORDER BY n DESC LIMIT 25');
    var countries = posthogRows(
      'SELECT properties.$geoip_country_code AS country, count(DISTINCT person_id) AS visitors FROM events ' +
      'WHERE timestamp >= now() - INTERVAL 30 DAY AND properties.$geoip_country_code IS NOT NULL ' +
      'GROUP BY country ORDER BY visitors DESC LIMIT 10');
    U.setSetting(app, WEB_KEY, JSON.stringify({
      at: new Date().toISOString(),
      events: events.map(function (r) { return { event: String(r[0] || ''), count: Number(r[1]) || 0, people: Number(r[2]) || 0 }; }),
      countries: countries.map(function (r) { return { country: String(r[0] || ''), visitors: Number(r[1]) || 0 }; }),
    }), 'Metrics page: craftbot.live top events and countries (last 30 days), refreshed by metrics_snapshot');
    return '';
  } catch (err) {
    return 'posthog: ' + String((err && err.message) || err).slice(0, 200);
  }
}

/** The metrics_snapshot sync job. Throws when every source failed. */
function snapshot(app) {
  var U = require(`${__hooks}/lib_util.js`);
  var day = today();
  var have = existingPoints(app, ['github.', 'social.', 'crm.', 'web.', 'product.']);
  var parts = { github: snapGithub, social: snapSocial, crm: snapCrm, web: snapWeb };
  var state = {};
  var errors = [];
  for (var key in parts) {
    var err = '';
    try { err = parts[key](app, have, day); } catch (e) { err = String((e && e.message) || e); }
    state[key] = { at: new Date().toISOString(), error: err || '' };
    if (err) errors.push(key + ': ' + err);
  }
  U.setSetting(app, STATE_KEY, JSON.stringify(state), 'Metrics page: per-source result of the last metrics_snapshot run');
  if (errors.length === Object.keys(parts).length) throw new Error(errors.join(' | '));
  return errors.length ? 'partial: ' + errors.join(' | ') : 'ok';
}

// ---- dashboard -----------------------------------------------------------------

function seriesFor(app, metric, since) {
  var rows = queryAll(app, 'SELECT day, value FROM metric_points WHERE metric = {:m} AND day >= {:s} ORDER BY day',
    { day: '', value: 0 }, { m: metric, s: since });
  return rows.map(function (r) { return { day: r.day, value: r.value }; });
}

function weekStart(day) {
  var t = new Date(day + 'T00:00:00Z');
  var dow = (t.getUTCDay() + 6) % 7; // Monday = 0
  return new Date(t.getTime() - dow * DAY_MS).toISOString().slice(0, 10);
}

function jobState(app) {
  var out = {};
  var jobs = [];
  try { jobs = app.findRecordsByFilter('sync_jobs', "id != ''", '', 0, 0).filter(Boolean); } catch (err) { jobs = []; }
  for (var i = 0; i < jobs.length; i++) {
    var last = String(jobs[i].get('last_run_at') || '');
    out[String(jobs[i].get('name'))] = {
      lastRunAt: last ? (last.slice(-1) === 'Z' ? last : last + 'Z') : '',
      status: String(jobs[i].get('last_status') || ''),
      error: String(jobs[i].get('last_error') || ''),
      intervalMin: Number(jobs[i].get('interval_min')) || 60,
      enabled: jobs[i].get('enabled') === true,
    };
  }
  return out;
}

function sourceState(job, partError) {
  var j = job || {};
  var age = j.lastRunAt ? Date.now() - new Date(j.lastRunAt).getTime() : null;
  var error = partError || (j.status === 'error' ? j.error : '');
  var state = error ? 'error' : j.status === 'running' ? 'running' : age === null ? 'pending'
    : age > 2 * j.intervalMin * 60000 + 120000 ? 'stale' : 'fresh';
  return { lastRunAt: j.lastRunAt || '', intervalMin: j.intervalMin || 60, state: state, error: String(error || '').slice(0, 300) };
}

/** Everything the Metrics page draws. days = range in days (0 = all history). */
function dashboard(app, days) {
  var U = require(`${__hooks}/lib_util.js`);
  var range = Math.max(0, parseInt(days, 10) || 0);
  var day = today();
  var since = range ? dayOffset(day, -range) : '0000-00-00';
  var sinceMonth = since.slice(0, 7);
  var jobs = jobState(app);
  var snap = {};
  try { snap = JSON.parse(U.getSetting(app, STATE_KEY, '') || '{}'); } catch (err) { snap = {}; }
  var snapErr = function (k) { return (snap[k] && snap[k].error) || ''; };

  // Revenue: Stripe, one row per month.
  var revRows = [];
  try { revRows = app.findRecordsByFilter('revenues', "id != ''", 'period_month', 0, 0).filter(Boolean); } catch (err) { revRows = []; }
  var months = revRows.map(function (r) {
    return {
      month: String(r.get('period_month') || ''), mrr: Number(r.get('mrr')) || 0, arr: Number(r.get('arr')) || 0,
      customers: Number(r.get('customer_count')) || 0, syncedAt: String(r.get('synced_at') || ''),
    };
  });
  var shownMonths = months.filter(function (m) { return m.month >= sinceMonth; });
  if (shownMonths.length < 2) shownMonths = months.slice(-2);

  // Cash: the ledger shared with Money and Mission.
  var cf = require(`${__hooks}/lib_cashflow.js`).summary(app, 'usd');
  var burn = Number(cf.avgMonthlyBurn) || 0;
  var cashMonths = (cf.series || []).filter(function (s) { return s.month >= sinceMonth; }).map(function (s) {
    return { month: s.month, cash: s.cash, income: s.income, expense: s.expense, runway: burn > 0 ? Math.round((s.cash / burn) * 10) / 10 : null };
  });
  // IFNULL: max() over an empty ledger is NULL, which the string scan refuses.
  var lastEntry = queryAll(app, "SELECT IFNULL(max(occurred_at), '') AS last FROM cash_flow_entries", { last: '' });

  // GitHub stars per product repo.
  var repos = productRepos(app).map(function (p) {
    var ser = seriesFor(app, 'github.stars:' + p.repo, '0000-00-00');
    var inRange = ser.filter(function (x) { return x.day >= since; });
    var latest = ser.length ? ser[ser.length - 1].value : null;
    var start = inRange.length ? inRange[0].value : latest;
    return { repo: p.repo, name: p.name, stars: latest, change: latest !== null && start !== null ? latest - start : null, series: inRange };
  });

  // Social followers.
  var accounts = [];
  try { accounts = app.findRecordsByFilter('sns_accounts', "id != ''", 'order_idx', 0, 0).filter(Boolean); } catch (err) { accounts = []; }
  var social = [];
  for (var a = 0; a < accounts.length; a++) {
    var platform = String(accounts[a].get('platform') || '');
    var ser2 = seriesFor(app, 'social.followers:' + platform, since);
    var followers = Number(accounts[a].get('followers')) || 0;
    if (!followers && !ser2.length) continue;
    social.push({
      platform: platform, label: SOCIAL_LABELS[platform] || platform, handle: String(accounts[a].get('handle') || ''),
      url: String(accounts[a].get('url') || ''), followers: followers, series: ser2,
    });
  }
  social.sort(function (x, y) { return SOCIAL_PLATFORMS.indexOf(x.platform) - SOCIAL_PLATFORMS.indexOf(y.platform); });

  // Website (craftbot.live via PostHog).
  var visitors = seriesFor(app, 'web.visitors', since);
  var pageviews = seriesFor(app, 'web.pageviews', since);
  var newVisitors = seriesFor(app, 'web.new_visitors', since);
  var pv = {};
  var nv = {};
  pageviews.forEach(function (p) { pv[p.day] = p.value; });
  newVisitors.forEach(function (p) { nv[p.day] = p.value; });
  var webDays = visitors.map(function (v) { return { day: v.day, visitors: v.value, pageviews: pv[v.day] || 0, newVisitors: nv[v.day] || 0 }; });
  var breakdown = {};
  try { breakdown = JSON.parse(U.getSetting(app, WEB_KEY, '') || '{}'); } catch (err) { breakdown = {}; }

  // CRM: current stage mix per track, weekly outreach, total history.
  var CD = require(`${__hooks}/lib_company_docs.js`);
  var byTrackRows = queryAll(app, 'SELECT track, status, count(*) AS n FROM crm_records GROUP BY track, status', { track: '', status: '', n: 0 });
  var tracks = CD.TRACKS.map(function (t) {
    var statuses = {};
    var total = 0;
    byTrackRows.forEach(function (r) { if (r.track === t.track) { statuses[r.status || 'Unspecified'] = r.n; total += r.n; } });
    return { track: t.track, label: t.label, total: total, statuses: statuses };
  });
  var statusTotals = STATUS_ORDER.map(function (s) {
    var n = 0;
    tracks.forEach(function (t) { n += t.statuses[s] || 0; });
    return { status: s, count: n };
  });
  var weeks = {};
  var addWeek = function (field, key) {
    var rows = queryAll(app, 'SELECT ' + field + ' AS d, count(*) AS n FROM crm_records WHERE ' + field + " != '' GROUP BY d", { d: '', n: 0 });
    rows.forEach(function (r) {
      var d = String(r.d).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < since || d > day) return;
      var w = weekStart(d);
      weeks[w] = weeks[w] || { week: w, contacted: 0, verified: 0 };
      weeks[w][key] += r.n;
    });
  };
  addWeek('last_contact', 'contacted');
  addWeek('verified_date', 'verified');
  var weekly = Object.keys(weeks).sort().map(function (w) { return weeks[w]; });
  var crmTotal = tracks.reduce(function (s, t) { return s + t.total; }, 0);

  return {
    asOf: new Date().toISOString(),
    rangeDays: range,
    since: range ? since : '',
    sources: [
      Object.assign({ key: 'stripe', label: 'Stripe' }, sourceState(jobs.stripe_revenue)),
      Object.assign({ key: 'github', label: 'GitHub' }, sourceState(jobs.metrics_snapshot, snapErr('github'))),
      Object.assign({ key: 'posthog', label: 'PostHog' }, sourceState(jobs.metrics_snapshot, snapErr('web'))),
      Object.assign({ key: 'social', label: 'Social accounts' }, sourceState(jobs.sns_sync)),
      Object.assign({ key: 'crm', label: 'CRM workbooks' }, sourceState(jobs.company_workbooks)),
      { key: 'cash', label: 'Cash ledger', lastRunAt: lastEntry.length && lastEntry[0].last ? String(lastEntry[0].last).slice(0, 10) : '', state: 'ledger', intervalMin: 0, error: '' },
    ],
    revenue: { months: shownMonths, all: months },
    cash: {
      cashNow: cf.cashNow, avgMonthlyBurn: cf.avgMonthlyBurn, runwayMonths: cf.runwayMonths, months: cashMonths,
      runwayAlert: Number(U.getSetting(app, 'runway_alert_months', '6')) || 6,
    },
    github: { repos: repos, mainRepo: MAIN_REPO },
    social: social,
    web: { days: webDays, events: breakdown.events || [], countries: breakdown.countries || [], at: breakdown.at || '' },
    crm: { total: crmTotal, statuses: statusTotals, tracks: tracks, weekly: weekly, history: seriesFor(app, 'crm.total', since) },
  };
}

module.exports = { snapshot: snapshot, dashboard: dashboard, seriesFor: seriesFor, STATUS_ORDER: STATUS_ORDER };
