/// <reference path="../pb_data/types.d.ts" />
/**
 * Growth > SNS routes (logic in lib_sns.js; required INSIDE each handler,
 * Goja pooled VMs cannot see file-scope values).
 *
 *   GET  /xapi/sns/accounts        accounts + 90-day follower series
 *   PUT  /xapi/sns/accounts/{id}   edit profile fields / manual metrics
 *   POST /xapi/sns/sync            sync the auto platforms now
 */

routerAdd('GET', '/xapi/sns/accounts', (e) => require(`${__hooks}/lib_routes_sns_ext.js`).accountsList(e));

routerAdd('PUT', '/xapi/sns/accounts/{id}', (e) => require(`${__hooks}/lib_routes_sns_ext.js`).accountUpdate(e));

routerAdd('POST', '/xapi/sns/sync', (e) => require(`${__hooks}/lib_routes_sns_ext.js`).sync(e));
