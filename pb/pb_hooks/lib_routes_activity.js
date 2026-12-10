/**
 * Activity page routes (activity_ext.pb.js). Handlers require their libs
 * inside the function (Goja hooks).
 */

/** Per-day counts for the last `days` days (1 to 90, default 30), split by
 *  source (people, agent, scheduler) with warnings + errors counted apart.
 *  `tz` is minutes east of UTC that days are counted in (default 0). Every day
 *  in the window is present, oldest first. */
function daily(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const gate = A.auth(e, 'admin');
  if (!gate.ok) return e.json(gate.code, { detail: gate.msg });
  let q = {};
  try { q = e.requestInfo().query || {}; } catch (err) { q = {}; }
  const days = Math.max(1, Math.min(90, Math.round(Number(q.days) || 30)));
  const tz = Math.max(-840, Math.min(840, Math.round(Number(q.tz) || 0)));

  // Local midnight `days - 1` days ago, as a UTC instant.
  const localNow = new Date(Date.now() + tz * 60000);
  const startLocal = Date.UTC(localNow.getUTCFullYear(), localNow.getUTCMonth(), localNow.getUTCDate()) - (days - 1) * 86400000;
  const cutoff = new Date(startLocal - tz * 60000).toISOString().replace('T', ' ');

  const out = [];
  const byDay = {};
  for (let i = 0; i < days; i++) {
    const day = new Date(startLocal + i * 86400000).toISOString().slice(0, 10);
    const row = { day: day, people: 0, agent: 0, scheduler: 0, issues: 0 };
    byDay[day] = row;
    out.push(row);
  }

  const rows = arrayOf(new DynamicModel({ day: '', actor: '', n: 0, issues: 0 }));
  e.app.db()
    .newQuery(
      "SELECT strftime('%Y-%m-%d', created, {:shift}) AS day, actor, COUNT(*) AS n, " +
      "SUM(CASE WHEN status IN ('warning', 'error') THEN 1 ELSE 0 END) AS issues " +
      'FROM activity_log WHERE created >= {:cutoff} GROUP BY day, actor'
    )
    .bind({ shift: (tz >= 0 ? '+' : '') + tz + ' minutes', cutoff: cutoff })
    .all(rows);
  for (const r of rows) {
    const d = byDay[r.day];
    if (!d) continue;
    d[U.activitySource(r.actor)] += r.n;
    d.issues += r.issues;
  }
  return e.json(200, { days: out, tz: tz });
}

module.exports = { daily: daily };
