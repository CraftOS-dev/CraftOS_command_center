/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for mission_ext.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// GET /xapi/mission/overview
function overview(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer', { investor: true });
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  try {
    const app = e.app;

    // ---- time anchors (V1: datetime.utcnow) ---------------------------
    const now = new Date();
    const nowIsoStr = now.toISOString();
    const today = nowIsoStr.slice(0, 10);          // %Y-%m-%d
    const currentMonth = nowIsoStr.slice(0, 7);    // %Y-%m
    const asOf = U.nowIso();

    // first record helper (PB findRecordsByFilter, limit 1)
    const firstRec = (coll, sort, filter, params) => {
      const rows = app
        .findRecordsByFilter(coll, filter || "id != ''", sort, 1, 0, params || {})
        .filter(Boolean);
      return rows.length ? rows[0] : null;
    };

    // ---- Stripe revenue snapshot + cash-flow rollup -------------------
    const latestRevenue = firstRec('revenues', '-period_month');

    // Cash / burn / runway come from the imported cash_flow_entries ledger
    // (single source of truth shared with the Money page), NOT the legacy manual
    // `accounts` collection, which is empty here and left the tile reading 0.
    const cf = require(`${__hooks}/lib_cashflow.js`).summary(app, 'usd');
    const cfByMonth = {};
    for (const s of cf.series) cfByMonth[s.month] = s;
    const cfAvgBurn = U.num(cf.avgMonthlyBurn, 0);

    // ---- 12-month window (calendar months, oldest -> newest) ----------
    // The old "first-of-month - 32*i days" stepping skipped whole months
    // (e.g. Sep 1 - 32d = Jul 31 dropped August) and misaligned the charts.
    const dayMs = 24 * 60 * 60 * 1000;
    const last12Months = [];
    for (let i = 11; i >= 0; i--) {
      let y = now.getUTCFullYear();
      let m = now.getUTCMonth() + 1 - i; // 1-12
      while (m <= 0) { m += 12; y -= 1; }
      const mm = (m < 10 ? '0' + m : '' + m);
      last12Months.push(y + '-' + mm);
    }

    // Per-month runway trend: cash at each month end / current average burn.
    const accountsSeries = last12Months.map((m) => {
      const s = cfByMonth[m];
      const cash = s ? U.num(s.cash, 0) : null;
      const runway = (cash !== null && cfAvgBurn > 0)
        ? Math.max(0, Math.round((cash / cfAvgBurn) * 10) / 10)
        : null;
      return {
        month: m,
        cash: cash,
        burn: s ? U.num(s.expense, 0) : null,
        runway: runway,
      };
    });

    // revenues keyed by period_month
    const revenuesByMonth = {};
    app.findRecordsByFilter('revenues', "id != ''", 'period_month', 0, 0, {})
      .filter(Boolean)
      .forEach((r) => { revenuesByMonth[U.str(r.get('period_month'))] = r; });
    const revenueSeries = last12Months.map((m) => {
      const r = revenuesByMonth[m];
      return {
        month: m,
        mrr: r ? U.num(r.get('mrr')) : 0.0,
        customers: r ? U.num(r.get('customer_count')) : 0,
      };
    });

    // ---- GitHub stars metric ------------------------------------------
    const starsRepo = U.str(U.getSetting(app, 'github_stars_repo', '')).trim();
    let githubStars = null;
    if (starsRepo) {
      const latestSnap = firstRec('repo_star_snapshots', '-recorded_at', 'repo = {:r}', { r: starsRepo });
      // one point per day (last value that day), last 30 days
      const cutoff = new Date(now.getTime() - 30 * dayMs).toISOString().replace('Z', '').replace(/\.\d+/, '');
      const daily = {};
      app.findRecordsByFilter(
        'repo_star_snapshots',
        'repo = {:r} && recorded_at >= {:c}',
        'recorded_at',
        0, 0,
        { r: starsRepo, c: cutoff },
      ).filter(Boolean).forEach((snap) => {
        const day = U.str(snap.get('recorded_at')).slice(0, 10);
        daily[day] = U.num(snap.get('stars'));
      });
      githubStars = {
        repo: starsRepo,
        stars: latestSnap ? U.num(latestSnap.get('stars')) : null,
        updatedAt: latestSnap ? U.iso(latestSnap.get('recorded_at')) : null,
        series: Object.keys(daily).sort().map((d) => ({ date: d, stars: daily[d] })),
      };
    }

    // ---- today's announcement -----------------------------------------
    const annRec = U.firstOrNull(app, 'announcements', 'for_date = {:d}', { d: today });
    const announcement = annRec ? U.serialize(app, 'announcements', annRec) : null;

    // ---- money tiles: cash/burn/runway from the ledger, MRR from Stripe ---
    const money = {
      cashBalance: U.num(cf.cashNow, 0),
      monthlyBurn: U.num(cf.avgMonthlyBurn, 0),
      runwayMonths: (cf.runwayMonths === null || cf.runwayMonths === undefined) ? 0 : U.num(cf.runwayMonths, 0),
      mrr: latestRevenue ? U.num(latestRevenue.get('mrr')) : 0,
      arr: latestRevenue ? U.num(latestRevenue.get('arr')) : 0,
      customers: latestRevenue ? U.num(latestRevenue.get('customer_count')) : 0,
    };

    return e.json(200, {
      asOf: asOf,
      today: today,
      currentMonth: currentMonth,
      money: money,
      series: {
        accounts: accountsSeries,
        revenue: revenueSeries,
      },
      githubStars: githubStars,
      announcement: announcement,
    });
  } catch (err) {
    return e.json(500, { detail: 'mission overview failed: ' + err });
  }
}

