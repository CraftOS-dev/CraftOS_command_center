/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations > Metrics / KPIs routes. Data and the snapshot job live in
 * lib_metrics.js; require INSIDE handlers (Goja pooled VMs).
 */

// The sync jobs behind the page, run in this order by Refresh.
var REFRESH_JOBS = ['stripe_revenue', 'sns_sync', 'github_stars', 'metrics_snapshot'];

function rangeOf(e) {
  var q = {};
  try { q = e.requestInfo().query || {}; } catch (err) { q = {}; }
  var days = parseInt(q.days, 10);
  return isNaN(days) ? 90 : days;
}

// GET /xapi/metrics/dashboard?days=90   (days=0: all history)
function dashboardGet(e) {
  var A = require(`${__hooks}/lib_auth.js`);
  var a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  return e.json(200, require(`${__hooks}/lib_metrics.js`).dashboard(e.app, rangeOf(e)));
}

// POST /xapi/metrics/refresh?days=90: re-sync every source now, then answer
// with the fresh dashboard plus each job's result.
function refreshPost(e) {
  var A = require(`${__hooks}/lib_auth.js`);
  var a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  var runs = require(`${__hooks}/lib_scheduler.js`).runNow(e.app, REFRESH_JOBS);
  var out = require(`${__hooks}/lib_metrics.js`).dashboard(e.app, rangeOf(e));
  out.refresh = runs;
  return e.json(200, out);
}

module.exports = { dashboardGet: dashboardGet, refreshPost: refreshPost };
