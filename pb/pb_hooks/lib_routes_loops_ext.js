/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for loops_ext.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// POST /xapi/loops/{key}/start
function loopStart(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const LP = require(`${__hooks}/lib_loops.js`);
  const a = A.auth(e, 'operator');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const key = e.request.pathValue('key');
  let loopRec;
  try { loopRec = e.app.findFirstRecordByFilter('loops', 'loop_key = {:k}', { k: key }); }
  catch (err) { return e.json(404, { detail: 'Loop not found: ' + key }); }

  const activation = U.str(loopRec.get('activation'));
  if (activation !== 'active') {
    const cond = U.str(loopRec.get('activation_condition'));
    return e.json(400, { detail: 'Loop is ' + activation + (cond ? ', activates when: ' + cond : '') });
  }

  const body = U.safeBody(e);
  const res = LP.startRun(e.app, loopRec, U.str(body.scope) || 'full', U.str(a.user.get('username')));
  if (!res.ok) return e.json(409, { detail: res.error, runId: res.runId || null });

  // Kick the first step immediately so the watcher sees motion right away.
  LP.advance(e.app, res.run.id);
  let fresh = res.run;
  try { fresh = e.app.findRecordById('loop_runs', res.run.id); } catch (err) { /* keep original */ }
  return e.json(200, U.serialize(e.app, 'loop_runs', fresh));
}

// POST /xapi/loop-runs/{id}/advance
function runAdvance(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const LP = require(`${__hooks}/lib_loops.js`);
  const a = A.auth(e, 'operator');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const id = e.request.pathValue('id');
  const res = LP.advance(e.app, id);
  if (!res.ok && res.error) return e.json(400, { detail: res.error });
  let run;
  try { run = e.app.findRecordById('loop_runs', id); }
  catch (err) { return e.json(404, { detail: 'Run not found' }); }
  return e.json(200, Object.assign(U.serialize(e.app, 'loop_runs', run), { busy: !!res.busy }));
}

// POST /xapi/loop-runs/{id}/approve
function runApprove(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const LP = require(`${__hooks}/lib_loops.js`);
  const a = A.auth(e, 'operator');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const id = e.request.pathValue('id');
  const body = U.safeBody(e);
  const res = LP.applyApprovals(e.app, id, Array.isArray(body.decisions) ? body.decisions : [], U.str(a.user.get('username')));
  if (!res.ok) return e.json(400, { detail: res.error });
  // Resume execution immediately (next step runs now, rest via watcher/cron).
  LP.advance(e.app, id);
  let run;
  try { run = e.app.findRecordById('loop_runs', id); }
  catch (err) { return e.json(404, { detail: 'Run not found' }); }
  return e.json(200, U.serialize(e.app, 'loop_runs', run));
}

// POST /xapi/loop-runs/{id}/cancel
function runCancel(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const LP = require(`${__hooks}/lib_loops.js`);
  const a = A.auth(e, 'operator');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const id = e.request.pathValue('id');
  const res = LP.cancelRun(e.app, id, U.str(a.user.get('username')));
  if (!res.ok) return e.json(400, { detail: res.error });
  let run;
  try { run = e.app.findRecordById('loop_runs', id); }
  catch (err) { return e.json(404, { detail: 'Run not found' }); }
  return e.json(200, U.serialize(e.app, 'loop_runs', run));
}

// PUT /xapi/loops/{id}/layout
function loopLayout(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let rec;
  try { rec = e.app.findRecordById('loops', e.request.pathValue('id')); }
  catch (err) { return e.json(404, { detail: 'Loop not found' }); }

  const body = U.safeBody(e);
  const raw = body.layout;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return e.json(400, { detail: 'layout must be an object of {stepId: {x, y}}' });
  const clean = {};
  for (const k of Object.keys(raw)) {
    const v = raw[k];
    if (v && typeof v === 'object' && isFinite(Number(v.x)) && isFinite(Number(v.y))) {
      clean[String(k).slice(0, 60)] = { x: Number(v.x), y: Number(v.y) };
    }
  }
  rec.set('layout', clean);
  e.app.save(rec);
  return e.json(200, U.serialize(e.app, 'loops', rec));
}

// PUT /xapi/loops/{key}/spec
function loopSpecEdit(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const key = e.request.pathValue('key');
  let loopRec;
  try { loopRec = e.app.findFirstRecordByFilter('loops', 'loop_key = {:k}', { k: key }); }
  catch (err) { return e.json(404, { detail: 'Loop not found: ' + key }); }

  const body = U.safeBody(e);
  const spec = body.spec && typeof body.spec === 'object' ? body.spec : null;
  if (!spec) return e.json(400, { detail: 'Missing spec' });

  const wb = CD.writeback(e.app, { action: 'loop_update', loop_key: key, spec: spec });
  if (!wb.ok) return e.json(409, { detail: wb.error || 'loop write-back failed' });

  CD.runImport(e.app, false);
  let fresh = loopRec;
  try { fresh = e.app.findFirstRecordByFilter('loops', 'loop_key = {:k}', { k: key }); } catch (err) { /* keep old */ }
  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || 'admin', kind: 'loop.edited', target: 'loop:' + key,
    summary: "Edited loop '" + U.str(fresh.get('name')) + "' (md frontmatter)", status: 'info',
  });
  return e.json(200, U.serialize(e.app, 'loops', fresh));
}

// POST /xapi/loops
function loopCreate(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const body = U.safeBody(e);
  const spec = body.spec && typeof body.spec === 'object' ? body.spec : null;
  if (!spec) return e.json(400, { detail: 'Missing spec' });
  if (!U.str(spec.name)) return e.json(400, { detail: 'Name is required' });

  const wb = CD.writeback(e.app, { action: 'loop_create', spec: spec });
  if (!wb.ok) return e.json(409, { detail: wb.error || 'loop create failed' });

  CD.runImport(e.app, false);
  let fresh = null;
  try { fresh = e.app.findFirstRecordByFilter('loops', 'loop_key = {:k}', { k: String(wb.loop_key || '') }); } catch (err) { fresh = null; }
  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || 'admin', kind: 'loop.created', target: 'loop:' + String(wb.loop_key || ''),
    summary: "Created loop '" + U.str(spec.name) + "' (" + String(wb.file || '') + ')', status: 'success',
  });
  if (!fresh) return e.json(200, { ok: true, loopKey: wb.loop_key, file: wb.file });
  return e.json(200, U.serialize(e.app, 'loops', fresh));
}

module.exports = { loopStart, runAdvance, runApprove, runCancel, loopLayout, loopSpecEdit, loopCreate };
