/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for company_docs.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// GET /xapi/company-os/doc
function docGet(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let path = '';
  try { path = String((e.requestInfo().query || {}).path || ''); } catch (err) { path = ''; }
  const doc = CD.readDoc(path);
  if (!doc) return e.json(404, { detail: 'Document not found or not allowed: ' + path });
  return e.json(200, doc);
}

// GET /xapi/company-os/list
function dirList(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let dir = '';
  try { dir = String((e.requestInfo().query || {}).dir || ''); } catch (err) { dir = ''; }
  const entries = CD.listDir(dir);
  if (entries === null) return e.json(404, { detail: 'Directory not found or not allowed: ' + dir });
  return e.json(200, { dir: dir, entries: entries });
}

// GET /xapi/company-os/asset
function assetGet(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  // Money paths (payroll slips, receipts, cap table) are admin-only; the rest
  // (GTM roadmap png, brand assets) follow the owning pages' editor role.
  let path = '';
  try { path = String((e.requestInfo().query || {}).path || ''); } catch (err) { path = ''; }
  const needsAdmin = /^money\//.test(String(path).replace(/\\/g, '/'));
  const a = A.auth(e, needsAdmin ? 'admin' : 'editor', { cookie: true });
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const asset = CD.readAsset(path);
  if (!asset) return e.json(404, { detail: 'Asset not found or not allowed: ' + path });
  return e.blob(200, asset.mime, asset.bytes);
}

// GET /xapi/company-os/meetings
function meetingsList(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  return e.json(200, CD.listMeetings());
}

// GET /xapi/company-os/meeting?name=
function meetingGet(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let name = '';
  try { name = String((e.requestInfo().query || {}).name || ''); } catch (err) { name = ''; }
  const res = CD.readMeeting(name);
  if (!res.ok) return e.json(res.status, { detail: res.error });
  return e.json(200, res.meeting);
}

// POST /xapi/company-os/meeting  {name?, title?, date?, timezone?, participants?, purpose?, source?, body? | content?}
function meetingSave(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const res = CD.writeMeeting(U.safeBody(e));
  if (!res.ok) return e.json(res.status, { detail: res.error });

  if (res.created) {
    U.activity(e.app, {
      actor: U.str(a.user.get('username')) || 'admin', kind: 'meeting.created', target: res.meeting.file,
      summary: 'Meeting note: ' + res.meeting.title + (res.meeting.date ? ' (' + res.meeting.date + ')' : ''), status: 'info',
    });
  }
  return e.json(200, { ok: true, created: res.created, renamedFrom: res.renamedFrom, meeting: res.meeting });
}

// DELETE /xapi/company-os/meeting?name=
function meetingDelete(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let name = '';
  try { name = String((e.requestInfo().query || {}).name || ''); } catch (err) { name = ''; }
  const res = CD.deleteMeeting(name);
  if (!res.ok) return e.json(res.status, { detail: res.error });

  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || 'admin', kind: 'meeting.deleted',
    target: res.file, summary: 'Meeting note deleted: ' + res.file, status: 'info',
  });
  return e.json(200, { ok: true });
}

// GET /xapi/company-os/tree
function treeGet(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  let dir = '';
  try { dir = String((e.requestInfo().query || {}).dir || ''); } catch (err) { dir = ''; }
  const norm = dir.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
  const a = A.auth(e, /^money(\/|$)/i.test(norm) ? 'admin' : 'editor', { cookie: true });
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const entries = CD.browseDir(dir);
  if (entries === null) return e.json(404, { detail: 'Directory not found or not allowed: ' + dir });
  return e.json(200, { dir: norm.replace(/\/+$/, ''), entries: entries });
}

// GET /xapi/company-os/raw
function rawGet(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  let path = '';
  try { path = String((e.requestInfo().query || {}).path || ''); } catch (err) { path = ''; }
  const norm = path.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
  const a = A.auth(e, /^money(\/|$)/i.test(norm) ? 'admin' : 'editor', { cookie: true });
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const doc = CD.readRawText(path);
  if (!doc) return e.json(404, { detail: 'Not a previewable text file: ' + path });
  return e.json(200, doc);
}

// GET /xapi/company-os/download
function downloadGet(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  let path = '';
  try { path = String((e.requestInfo().query || {}).path || ''); } catch (err) { path = ''; }
  const norm = path.replace(/\\/g, '/').replace(/^(\.\/)+/, '').replace(/^\/+/, '');
  const a = A.auth(e, /^money(\/|$)/i.test(norm) ? 'admin' : 'editor', { cookie: true });
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const f = CD.readAnyFile(path);
  if (!f) return e.json(404, { detail: 'File not found: ' + path });
  return e.blob(200, f.mime, f.bytes);
}

// GET /xapi/company-os/repo-docs
function repoDocsList(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let kind = '';
  try { kind = String((e.requestInfo().query || {}).kind || ''); } catch (err) { kind = ''; }
  const docs = CD.listRepoDocs(kind);
  if (docs === null) return e.json(400, { detail: 'Unknown document kind: ' + kind });
  return e.json(200, docs);
}

// POST /xapi/company-os/repo-doc
function repoDocSave(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const body = U.safeBody(e);
  const kind = U.str(body.kind);
  const res = CD.writeRepoDoc(kind, body, U.str(a.user.get('username')));
  if (!res.ok) return e.json(res.status, { detail: res.error });

  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || 'user',
    kind: kind + (res.created ? '.created' : '.updated'),
    target: res.file,
    summary: CD.repoDocKind(kind).label + (res.created ? ' created: ' : ' updated: ') + res.title,
    status: 'info',
  });
  return e.json(200, res);
}

// DELETE /xapi/company-os/repo-doc
function repoDocDelete(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let q = {};
  try { q = e.requestInfo().query || {}; } catch (err) { q = {}; }
  const kind = String(q.kind || '');
  const res = CD.deleteRepoDoc(kind, String(q.name || ''));
  if (!res.ok) return e.json(res.status, { detail: res.error });

  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || 'user', kind: kind + '.deleted',
    target: res.file, summary: CD.repoDocKind(kind).label + ' deleted: ' + res.file, status: 'info',
  });
  return e.json(200, { ok: true });
}

// GET /xapi/crm/pipeline
function crmPipeline(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  try {
    return e.json(200, CD.crmSummary(e.app));
  } catch (err) {
    return e.json(500, { detail: 'crm summary failed: ' + err });
  }
}

// POST /xapi/crm/import
function crmImport(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const CD = require(`${__hooks}/lib_company_docs.js`);
  const a = A.auth(e, 'operator');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  // Full (unconditional) re-mirror of every workbook section.
  const result = CD.runImport(e.app, false);

  try {
    U.activity(e.app, {
      actor: U.str(a.user.get('username')) || 'admin',
      kind: 'crm.import',
      target: 'company_os_workbooks',
      summary: result.ok ? ('CRM/workbook import: ' + JSON.stringify(result.counts || {})) : ('CRM import failed: ' + String(result.error).slice(0, 180)),
      status: result.ok ? 'success' : 'error',
    });
  } catch (err) { /* logging never breaks the response */ }

  return e.json(200, result);
}

module.exports = { docGet, dirList, assetGet, meetingsList, meetingGet, meetingSave, meetingDelete, treeGet, rawGet, downloadGet, repoDocsList, repoDocSave, repoDocDelete, crmPipeline, crmImport };
