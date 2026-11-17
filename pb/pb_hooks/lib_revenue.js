/// <reference path="../pb_data/types.d.ts" />
/**
 * Stripe MRR computation, shared by the manual sync (money_ext.pb.js) and the
 * scheduled job (lib_scheduler.js). Computes MRR the way Stripe reports it and
 * returns it in USD so the UI's "$" is correct.
 *
 * Correctness rules (the old inline code got these wrong):
 *  - Minor units: Stripe amounts are in the currency's smallest unit. Only
 *    2-decimal currencies divide by 100. Zero-decimal currencies (JPY, KRW, …)
 *    are already whole units; three-decimal currencies divide by 1000. The old
 *    code divided everything by 100, so a ¥94,054 sub read as ¥940.54.
 *  - Currency: each subscription is converted from its own currency to USD.
 *    The old code summed raw amounts across currencies and labelled them "$".
 *  - Discounts: Stripe MRR is NET of coupons; we subtract percent/amount off.
 *  - Trials: Stripe MRR excludes non-active subs; we count status === 'active'.
 *
 * FX: `fx_rates_usd` app-setting — JSON map of lowercase currency -> USD per 1
 * unit, e.g. {"jpy":0.0067,"eur":1.08}. Missing entries fall back to defaults
 * below; unknown currencies are reported (not silently counted as USD).
 *
 * Require INSIDE handlers (Goja route/cron VMs are isolated per call).
 */

// Stripe zero-decimal currencies: amount is the whole unit (no /100).
var ZERO_DECIMAL = {
  bif: 1, clp: 1, djf: 1, gnf: 1, jpy: 1, kmf: 1, krw: 1, mga: 1,
  pyg: 1, rwf: 1, ugx: 1, vnd: 1, vuv: 1, xaf: 1, xof: 1, xpf: 1,
};
// Stripe three-decimal currencies: amount is 1/1000 of the unit.
var THREE_DECIMAL = { bhd: 1, jod: 1, kwd: 1, omr: 1, tnd: 1 };

function minorPerMajor(currency) {
  var c = String(currency || 'usd').toLowerCase();
  if (ZERO_DECIMAL[c]) return 1;
  if (THREE_DECIMAL[c]) return 1000;
  return 100;
}

// Fallback USD-per-1-unit rates when fx_rates_usd is unset for a currency.
function defaultRate(currency) {
  var c = String(currency || 'usd').toLowerCase();
  if (c === 'usd') return 1;
  if (c === 'jpy') return 1 / 149; // ≈0.00671; override in fx_rates_usd
  return null; // unknown -> flagged by caller
}

function fxRates(app) {
  try {
    var rows = app.findRecordsByFilter('app_settings', 'key = {:k}', '', 1, 0, { k: 'fx_rates_usd' }).filter(Boolean);
    if (rows.length) {
      var v = rows[0].get('value');
      var m = typeof v === 'string' ? JSON.parse(v) : v;
      if (m && typeof m === 'object') return m;
    }
  } catch (e) { /* fall through to defaults */ }
  return {};
}

function rateFor(currency, rates) {
  var c = String(currency || 'usd').toLowerCase();
  if (rates && rates[c] != null && isFinite(Number(rates[c]))) return Number(rates[c]);
  return defaultRate(c);
}

function monthlyFactor(interval, intervalCount) {
  var ic = Math.max(1, Number(intervalCount) || 1);
  if (interval === 'year') return 1 / (12 * ic);
  if (interval === 'week') return (52 / 12) / ic;
  if (interval === 'day') return 30 / ic;
  return 1 / ic; // month
}

