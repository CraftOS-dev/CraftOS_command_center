/// <reference path="../pb_data/types.d.ts" />
/**
 * GET /xapi/integration-cache — cached integration connection snapshot for the
 * Settings page (ported from V1 api/settings.py). Bare array, admin-only.
 */
routerAdd('GET', '/xapi/integration-cache', (e) => {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const rows = e.app.findRecordsByFilter('integration_status_cache', "id != ''", 'integration_id', 0, 0).filter(Boolean);
  return e.json(200, rows.map((r) => U.serialize(e.app, 'integration_status_cache', r)));
});
