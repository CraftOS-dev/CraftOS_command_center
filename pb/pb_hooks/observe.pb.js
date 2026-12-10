/// <reference path="../pb_data/types.d.ts" />
/**
 * Agent-observation + integration-status endpoints (fire-and-forget in the
 * frontend). Ported from V1 routes.py. Self-contained handlers. The UI state,
 * snapshot and screenshot hold what a team member's screen shows, so they are
 * for the team (viewer and up) and the agent; investors never write them.
 */

routerAdd('GET', '/xapi/state', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const U = require(`${__hooks}/lib_util.js`);
  const r = U.firstOrNull(e.app, 'app_state', "id != ''", {});
  return e.json(200, r ? (U.jget(r, 'data', {}) || {}) : {});
});
routerAdd('PUT', '/xapi/state', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const U = require(`${__hooks}/lib_util.js`);
  const body = U.safeBody(e);
  const rec = U.singleton(e.app, 'app_state');
  const cur = U.jget(rec, 'data', {}) || {};
  Object.assign(cur, (body && body.data) || {});
  rec.set('data', cur);
  e.app.save(rec);
  return e.json(200, cur);
});
routerAdd('POST', '/xapi/state/replace', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const U = require(`${__hooks}/lib_util.js`);
  const body = U.safeBody(e);
  const rec = U.singleton(e.app, 'app_state');
  const data = (body && body.data) || {};
  rec.set('data', data);
  e.app.save(rec);
  return e.json(200, data);
});
routerAdd('DELETE', '/xapi/state', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const U = require(`${__hooks}/lib_util.js`);
  const rec = U.singleton(e.app, 'app_state');
  rec.set('data', {});
  e.app.save(rec);
  return e.json(200, { status: 'cleared' });
});

routerAdd('POST', '/xapi/action', (e) => {
  const U = require(`${__hooks}/lib_util.js`);
  const b = U.safeBody(e);
  return e.json(200, { status: 'ok', action: (b && b.action) || '', payload: (b && b.payload) || {} });
});

routerAdd('GET', '/xapi/ui-snapshot', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const U = require(`${__hooks}/lib_util.js`);
  const r = U.firstOrNull(e.app, 'ui_snapshot', "id != ''", {});
  if (!r) return e.json(200, {});
  return e.json(200, {
    htmlStructure: U.str(r.get('html_structure')), visibleText: U.jget(r, 'visible_text', []),
    inputValues: U.jget(r, 'input_values', {}), componentState: U.jget(r, 'component_state', {}),
    currentView: U.str(r.get('current_view')), viewport: U.jget(r, 'viewport', {}), timestamp: U.str(r.get('timestamp')),
  });
});
routerAdd('POST', '/xapi/ui-snapshot', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const U = require(`${__hooks}/lib_util.js`);
  const b = U.safeBody(e);
  const rec = U.singleton(e.app, 'ui_snapshot');
  if (b.htmlStructure !== undefined) rec.set('html_structure', U.str(b.htmlStructure));
  if (b.visibleText !== undefined) rec.set('visible_text', b.visibleText);
  if (b.inputValues !== undefined) rec.set('input_values', b.inputValues);
  if (b.componentState !== undefined) rec.set('component_state', b.componentState);
  if (b.currentView !== undefined) rec.set('current_view', U.str(b.currentView));
  if (b.viewport !== undefined) rec.set('viewport', b.viewport);
  rec.set('timestamp', U.nowIso());
  e.app.save(rec);
  return e.json(200, { status: 'ok' });
});

routerAdd('GET', '/xapi/ui-screenshot', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const U = require(`${__hooks}/lib_util.js`);
  const r = U.firstOrNull(e.app, 'ui_screenshot', "id != ''", {});
  if (!r) return e.json(200, {});
  return e.json(200, { imageData: U.str(r.get('image_data')), width: U.num(r.get('width')), height: U.num(r.get('height')), timestamp: U.str(r.get('timestamp')) });
});
routerAdd('POST', '/xapi/ui-screenshot', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const U = require(`${__hooks}/lib_util.js`);
  const b = U.safeBody(e);
  const rec = U.singleton(e.app, 'ui_screenshot');
  if (b.imageData !== undefined) rec.set('image_data', U.str(b.imageData));
  if (b.width !== undefined) rec.set('width', U.num(b.width));
  if (b.height !== undefined) rec.set('height', U.num(b.height));
  rec.set('timestamp', U.nowIso());
  e.app.save(rec);
  return e.json(200, { status: 'ok', timestamp: U.nowIso() });
});

// Frontend console relay (fire-and-forget).
routerAdd('POST', '/xapi/logs', (e) => {
  const U = require(`${__hooks}/lib_util.js`);
  const b = U.safeBody(e);
  const n = b && Array.isArray(b.entries) ? b.entries.length : 0;
  return e.json(200, { status: 'ok', count: n });
});

// Integration connection status (the sidebar and Settings read it).
routerAdd('GET', '/xapi/integrations/status', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'viewer');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const I = require(`${__hooks}/lib_integrations.js`);
  const avail = I.available();
  return e.json(200, {
    bridgeAvailable: I.isAvailable(),
    integrations: avail.map((x) => ({ integrationId: x.id, connected: !!x.connected })),
  });
});
