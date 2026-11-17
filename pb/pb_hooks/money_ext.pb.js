/// <reference path="../pb_data/types.d.ts" />
/**
 * Money — special (non-CRUD) endpoints ported from V1 backend/api/money.py.
 *
 * The plain accounts/revenues/llm-costs/invoices/cash-flow/investor-updates
 * CRUD is handled generically by crud.pb.js (see crud_cfg.js). This file only
 * ports the two special routes:
 *   POST /xapi/revenues/sync   — Stripe MRR/ARR refresh of the current month.
 *   GET  /xapi/cash-flow/summary — 12-month cash-flow rollup + runway math.
 *
 * Handlers are self-contained (Goja pooled VMs cannot see file scope) — every
 * helper is required INSIDE the handler. Both degrade gracefully and never 500.
 *
 * NOTE: /xapi/cash-flow/summary is registered here as its own exact route. The
 * generic CRUD only registers /xapi/cash-flow and /xapi/cash-flow/{id}; Go's
 * mux matches exact patterns first, so "summary" is never treated as an {id}.
 */

// ---------------------------------------------------------------------------
// POST /xapi/revenues/sync  (role: admin)
// ---------------------------------------------------------------------------
routerAdd('POST', '/xapi/revenues/sync', (e) => require(`${__hooks}/lib_routes_money_ext.js`).revenueSync(e));

// ---------------------------------------------------------------------------
// GET /xapi/cash-flow/summary  (role: admin)
// ---------------------------------------------------------------------------
routerAdd('GET', '/xapi/cash-flow/summary', (e) => require(`${__hooks}/lib_routes_money_ext.js`).cashFlowSummary(e));
