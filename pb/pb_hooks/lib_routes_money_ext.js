/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for money_ext.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// POST /xapi/revenues/sync
function revenueSync(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const I = require(`${__hooks}/lib_integrations.js`);
  const R = require(`${__hooks}/lib_revenue.js`);

  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const round2 = (x) => Math.round(x * 100) / 100;
  const period = new Date().toISOString().slice(0, 7); // YYYY-MM (UTC)

  // Existing current-month row (used both for upsert and for graceful degrade).
  const existing = U.firstOrNull(e.app, 'revenues', 'period_month = {:p}', { p: period });

  // Bridge unavailable -> return whatever we already have (or empty), no 500.
  if (!I.isAvailable()) {
    return e.json(200, existing ? U.serialize(e.app, 'revenues', existing) : {});
  }

  let result;
  try {
    result = I.proxy('stripe', 'GET', 'https://api.stripe.com/v1/subscriptions?status=active&limit=100&expand[]=data.discounts.coupon');
  } catch (err) {
    return e.json(200, existing ? U.serialize(e.app, 'revenues', existing) : {});
  }

  // Stripe/bridge failure -> record it (like V1) and degrade to existing/empty.
  if (!result || result.status !== 200) {
    try {
      U.activity(e.app, {
        actor: 'scheduler',
        kind: 'sync.failed',
        target: 'stripe_revenue',
        summary: 'Stripe sync failed: ' + (result ? result.status : 'n/a') + ' ' +
          String((result && (result.data || result.error)) || '').slice(0, 200),
        status: 'error',
      });
    } catch (err) { /* never let logging break the response */ }
    return e.json(200, existing ? U.serialize(e.app, 'revenues', existing) : {});
  }

  // Aggregate MRR the way Stripe reports it: per-currency minor units, net of
  // discounts, active subs only, converted to USD (see lib_revenue.js).
  const data = (result && result.data) || {};
  const subs = data && Array.isArray(data.data) ? data.data : [];
  const agg = R.computeMrr(e.app, subs);

  // Upsert the current-month row (MRR/ARR stored in USD).
  let rec = existing;
  if (!rec) {
    rec = new Record(e.app.findCollectionByNameOrId('revenues'));
    rec.set('period_month', period);
  }
  rec.set('mrr', agg.mrrUsd);
  rec.set('arr', agg.arrUsd);
  rec.set('customer_count', agg.customerCount);
  rec.set('synced_at', U.nowIso());
  e.app.save(rec);

  // Audit trail: native per-currency breakdown so the USD figure is checkable
  // against Stripe (e.g. byCurrency.jpy should match Stripe's MRR).
  try {
    U.activity(e.app, {
      actor: 'admin',
      kind: 'revenue.sync',
      target: 'stripe_revenue',
      summary: 'MRR $' + agg.mrrUsd + ' (gross $' + agg.grossUsd + ') from ' +
        JSON.stringify(agg.byCurrency) + ' · ' + agg.customerCount + ' customers' +
        (agg.unknownCurrencies.length ? ' · unmapped currencies: ' + agg.unknownCurrencies.join(',') : ''),
      status: 'success',
    });
  } catch (err) { /* logging must never break the response */ }

  return e.json(200, U.serialize(e.app, 'revenues', rec));
}

// GET /xapi/cash-flow/summary
function cashFlowSummary(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const CF = require(`${__hooks}/lib_cashflow.js`);

  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  // Currency toggle: 'usd' sums the canonical `amount`; 'jpy' sums `amount_jpy`.
  let cur = 'usd';
  try { cur = String((e.requestInfo().query || {}).currency || 'usd').toLowerCase(); } catch (err) { cur = 'usd'; }

  // The rollup lives in lib_cashflow so this endpoint and Mission Control's
  // runway tile compute cash/burn/runway identically (single source of truth).
  return e.json(200, CF.summary(e.app, cur));
}

module.exports = { revenueSync, cashFlowSummary };
