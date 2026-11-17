/// <reference path="../pb_data/types.d.ts" />
/**
 * Cash-flow rollup — the SINGLE source of truth for cash position, burn and
 * runway. Both the Money page summary (/xapi/cash-flow/summary) and the Mission
 * Control runway tile derive from the imported `cash_flow_entries` ledger via
 * summary(), so the two pages can never disagree. Require inside handlers
 * (Goja pooled VMs cannot see file scope):
 *   const CF = require(`${__hooks}/lib_cashflow.js`);
 *   const cf = CF.summary(app, 'usd');
 *
 * `currency` selects which stored column to sum: 'usd' → canonical `amount`,
 * 'jpy' → `amount_jpy`. Never throws on an empty ledger (returns zeros).
 */
function summary(app, currency) {
  const U = require(`${__hooks}/lib_util.js`);

  let cur = String(currency || 'usd').toLowerCase();
  if (cur !== 'jpy') cur = 'usd';
  const amtField = cur === 'jpy' ? 'amount_jpy' : 'amount';

  const round2 = (x) => Math.round(x * 100) / 100;
  const pad2 = (n) => (n < 10 ? '0' + n : '' + n);
  const pad4 = (n) => ('0000' + n).slice(-4);

  const INCOME_CATEGORIES = ['revenue', 'investment', 'refund', 'other'];
  const EXPENSE_CATEGORIES = ['salary', 'llm', 'saas', 'marketing', 'infra', 'contractor', 'office', 'taxes', 'other'];

  // "today" in UTC, mirroring datetime.utcnow().date().
  const nowIsoDate = new Date().toISOString();
  const asOf = nowIsoDate.slice(0, 10);        // YYYY-MM-DD
  const period = nowIsoDate.slice(0, 7);       // YYYY-MM
  const curYear = Number(nowIsoDate.slice(0, 4));
  const curMonth = Number(nowIsoDate.slice(5, 7)); // 1-12

  // Pull everything up front (cheap for these volumes). Never throws on empty.
  let rows = [];
  try {
    rows = app.findRecordsByFilter('cash_flow_entries', '', 'occurred_at', 0, 0, {}).filter(Boolean);
  } catch (err) { rows = []; }

  // 12-month series (oldest -> newest), zero-filled, proper calendar months.
  const months = [];
  for (let i = 11; i >= 0; i--) {
    let y = curYear;
    let m = curMonth - i;
    while (m <= 0) { m += 12; y -= 1; }
    months.push(pad4(y) + '-' + pad2(m));
  }

  const byMonthIncome = {};
  const byMonthExpense = {};
  let mtdIncome = 0.0;
  let mtdExpense = 0.0;
  const byCategoryMtd = {};
  const burnWindow = {}; // closed-month expenses (excludes current month)

  for (const r of rows) {
    const occ = U.str(r.get('occurred_at')).slice(0, 7);
    const amt = U.num(r.get(amtField), 0);
    const kind = U.str(r.get('kind'));
    if (kind === 'income') {
      byMonthIncome[occ] = (byMonthIncome[occ] || 0) + amt;
      if (occ === period) mtdIncome += amt;
    } else {
      byMonthExpense[occ] = (byMonthExpense[occ] || 0) + amt;
      if (occ === period) {
        mtdExpense += amt;
        const cat = U.str(r.get('category')) || 'other';
        byCategoryMtd[cat] = (byCategoryMtd[cat] || 0) + amt;
      } else {
        burnWindow[occ] = (burnWindow[occ] || 0) + amt;
      }
    }
  }

  // Average burn from the most recent 3 closed months.
  const closedMonths = Object.keys(burnWindow).filter((m) => m < period).sort().slice(-3);
  let avgBurn = 0.0;
  if (closedMonths.length) {
    let s = 0;
    for (const m of closedMonths) s += burnWindow[m];
    avgBurn = s / closedMonths.length;
  }

  // Cash position: cumulative net across all entries to date.
  let cashNow = 0.0;
  for (const r of rows) {
    const amt = U.num(r.get(amtField), 0);
    cashNow += (U.str(r.get('kind')) === 'income') ? amt : -amt;
  }

  const series = months.map((m) => {
    const inc = byMonthIncome[m] || 0.0;
    const exp = byMonthExpense[m] || 0.0;
    return { month: m, income: round2(inc), expense: round2(exp), net: round2(inc - exp) };
  });

  // Cumulative cash line — anchored so the series ends at cashNow.
  let forwardNet = 0.0;
  for (const s of series) forwardNet += s.net;
  let running = cashNow - forwardNet;
  for (const s of series) {
    running += s.net;
    s.cash = round2(running);
  }

  const topCategoriesMtd = Object.keys(byCategoryMtd)
    .map((cat) => ({ category: cat, amount: byCategoryMtd[cat] }))
    .sort((x, y) => y.amount - x.amount)
    .slice(0, 6)
    .map((o) => ({ category: o.category, amount: round2(o.amount) }));

  const runwayMonths = avgBurn > 0 ? (cashNow / avgBurn) : null;

  return {
    asOf: asOf,
    currency: cur,
    cashNow: round2(cashNow),
    mtdIncome: round2(mtdIncome),
    mtdExpense: round2(mtdExpense),
    mtdNet: round2(mtdIncome - mtdExpense),
    avgMonthlyBurn: round2(avgBurn),
    runwayMonths: runwayMonths !== null ? Math.round(runwayMonths * 10) / 10 : null,
    series: series,
    topCategoriesMtd: topCategoriesMtd,
    incomeCategories: INCOME_CATEGORIES,
    expenseCategories: EXPENSE_CATEGORIES,
    totalEntries: rows.length,
  };
}

module.exports = { summary };
