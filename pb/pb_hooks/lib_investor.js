/// <reference path="../pb_data/types.d.ts" />
/**
 * Investor dashboard: what an investor looks at, from the app's own sources.
 *
 * Every number comes from the sources the rest of the app already uses, so the
 * investor page can never disagree with Money, Mission or Metrics:
 *   - revenue, cash, burn, runway, stars, visitors, followers and source
 *     freshness from lib_metrics.dashboard (which reads lib_cashflow.summary)
 *   - the latest investor update marked Sent (Money > Investor updates)
 *   - roadmap_items, objectives + key_results and team_members, summarised
 *
 * Require inside handlers (Goja pooled VMs cannot see file scope):
 *   const IV = require(`${__hooks}/lib_investor.js`);
 */

var LIST_CAP = 3;
var NOW_CAP = 4;

function rows(app, coll, filter, sort, params) {
  try {
    return app.findRecordsByFilter(coll, filter || "id != ''", sort || '', 0, 0, params || {}).filter(Boolean);
  } catch (err) {
    return [];
  }
}

function quarterOf(d) {
  return d.getUTCFullYear() + '-Q' + (Math.floor(d.getUTCMonth() / 3) + 1);
}

function nextQuarter(q) {
  var y = Number(q.slice(0, 4));
  var n = Number(q.slice(6));
  return n === 4 ? (y + 1) + '-Q1' : y + '-Q' + (n + 1);
}

function addMonths(month, n) {
  var y = Number(month.slice(0, 4));
  var m = Number(month.slice(5, 7)) - 1 + n;
  y += Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  return y + '-' + (m < 9 ? '0' : '') + (m + 1);
}

/** "CraftOS K.K." from the financial plan's legal entity, else ''. */
function companyName(app) {
  var r = rows(app, 'financial_plan', "kind = 'assumption' && name = 'Legal entity'");
  if (!r.length) return '';
  return String(r[0].get('value') || '').split(' / ')[0].trim();
}

function latestUpdate(app) {
  var r = rows(app, 'investor_updates', "status = 'sent'", '-period_month,-sent_at');
  if (!r.length) return null;
  var u = r[0];
  return {
    title: String(u.get('title') || ''),
    periodMonth: String(u.get('period_month') || ''),
    highlights: String(u.get('highlights') || ''),
    asks: String(u.get('asks') || ''),
    sentAt: String(u.get('sent_at') || ''),
  };
}

/** Sum of every platform's followers per day, on days where all of them have a value. */
function followerTotals(social) {
  var withSeries = social.filter(function (s) { return s.series.length; });
  if (!withSeries.length) return [];
  var maps = withSeries.map(function (s) {
    var m = {};
    s.series.forEach(function (p) { m[p.day] = p.value; });
    return m;
  });
  var days = {};
  withSeries.forEach(function (s) { s.series.forEach(function (p) { days[p.day] = true; }); });
  return Object.keys(days).sort().filter(function (d) {
    return maps.every(function (m) { return m[d] !== undefined; });
  }).map(function (d) {
    return { day: d, value: maps.reduce(function (a, m) { return a + m[d]; }, 0) };
  });
}

