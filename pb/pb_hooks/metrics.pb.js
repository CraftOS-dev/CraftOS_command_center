/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations > Metrics / KPIs (lib_routes_metrics.js, lib_metrics.js).
 *
 *   GET  /xapi/metrics/dashboard?days=90   live KPIs, charts' series and source freshness
 *   POST /xapi/metrics/refresh?days=90     re-sync Stripe, social, GitHub, PostHog now
 */

routerAdd('GET', '/xapi/metrics/dashboard', (e) => require(`${__hooks}/lib_routes_metrics.js`).dashboardGet(e));

routerAdd('POST', '/xapi/metrics/refresh', (e) => require(`${__hooks}/lib_routes_metrics.js`).refreshPost(e));
