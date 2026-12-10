/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for investor.pb.js, shared by its /xapi route (the UI) and the
 * /api/ops agent operation (lib_agent_ops.js), so both run the same code.
 * Data lives in lib_investor.js; require INSIDE handlers (Goja pooled VMs).
 */

// GET /xapi/investor/overview
function overviewGet(e) {
  var A = require(`${__hooks}/lib_auth.js`);
  var a = A.auth(e, 'admin', { investor: true });
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  try {
    return e.json(200, require(`${__hooks}/lib_investor.js`).overview(e.app));
  } catch (err) {
    return e.json(500, { detail: 'investor overview failed: ' + err });
  }
}

module.exports = { overviewGet: overviewGet };
