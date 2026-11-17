/// <reference path="../pb_data/types.d.ts" />
/**
 * Live visitor map data — unique visitor locations from PostHog.
 *
 * PostHog auto-enriches events with GeoIP properties ($geoip_latitude,
 * $geoip_longitude, $geoip_city_name, $geoip_country_code). We run a HogQL
 * aggregate via the CraftBot bridge action `run_posthog_query` (the client
 * resolves project/host/auth from the connected PostHog account), grouping
 * unique persons by city so the Mission globe can plot real origins.
 *
 * The query is cached in app_settings (`visitor_map_cache`) for 15 minutes so
 * the Mission page's polling never hammers PostHog, and a failed refresh falls
 * back to the last good cache. Require INSIDE the route handler (Goja VMs).
 *
 * Capability: `run_posthog_query` must be in manifest.capabilities.actions —
 * the bridge reads that list per request. The literal callAction below is what
 * the validation gate scans to derive it.
 */

var CACHE_KEY = 'visitor_map_cache';
var TTL_MS = 15 * 60 * 1000;
var WINDOW_DAYS = 30;
var MAX_MARKERS = 200;

function geoQuery(days) {
  return [
    'SELECT',
    "  properties.$geoip_city_name AS city,",
    "  properties.$geoip_country_code AS country,",
    '  round(avg(toFloat(properties.$geoip_latitude)), 2) AS lat,',
    '  round(avg(toFloat(properties.$geoip_longitude)), 2) AS lon,',
    '  count(DISTINCT person_id) AS visitors',
    'FROM events',
    'WHERE timestamp > now() - INTERVAL ' + days + ' DAY',
    '  AND properties.$geoip_latitude IS NOT NULL',
    '  AND properties.$geoip_longitude IS NOT NULL',
    'GROUP BY properties.$geoip_city_name, properties.$geoip_country_code',
    'ORDER BY visitors DESC',
    'LIMIT ' + MAX_MARKERS,
  ].join(' ');
}

// Live PostHog fetch -> { ok, markers, total, error }.
function fetchLive() {
  var bridge = require(`${__hooks}/_craftbot_bridge.js`);
  var res;
  try {
    res = bridge.callAction('run_posthog_query', { query: geoQuery(WINDOW_DAYS), refresh: 'blocking' });
  } catch (err) {
    return { ok: false, markers: [], total: 0, error: String((err && err.message) || err) };
  }
  if (!res || res.status !== 200) {
    return { ok: false, markers: [], total: 0, error: 'posthog ' + (res ? (res.status + ' ' + String(res.error || res.data || '').slice(0, 160)) : 'no response') };
  }
  var data = res.data;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { data = {}; } }
  // PostHog wraps the query response one level down: { result: { results: [...],
  // columns: [...] } }. Fall back to other shapes just in case.
  var qr = (data && data.result) ? data.result : (data || {});
  var rows = qr.results || (data && data.results) || (data && data.data && data.data.results) || [];
  var markers = [];
  var total = 0;
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (!row || typeof row.length !== 'number') continue;
    var city = row[0] || '';
    var country = row[1] || '';
    var lat = Number(row[2]);
    var lon = Number(row[3]);
    var visitors = Number(row[4]) || 0;
    if (!isFinite(lat) || !isFinite(lon)) continue;
    if (lat === 0 && lon === 0) continue;      // GeoIP "unknown" fallback
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    markers.push({ lat: lat, lon: lon, label: String(city || country || 'Unknown'), country: String(country), visitors: visitors });
    total += visitors;
  }
  return { ok: true, markers: markers, total: total, error: null };
}

// Cached accessor used by the route.
function getVisitors(app) {
  var U = require(`${__hooks}/lib_util.js`);

  function readCache() {
    try {
      var raw = U.getSetting(app, CACHE_KEY, '');
      if (!raw) return null;
      var c = JSON.parse(raw);
      return (c && Array.isArray(c.markers)) ? c : null;
    } catch (e) { return null; }
  }

  var cached = readCache();
  if (cached && cached.syncedAt) {
    var age = Date.now() - new Date(cached.syncedAt).getTime();
    if (age >= 0 && age < TTL_MS) return cached;   // fresh -> serve cache
  }

  var live = fetchLive();
  if (!live.ok) {
    // Refresh failed: serve last good cache (flagged stale) rather than nothing.
    if (cached) { cached.stale = true; cached.error = live.error; return cached; }
    return { markers: [], total: 0, source: 'posthog', syncedAt: new Date().toISOString(), error: live.error };
  }

  var out = {
    markers: live.markers,
    total: live.total,
    windowDays: WINDOW_DAYS,
    source: 'posthog',
    syncedAt: new Date().toISOString(),
    error: null,
  };
  try { U.setSetting(app, CACHE_KEY, JSON.stringify(out), 'Cached PostHog visitor locations for the Mission globe'); } catch (e) { /* best effort */ }
  return out;
}

module.exports = { getVisitors: getVisitors, geoQuery: geoQuery };
