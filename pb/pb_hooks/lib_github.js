/// <reference path="../pb_data/types.d.ts" />
/**
 * GitHub reads for the Product pages, resilient to rate limits.
 *
 * Data source, in order:
 *   1. The stored copy (github_cache collection, one row per URL), fresh for
 *      TTL_MS: no API call at all while fresh. This keeps normal browsing well
 *      under GitHub's limits (the panels re-fetch on every tab view otherwise).
 *   2. The authenticated GitHub *integration* when connected (5000 req/hr).
 *   3. Direct public GitHub API (no auth): capped at 60 req/hr per IP, shared
 *      by everything on the machine.
 *
 * On any fetch failure (e.g. a 403 rate-limit) the stored copy is served STALE
 * instead of an error, so a panel never blanks out once its data was seen.
 * Stored copies are kept until replaced by a newer good read.
 *
 * get(app, url) -> { status, data, cached?, stale? } (the {status,data} shape of
 * lib_integrations.proxy()). Require INSIDE handlers (Goja per-route VMs).
 * Writes still go through the authenticated bridge.
 */
var TTL_MS = 10 * 60 * 1000; // serve without any API call for 10 minutes
// Until this time (ms, app_settings) GitHub's unauthenticated budget is spent:
// skip the public API and serve the stored copy at once instead of a 403.
var RATE_KEY = 'github_rate_reset';

/** The stored copy of `url`: { at, data } or null. */
function readEntry(app, url) {
  var rec;
  try { rec = app.findFirstRecordByFilter('github_cache', 'url = {:u}', { u: url }); } catch (e) { return null; }
  var data = null;
  try { data = JSON.parse(toString(rec.get('data'))); } catch (e) { return null; }
  return { at: Number(rec.get('fetched_at')) || 0, data: data };
}

/** Stores a good read of `url`, replacing the previous copy. */
function writeCacheEntry(app, url, data) {
  try {
    var rec;
    try { rec = app.findFirstRecordByFilter('github_cache', 'url = {:u}', { u: url }); }
    catch (e) { rec = new Record(app.findCollectionByNameOrId('github_cache')); rec.set('url', url); }
    rec.set('data', data);
    rec.set('fetched_at', Date.now());
    app.save(rec);
  } catch (e) {
    console.log('[github] could not store ' + url + ': ' + e);
  }
}

function githubConnected(app) {
  var U = require(`${__hooks}/lib_util.js`);
  try {
    var row = U.firstOrNull(app, 'integration_status_cache', 'integration_id = {:i}', { i: 'github' });
    return !!(row && row.get('connected') === true);
  } catch (e) { return false; }
}

function fetchLive(app, url) {
  // Prefer the authenticated integration when connected (much higher limit).
  if (githubConnected(app)) {
    try {
      var I = require(`${__hooks}/lib_integrations.js`);
      var r = I.proxy('github', 'GET', url);
      if (r && r.status === 200) return { status: 200, data: r.data };
    } catch (e) { /* fall through to public */ }
  }
  // Public unauthenticated — GitHub requires a User-Agent or it 403s.
  var U = require(`${__hooks}/lib_util.js`);
  var resetAt = Number(U.getSetting(app, RATE_KEY, '0')) || 0;
  if (resetAt > Date.now()) return { status: 403, data: null, rateLimited: true };
  // A README comes back as plain markdown: the JSON form is base64, and
  // decoding that in the hook engine took about 4 seconds per overview.
  var rawText = /\/readme$/.test(url);
  try {
    var res = $http.send({
      url: url,
      method: 'GET',
      headers: { 'User-Agent': 'CraftOS-Command-Center', 'Accept': rawText ? 'application/vnd.github.raw' : 'application/vnd.github+json' },
      timeout: 20,
    });
    var data = null;
    if (rawText && res.statusCode === 200) data = typeof res.raw === 'string' ? res.raw : toString(res.body);
    else { try { data = res.json; } catch (e2) { data = null; } }
    if ((res.statusCode === 403 || res.statusCode === 429) && rateHeader(res, 'X-Ratelimit-Remaining') === '0') {
      var reset = parseInt(rateHeader(res, 'X-Ratelimit-Reset'), 10);
      U.setSetting(app, RATE_KEY, String(reset ? reset * 1000 : Date.now() + 15 * 60 * 1000),
        'GitHub public API budget spent until this time (ms); the Product pages serve their cache until then (auto-managed)');
      return { status: res.statusCode, data: data, rateLimited: true };
    }
    return { status: res.statusCode, data: data };
  } catch (err) {
    return { status: 0, data: null, error: String((err && err.message) || err) };
  }
}

/** Header value from a $http.send response (header maps hold arrays). */
function rateHeader(res, name) {
  var h = (res && res.headers) || {};
  var v = h[name] || h[name.toLowerCase()];
  return v && typeof v === 'object' && v.length !== undefined ? String(v[0]) : String(v || '');
}

function ghGet(app, url) {
  var hit = readEntry(app, url);

  // 1. Fresh cache: skip the network entirely.
  if (hit && hit.at && (Date.now() - hit.at) < TTL_MS) {
    return { status: 200, data: hit.data, cached: true };
  }

  // 2. Try live (authenticated -> public).
  var live = fetchLive(app, url);
  if (live && live.status === 200) {
    writeCacheEntry(app, url, live.data);
    return live;
  }

  // 3. Live failed (e.g. 403 rate-limit): serve stale cache if we have any.
  if (hit && hit.data !== undefined) {
    return { status: 200, data: hit.data, stale: true };
  }

  // 4. Nothing cached and live failed: report the real status.
  return live || { status: 0, data: null };
}

/** When `url` was last stored (ms), 0 when never. */
function storedAt(app, url) {
  var hit = readEntry(app, url);
  return (hit && hit.at) || 0;
}

// get() is the read path; remember() lets a job that already holds a fresh
// GitHub payload (the hourly metrics snapshot lists every repo in one call)
// store it under the URL a page would request, so the page has data to serve
// even when its own live call is refused.
module.exports = { get: ghGet, remember: writeCacheEntry, storedAt: storedAt };