// GET /xapi/calendar/feed: everything Mission's calendar draws, as
// [{id, date, title, type, description, sourceId}]. Compliance deadlines are
// admin data (crud_cfg compliance-items), so only an admin's feed has them.
function calendarFeed(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer', { investor: true });
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const rows = (coll, filter, sort) => {
    try { return e.app.findRecordsByFilter(coll, filter, sort, 0, 0).filter(Boolean); } catch (err) { return []; }
  };
  const s = (r, k) => String(r.get(k) || '');
  const out = [];
  rows('roadmap_items', "target_date != ''", 'target_date').forEach((r) => {
    out.push({ id: 'roadmap-' + r.id, date: s(r, 'target_date').slice(0, 10), title: s(r, 'title'), type: 'roadmap', description: s(r, 'description'), sourceId: r.id });
  });
  if (String(a.user.get('role')) === 'admin') {
    rows('compliance_items', "due_date != ''", 'due_date').forEach((r) => {
      out.push({ id: 'compliance-' + r.id, date: s(r, 'due_date').slice(0, 10), title: s(r, 'name'), type: 'compliance', description: s(r, 'notes'), sourceId: r.id });
    });
  }
  rows('calendar_events', "event_date != ''", 'event_date').forEach((r) => {
    out.push({ id: 'custom-' + r.id, date: s(r, 'event_date').slice(0, 10), title: s(r, 'title'), type: 'custom', description: s(r, 'description'), sourceId: r.id });
  });
  return e.json(200, out);
}

// POST /xapi/calendar/events {title, event_date, description}
function calendarCreate(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const b = U.safeBody(e);
  const title = U.str(b.title).trim();
  const day = U.str(b.event_date).trim();
  if (!title) return e.json(400, { detail: 'title is required' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return e.json(400, { detail: 'event_date must be YYYY-MM-DD' });
  const rec = new Record(e.app.findCollectionByNameOrId('calendar_events'));
  rec.set('title', title);
  rec.set('event_date', day);
  rec.set('description', U.str(b.description).trim());
  rec.set('event_type', 'custom');
  try { e.app.save(rec); } catch (err) { return e.json(400, { detail: String(err) }); }
  return e.json(200, { id: rec.id, title: title, eventDate: day });
}

// DELETE /xapi/calendar/events/{id}
function calendarDelete(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  let rec;
  try { rec = e.app.findRecordById('calendar_events', e.request.pathValue('id')); } catch (err) { return e.json(404, { detail: 'Event not found' }); }
  e.app.delete(rec);
  return e.json(200, { status: 'deleted' });
}

module.exports = { overview, calendarFeed, calendarCreate, calendarDelete };
