/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for sns_ext.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// GET /xapi/sns/accounts
function accountsList(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const S = require(`${__hooks}/lib_sns.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  return e.json(200, S.serializeAccounts(e.app));
}

// PUT /xapi/sns/accounts/{id}
function accountUpdate(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const S = require(`${__hooks}/lib_sns.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  let rec;
  try { rec = e.app.findRecordById('sns_accounts', e.request.pathValue('id')); }
  catch (err) { return e.json(404, { detail: 'Account not found' }); }
  try { S.updateAccount(e.app, rec, U.safeBody(e)); }
  catch (err) { return e.json(400, { detail: String(err) }); }
  return e.json(200, S.serializeAccounts(e.app));
}

// POST /xapi/sns/sync
function sync(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const S = require(`${__hooks}/lib_sns.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const result = S.syncAll(e.app);
  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || 'user', kind: 'sns.sync',
    target: 'sns_accounts', summary: 'SNS sync: ' + result, status: /error/.test(result) ? 'error' : 'success',
  });
  return e.json(200, S.serializeAccounts(e.app));
}

module.exports = { accountsList, accountUpdate, sync };
