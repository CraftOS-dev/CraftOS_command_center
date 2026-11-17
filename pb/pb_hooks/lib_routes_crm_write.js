/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for crm_write.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// PUT /xapi/crm-records/{id}
function crmRecordUpdate(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let rec;
  try { rec = e.app.findRecordById('crm_records', e.request.pathValue('id')); }
  catch (err) { return e.json(404, { detail: 'Record not found' }); }

  const WHITELIST = ['status', 'priority', 'owner', 'contact_path', 'notes',
    'last_contact', 'outcome', 'next_action', 'next_action_date', 'email', 'do_not_contact'];
  const body = U.normalizeBody(U.safeBody(e));
  const fields = {};
  for (const f of WHITELIST) if (f in body) fields[f] = U.str(body[f]);
  if (!Object.keys(fields).length) return e.json(400, { detail: 'No editable fields in body' });

  const wb = CD.writeback(e.app, {
    action: 'update', collection: 'crm_records',
    track: U.str(rec.get('track')), key: U.str(rec.get('record_id')), fields: fields,
  });
  if (!wb.ok) return e.json(409, { detail: wb.error || 'write-back failed' });

  const preset = {};
  for (const f of (wb.applied || [])) if (f in fields) preset[f] = fields[f];
  const out = Object.keys(preset).length
    ? U.update(e.app, 'crm_records', rec.id, {}, preset)
    : U.serialize(e.app, 'crm_records', rec);
  return e.json(200, { record: out, changed: wb.changed || 0, skipped: wb.skipped || [], file: wb.file });
}

// POST /xapi/crm-records
function crmRecordCreate(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const body = U.normalizeBody(U.safeBody(e));
  const track = U.str(body.track);
  const WHITELIST = ['name', 'organization', 'role', 'market', 'source_url', 'why_fit',
    'status', 'priority', 'owner', 'contact_path', 'notes', 'last_contact', 'outcome',
    'next_action', 'next_action_date', 'email', 'do_not_contact'];
  const fields = {};
  for (const f of WHITELIST) if (f in body && body[f] !== '') fields[f] = U.str(body[f]);
  if (!U.str(fields.name)) return e.json(400, { detail: 'Name is required' });

  const wb = CD.writeback(e.app, {
    action: 'create', collection: 'crm_records', track: track,
    allow_duplicate: body.allow_duplicate === true || body.allow_duplicate === 'true',
    fields: fields,
  });
  if (!wb.ok) return e.json(409, { detail: wb.error || 'write-back failed', duplicate: !!wb.duplicate });

  const preset = Object.assign({}, wb.row || {}, {
    track: track, record_id: U.str(wb.id), source_file: U.str(wb.file), imported_at: U.nowIso(),
  });
  const out = U.create(e.app, 'crm_records', {}, preset);
  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || 'admin', kind: 'crm.record_created',
    target: 'crm:' + track, summary: 'Added ' + U.str(wb.id) + ' — ' + U.str(fields.name),
    status: 'success',
  });
  return e.json(200, { record: out, id: U.str(wb.id), skipped: wb.skipped || [], file: wb.file });
}

// PUT /xapi/support-cases/{id}
function supportCaseUpdate(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let rec;
  try { rec = e.app.findRecordById('support_cases', e.request.pathValue('id')); }
  catch (err) { return e.json(404, { detail: 'Case not found' }); }

  const WHITELIST = ['account_id', 'product', 'reported_date', 'problem', 'priority',
    'owner', 'status', 'next_action', 'due_date', 'resolution', 'source', 'evidence_date'];
  const body = U.normalizeBody(U.safeBody(e));
  const fields = {};
  for (const f of WHITELIST) if (f in body) fields[f] = U.str(body[f]);
  if (!Object.keys(fields).length) return e.json(400, { detail: 'No editable fields in body' });

  const wb = CD.writeback(e.app, {
    action: 'update', collection: 'support_cases', key: U.str(rec.get('case_id')), fields: fields,
  });
  if (!wb.ok) return e.json(409, { detail: wb.error || 'write-back failed' });

  const preset = {};
  for (const f of (wb.applied || [])) if (f in fields) preset[f] = fields[f];
  const out = Object.keys(preset).length
    ? U.update(e.app, 'support_cases', rec.id, {}, preset)
    : U.serialize(e.app, 'support_cases', rec);
  return e.json(200, { record: out, changed: wb.changed || 0, skipped: wb.skipped || [], file: wb.file });
}

// POST /xapi/support-cases
function supportCaseCreate(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const WHITELIST = ['account_id', 'product', 'reported_date', 'problem', 'priority',
    'owner', 'status', 'next_action', 'due_date', 'resolution', 'source'];
  const body = U.normalizeBody(U.safeBody(e));
  const fields = {};
  for (const f of WHITELIST) if (f in body && body[f] !== '') fields[f] = U.str(body[f]);
  if (!U.str(fields.problem)) return e.json(400, { detail: 'Problem description is required' });

  const wb = CD.writeback(e.app, { action: 'create', collection: 'support_cases', fields: fields });
  if (!wb.ok) return e.json(409, { detail: wb.error || 'write-back failed' });

  const preset = Object.assign({}, wb.row || {}, {
    case_id: U.str(wb.id), imported_at: U.nowIso(),
  });
  const out = U.create(e.app, 'support_cases', {}, preset);
  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || 'admin', kind: 'support.case_created',
    target: 'support:' + U.str(wb.id), summary: 'Opened ticket ' + U.str(wb.id) + ' — ' + U.str(fields.problem).slice(0, 120),
    status: 'info',
  });
  return e.json(200, { record: out, id: U.str(wb.id), skipped: wb.skipped || [], file: wb.file });
}

// DELETE /xapi/support-cases/{id}
function supportCaseDelete(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let rec;
  try { rec = e.app.findRecordById('support_cases', e.request.pathValue('id')); }
  catch (err) { return e.json(404, { detail: 'Case not found' }); }

  const wb = CD.writeback(e.app, {
    action: 'delete', collection: 'support_cases', key: U.str(rec.get('case_id')),
  });
  if (!wb.ok) return e.json(409, { detail: wb.error || 'write-back failed' });

  U.remove(e.app, 'support_cases', rec.id);
  return e.json(200, { ok: true, deleted: U.str(rec.get('case_id')) });
}

module.exports = { crmRecordUpdate, crmRecordCreate, supportCaseUpdate, supportCaseCreate, supportCaseDelete };