// Net a subscription's monthly native total against its coupon(s), if present
// and expanded in the API response. A no-op when no coupon data is available,
// so it can never inflate the figure.
function applyDiscount(monthlyNative, sub) {
  // Collect each UNIQUE coupon once. Stripe surfaces the same discount through
  // both the deprecated `discount` field and the `discounts[]` array, and can
  // even list it more than once in `discounts[]`; applying every occurrence
  // compounds it (a 66% coupon read twice looks like ~89% off). Dedupe by
  // coupon id (falling back to a value signature) so each real coupon hits once.
  var seen = {};
  var coupons = [];
  function add(cp) {
    if (!cp) return;
    var key = cp.id ? String(cp.id) : 'p' + cp.percent_off + '_a' + cp.amount_off + '_' + (cp.currency || '');
    if (seen[key]) return;
    seen[key] = 1;
    coupons.push(cp);
  }
  if (sub.discount && sub.discount.coupon) add(sub.discount.coupon);
  if (Array.isArray(sub.discounts)) {
    for (var i = 0; i < sub.discounts.length; i++) {
      var d = sub.discounts[i];
      if (d && d.coupon) add(d.coupon); // unexpanded id -> skipped
    }
  }
  var amt = monthlyNative;
  for (var j = 0; j < coupons.length; j++) {
    var cp = coupons[j];
    // Match Stripe's MRR: MRR is the steady-state recurring amount, so only a
    // permanent (`forever`) coupon reduces it. Temporary coupons (`once` and
    // `repeating`) expire, so MRR counts those subscriptions at full price.
    if (cp.duration !== 'forever') continue;
    if (cp.percent_off != null) amt = amt * (1 - Number(cp.percent_off) / 100);
    else if (cp.amount_off != null) amt = Math.max(0, amt - Number(cp.amount_off) / minorPerMajor(cp.currency));
  }
  return amt;
}

var round2 = function (x) { return Math.round(x * 100) / 100; };

// subs: the array from Stripe's GET /v1/subscriptions response `data`.
// Returns { mrrUsd, arrUsd, grossUsd, customerCount, byCurrency, unknownCurrencies }.
// byCurrency holds NET monthly totals in each native currency (for auditing:
// byCurrency.jpy should equal Stripe's MRR when all revenue is in JPY).
function computeMrr(app, subs) {
  var rates = fxRates(app);
  var customers = {};
  var byCurrencyNet = {};
  var grossUsd = 0, netUsd = 0;
  var unknown = {};

  for (var s = 0; s < subs.length; s++) {
    var sub = subs[s];
    if (!sub) continue;
    if (sub.status && sub.status !== 'active') continue; // exclude trialing/past_due/etc.
    if (sub.customer) customers[String(sub.customer)] = 1;

    var items = sub.items && Array.isArray(sub.items.data) ? sub.items.data : [];
    var subMonthlyNative = 0;
    var subCurrency = null;
    for (var it = 0; it < items.length; it++) {
      var item = items[it];
      if (!item) continue;
      var price = item.price || {};
      var rec = price.recurring || {};
      if (!rec.interval) continue; // one-time price -> not recurring
      var currency = String(price.currency || 'usd').toLowerCase();
      if (!subCurrency) subCurrency = currency;
      var unit = Number(price.unit_amount || 0);
      var qty = Number(item.quantity || 1) || 1;
      var major = (unit / minorPerMajor(currency)) * qty;
      subMonthlyNative += major * monthlyFactor(rec.interval, rec.interval_count);
    }
    if (subCurrency == null) continue;

    var netNative = applyDiscount(subMonthlyNative, sub);
    byCurrencyNet[subCurrency] = (byCurrencyNet[subCurrency] || 0) + netNative;

    var grate = rateFor(subCurrency, rates);
    if (grate == null || !isFinite(grate)) { unknown[subCurrency] = 1; continue; }
    grossUsd += subMonthlyNative * grate;
    netUsd += netNative * grate;
  }

  var byCurrency = {};
  for (var k in byCurrencyNet) if (byCurrencyNet.hasOwnProperty(k)) byCurrency[k] = round2(byCurrencyNet[k]);

  return {
    mrrUsd: round2(netUsd),
    arrUsd: round2(netUsd * 12),
    grossUsd: round2(grossUsd),
    customerCount: Object.keys(customers).length,
    byCurrency: byCurrency,
    unknownCurrencies: Object.keys(unknown),
  };
}

module.exports = { computeMrr: computeMrr, fxRates: fxRates };
