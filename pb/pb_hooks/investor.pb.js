/// <reference path="../pb_data/types.d.ts" />
/**
 * Investor view: one read-only page with what an investor looks at (latest
 * update, key numbers, runway, traction, roadmap, goals, team). Handlers live
 * in lib_routes_investor.js so the agent operation runs the same code.
 */

// GET /xapi/investor/overview: everything the Investor view draws.
routerAdd('GET', '/xapi/investor/overview', (e) => require(`${__hooks}/lib_routes_investor.js`).overviewGet(e));
