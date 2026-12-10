/// <reference path="../pb_data/types.d.ts" />
/**
 * Generic CRUD engine. `handle(e)` derives the resource base + id from the
 * request path and dispatches per HTTP method, applying the per-collection
 * config (roles, list filters, upserts, guards, cascades) from crud_cfg.js.
 * Required from the self-contained handler in crud.pb.js.
 */
function handle(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const CFG = require(`${__hooks}/crud_cfg.js`);

  const method = String(e.request.method || '').toUpperCase();
  const seg = String((e.request.url && e.request.url.path) || '').split('/').filter(Boolean); // ['xapi', base, id?]
  const base = seg[1];
  const id = seg.length > 2 ? seg[2] : null;
  const c = CFG.byBase[base];
  if (!c) return e.json(404, { detail: 'Unknown resource' });

  // A role missing from the config is admin-only (closed default). Investor
  // accounts pass only reads of a collection marked `investor: true`.
  function gate(role, read) {
    return A.auth(e, role || 'admin', { investor: !!(read && c.investor) });
  }

  // LIST
  if (method === 'GET' && !id) {
    const g = gate(c.roles.list, true);
    if (!g.ok) return e.json(g.code, { detail: g.msg });
    let q = { filter: '', params: {}, sort: c.sort || '-created', limit: c.limitDefault || 0 };
    if (c.list) q = Object.assign(q, c.list(e, U) || {});
    const rows = e.app.findRecordsByFilter(c.coll, q.filter, q.sort, q.limit || 0, 0, q.params || {}).filter(Boolean);
    return e.json(200, rows.map((r) => U.serialize(e.app, c.coll, r)));
  }

  // GET one
  if (method === 'GET' && id) {
    const g = gate(c.roles.get, true);
    if (!g.ok) return e.json(g.code, { detail: g.msg });
    try { return e.json(200, U.getById(e.app, c.coll, id)); }
    catch { return e.json(404, { detail: 'Not found' }); }
  }

  // CREATE (with optional upsert-by-key)
  if (method === 'POST') {
    const g = gate(c.roles.create);
    if (!g.ok) return e.json(g.code, { detail: g.msg });
    const data = U.normalizeBody(U.safeBody(e));
    let rec = null;
    let isCreate = true;
    if (c.upsertKey && data[c.upsertKey] !== undefined) {
      rec = U.firstOrNull(e.app, c.coll, c.upsertKey + ' = {:v}', { v: U.str(data[c.upsertKey]) });
      if (rec) isCreate = false;
    }
    if (!rec) rec = new Record(e.app.findCollectionByNameOrId(c.coll));
    U.setFields(rec, c.coll, data);
    if (c.beforeSave) c.beforeSave(e, U, rec, data, isCreate, null);
    try { e.app.save(rec); } catch (err) { return e.json(400, { detail: String(err) }); }
    if (c.afterSave) c.afterSave(e, U, rec, isCreate, null, g.user);
    return e.json(200, U.serialize(e.app, c.coll, rec));
  }

  // UPDATE
  if (method === 'PUT' && id) {
    const g = gate(c.roles.update);
    if (!g.ok) return e.json(g.code, { detail: g.msg });
    let rec;
    try { rec = e.app.findRecordById(c.coll, id); }
    catch { return e.json(404, { detail: 'Not found' }); }
    const before = U.serialize(e.app, c.coll, rec);
    const data = U.normalizeBody(U.safeBody(e));
    U.setFields(rec, c.coll, data);
    if (c.beforeSave) c.beforeSave(e, U, rec, data, false, before);
    try { e.app.save(rec); } catch (err) { return e.json(400, { detail: String(err) }); }
    if (c.afterSave) c.afterSave(e, U, rec, false, before, g.user);
    return e.json(200, U.serialize(e.app, c.coll, rec));
  }

  // DELETE
  if (method === 'DELETE' && id) {
    const g = gate(c.roles.del);
    if (!g.ok) return e.json(g.code, { detail: g.msg });
    let rec;
    try { rec = e.app.findRecordById(c.coll, id); }
    catch { return e.json(404, { detail: 'Not found' }); }
    if (c.guardDelete) {
      const msg = c.guardDelete(e, U, rec);
      if (msg) return e.json(409, { detail: msg });
    }
    if (c.cascade) c.cascade(e, U, rec);
    e.app.delete(rec);
    return e.json(200, { status: 'deleted' });
  }

  return e.json(405, { detail: 'Method not allowed' });
}

module.exports = { handle };