function roadmap(app, quarter) {
  var next = nextQuarter(quarter);
  var products = rows(app, 'products', "id != ''", 'created');
  var items = rows(app, 'roadmap_items', "status != 'cut'", 'target_date,pos_x');
  var groups = products.map(function (p) { return { id: p.id, name: String(p.get('name') || '') }; });
  groups.push({ id: '', name: 'Company' });

  var title = function (r) { return String(r.get('title') || '').trim(); };
  var st = function (r) { return String(r.get('status') || ''); };
  var targetOf = function (r) { return String(r.get('target_date') || ''); };

  var out = [];
  groups.forEach(function (g) {
    var mine = items.filter(function (r) {
      var pid = String(r.get('product_id') || '');
      return g.id ? pid === g.id : !groups.some(function (x) { return x.id && x.id === pid; });
    });
    var inQ = mine.filter(function (r) { return String(r.get('quarter') || '') === quarter; });
    var done = inQ.filter(function (r) { return st(r) === 'done'; });
    var planned = inQ.filter(function (r) { return st(r) === 'planned'; });
    // In progress is "now" whatever quarter it was planned for.
    var now = mine.filter(function (r) {
      var q = String(r.get('quarter') || '');
      return st(r) === 'in_progress' && (q === '' || q <= quarter);
    });
    var later = mine.filter(function (r) { return String(r.get('quarter') || '') === next && st(r) !== 'done'; });
    var total = inQ.length;
    if (!total && !now.length && !later.length) return;
    // Next: this quarter's planned items, soonest target first; else next quarter's.
    var nextItems = (planned.length ? planned : later).slice().sort(function (a, b) {
      var ta = targetOf(a) || '9999';
      var tb = targetOf(b) || '9999';
      return ta < tb ? -1 : ta > tb ? 1 : 0;
    });
    var shipped = done.slice().sort(function (a, b) {
      var ua = String(a.get('updated') || '');
      var ub = String(b.get('updated') || '');
      return ua < ub ? 1 : ua > ub ? -1 : 0;
    });
    out.push({
      name: g.name,
      quarterTotal: total,
      done: done.length,
      inProgress: inQ.filter(function (r) { return st(r) === 'in_progress'; }).length,
      planned: planned.length,
      shipped: shipped.slice(0, LIST_CAP).map(title),
      shippedMore: Math.max(0, shipped.length - LIST_CAP),
      now: now.slice(0, NOW_CAP).map(title),
      nowMore: Math.max(0, now.length - NOW_CAP),
      next: nextItems.slice(0, LIST_CAP).map(title),
      nextMore: Math.max(0, nextItems.length - LIST_CAP),
      nextIsLater: !planned.length && later.length > 0,
    });
  });
  return { quarter: quarter, nextQuarter: next, products: out };
}

function goals(app, quarter) {
  var objs = rows(app, 'objectives', "period = {:q} && status != 'archived'", 'created', { q: quarter });
  if (!objs.length) objs = rows(app, 'objectives', "status = 'active'", 'created');
  var krs = rows(app, 'key_results', "id != ''", 'created');
  return {
    period: objs.length ? String(objs[0].get('period') || quarter) : quarter,
    objectives: objs.map(function (o) {
      return {
        title: String(o.get('title') || ''),
        status: String(o.get('status') || ''),
        keyResults: krs.filter(function (k) { return String(k.get('objective_id') || '') === o.id; }).map(function (k) {
          return {
            title: String(k.get('title') || ''),
            metric: String(k.get('metric') || ''),
            start: Number(k.get('start_value')) || 0,
            current: Number(k.get('current_value')) || 0,
            target: Number(k.get('target_value')) || 0,
          };
        }),
      };
    }),
  };
}

function team(app) {
  return rows(app, 'team_members', "status != 'inactive'", 'created').map(function (m) {
    return { name: String(m.get('name') || ''), role: String(m.get('role_title') || '') };
  }).filter(function (m) { return m.name; });
}

/** Days from `from` to `to` (inclusive), YYYY-MM-DD. */
function daysBetween(from, to) {
  var out = [];
  var t = Date.parse(from + 'T00:00:00Z');
  var end = Date.parse(to + 'T00:00:00Z');
  while (t <= end && out.length < 4000) {
    out.push(new Date(t).toISOString().slice(0, 10));
    t += 86400000;
  }
  return out;
}

/**
 * A count series in which a day without a row means zero (product events):
 * filled from its first day to today. Empty when nothing was ever measured.
 */
function zeroFilled(points, today) {
  if (!points.length) return [];
  var m = {};
  points.forEach(function (p) { m[p.day] = p.value; });
  return daysBetween(points[0].day, today).map(function (d) { return { day: d, value: m[d] || 0 }; });
}

