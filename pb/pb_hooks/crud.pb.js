/// <reference path="../pb_data/types.d.ts" />
/**
 * Standard CRUD route registration. Handlers MUST be self-contained (Goja
 * pooled VMs cannot see file-scope closures) — so every registered handler is
 * the SAME one-liner that defers to lib_crud.handle(e), which derives the
 * resource from the request path. The registration loop below runs once at
 * load (loader VM) and only uses `base` to build the route string.
 */
const CFG = require(`${__hooks}/crud_cfg.js`);

const handler = (e) => require(`${__hooks}/lib_crud.js`).handle(e);

for (const base of Object.keys(CFG.byBase)) {
  const c = CFG.byBase[base];
  const skip = c.skip || {};
  if (!skip.list) routerAdd('GET', '/xapi/' + base, handler);
  if (!skip.get) routerAdd('GET', '/xapi/' + base + '/{id}', handler);
  if (!skip.create) routerAdd('POST', '/xapi/' + base, handler);
  if (!skip.update) routerAdd('PUT', '/xapi/' + base + '/{id}', handler);
  if (!skip.del) routerAdd('DELETE', '/xapi/' + base + '/{id}', handler);
}
