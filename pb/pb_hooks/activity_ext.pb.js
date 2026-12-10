/// <reference path="../pb_data/types.d.ts" />
/**
 * Activity page chart data. The list itself is served by crud.pb.js
 * (crud_cfg `activity`).
 *
 *   GET /xapi/activity/daily?days=30&tz=540   per-day counts by source (admin)
 */

routerAdd('GET', '/xapi/activity/daily', (e) => require(`${__hooks}/lib_routes_activity.js`).daily(e));