/** People per event over the last 30 days, from the metrics job's PostHog breakdown. */
function funnel(web) {
  var people = {};
  (web.events || []).forEach(function (e) { people[e.event] = e.people; });
  var steps = [
    { key: 'visitors', label: 'Visited the website', event: '$pageview' },
    { key: 'waitlist', label: 'Joined the waitlist', event: 'waitlist_joined' },
    { key: 'signups', label: 'Signed up', event: 'signup_completed' },
    { key: 'instances', label: 'Created an instance', event: 'instance_created' },
  ].map(function (s) { return { key: s.key, label: s.label, people: Number(people[s.event]) || 0 }; });
  return { days: 30, at: web.at || '', steps: steps.some(function (s) { return s.people > 0; }) ? steps : [] };
}

/**
 * Everything the Investor dashboard draws. Daily series carry the full history
 * so the page's period switch (30 days, 90 days, 12 months, all) needs no
 * second request; months carry revenue and the cash ledger.
 */
function overview(app) {
  var M = require(`${__hooks}/lib_metrics.js`);
  var d = M.dashboard(app, 0);
  var now = new Date();
  var today = now.toISOString().slice(0, 10);
  var month = today.slice(0, 7);
  var quarter = quarterOf(now);
  var all = '0000-00-00';

  // Revenue: Stripe MRR and paying customers per month.
  var revenue = d.revenue.all.map(function (m) { return { month: m.month, mrr: m.mrr, arr: m.arr, customers: m.customers }; });

  // Cash: month-end balance, money in and out per month (net burn = out - in).
  var runway = d.cash.runwayMonths;
  var burn = Number(d.cash.avgMonthlyBurn) || 0;
  var cashOutMonth = runway !== null && runway !== undefined && runway > 0 ? addMonths(month, Math.floor(runway)) : '';
  var cashMonths = d.cash.months.map(function (m) {
    var income = Number(m.income) || 0;
    var expense = Number(m.expense) || 0;
    return { month: m.month, cash: m.cash, income: income, expense: expense, netBurn: expense - income };
  });

  // GitHub: the main product repo, and the total across product repos.
  var repos = d.github.repos;
  var main = repos.filter(function (r) { return r.repo === d.github.mainRepo; })[0] || repos[0] || null;
  var totalStars = repos.reduce(function (s, r) { return s + (r.stars || 0); }, 0);

  var social = d.social;
  var followers = social.reduce(function (s, x) { return s + (x.followers || 0); }, 0);
  var web = d.web;

  return {
    asOf: d.asOf,
    today: today,
    company: companyName(app),
    update: latestUpdate(app),
    revenue: revenue,
    cash: {
      cashNow: d.cash.cashNow,
      avgMonthlyBurn: burn,
      runwayMonths: runway,
      runwayAlert: d.cash.runwayAlert,
      cashOutMonth: cashOutMonth,
      currentMonth: month,
      months: cashMonths,
    },
    // Daily series, oldest first, for the explorer and the tiles.
    series: {
      visitors: web.days.map(function (x) { return { day: x.day, value: x.visitors }; }),
      newVisitors: web.days.map(function (x) { return { day: x.day, value: x.newVisitors }; }),
      pageviews: web.days.map(function (x) { return { day: x.day, value: x.pageviews }; }),
      signups: zeroFilled(M.seriesFor(app, 'product.signups', all), today),
      instances: zeroFilled(M.seriesFor(app, 'product.instances', all), today),
      waitlist: zeroFilled(M.seriesFor(app, 'product.waitlist', all), today),
      stars: main ? main.series : [],
      followers: followerTotals(social),
    },
    github: {
      mainRepo: main ? main.repo : '',
      mainName: main ? main.name : '',
      stars: main ? main.stars : null,
      totalStars: totalStars,
      repoCount: repos.length,
    },
    community: {
      followers: followers,
      platforms: social.map(function (s) { return { label: s.label, followers: s.followers }; }),
    },
    funnel: funnel(web),
    countries: (web.countries || []).slice(0, 8),
    roadmap: roadmap(app, quarter),
    goals: goals(app, quarter),
    team: team(app),
    sources: d.sources.filter(function (s) { return s.key !== 'crm'; }),
  };
}

module.exports = { overview: overview };
