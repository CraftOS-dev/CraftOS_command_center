/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for ops.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// GET /xapi/company-os/status
function companyOsStatus(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const C = require(`${__hooks}/lib_company_os.js`);
  return e.json(200, C.status(false));
}

// POST /xapi/company-os/sync
function companyOsSync(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const C = require(`${__hooks}/lib_company_os.js`);
  const sync = C.fullSync();
  const st = C.status(false); // fullSync already fetched; read the fresh state
  st.sync = sync;
  try {
    const U = require(`${__hooks}/lib_util.js`);
    U.activity(e.app, {
      actor: U.str(a.user.get('username')) || 'admin', kind: 'company_os.sync',
      target: 'company_os',
      summary: sync.ok
        ? ('Repo synced' + (sync.committed ? ': committed local changes' : '') + (sync.pulled ? ', pulled ' + sync.pulled : '') + (sync.pushed ? ', pushed ' + sync.pushed : ''))
        : ('Repo sync failed: ' + String(sync.error).slice(0, 160)),
      status: sync.ok ? 'success' : 'error',
    });
  } catch (err) { /* logging never breaks the response */ }
  // Piggyback the workbook watcher: if any workbook changed on disk (e.g. the
  // user just pulled), mirror it into PB now instead of waiting for the next
  // scheduler tick. --if-changed exits fast when nothing moved. Never fatal.
  try {
    const CD = require(`${__hooks}/lib_company_docs.js`);
    st.workbookImport = CD.runImport(e.app, true);
  } catch (err) {
    st.workbookImport = { ok: false, error: String(err) };
  }
  return e.json(200, st);
}

// POST /xapi/github-stars/sync
function githubStarsSync(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const S = require(`${__hooks}/lib_scheduler.js`);
  try {
    return e.json(200, { result: S.JOBS.github_stars(e.app) });
  } catch (err) {
    return e.json(200, { result: 'error', error: String(err) });
  }
}

// GET /xapi/mission/visitors
function visitors(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer', { investor: true });
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const V = require(`${__hooks}/lib_visitors.js`);
  try {
    return e.json(200, V.getVisitors(e.app));
  } catch (err) {
    return e.json(200, { markers: [], total: 0, source: 'posthog', error: String(err) });
  }
}

module.exports = { companyOsStatus, companyOsSync, githubStarsSync, visitors };
