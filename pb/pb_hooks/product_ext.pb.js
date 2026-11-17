/// <reference path="../pb_data/types.d.ts" />
/**
 * /xapi/products/{id}/github/* — Product ↔ GitHub proxy routes.
 * Ported byte-for-byte from V1 backend/api/product.py (GitHub endpoints only;
 * products CRUD lives in crud.pb.js). All GitHub traffic goes through the
 * CraftBot integration bridge (I.proxy), which injects auth. Every callback
 * runs in an isolated Goja VM, so all helpers are defined/required INSIDE.
 *
 * Roles: V1 gates each of these with require_editor -> 'editor'.
 */

// --- README download branch base64 fallback (rare: raw+json returns a string).

routerAdd('GET', '/xapi/products/{id}/github/overview', (e) => require(`${__hooks}/lib_routes_product_ext.js`).githubOverview(e));

routerAdd('GET', '/xapi/products/{id}/github/issues', (e) => require(`${__hooks}/lib_routes_product_ext.js`).githubIssues(e));

routerAdd('GET', '/xapi/products/{id}/github/pulls', (e) => require(`${__hooks}/lib_routes_product_ext.js`).githubPulls(e));

routerAdd('POST', '/xapi/products/{id}/github/issues/{number}/state', (e) => require(`${__hooks}/lib_routes_product_ext.js`).githubIssueState(e));
