/// <reference path="../pb_data/types.d.ts" />
/**
 * Closes the adapter's agent-task and event feeds to people who are not admins.
 *
 * On authMode none the adapter trusts the app's own View, and a share-link
 * visitor arrives as the View, so without this anyone holding a share link
 * could read what the app asked the agent and what it answered. CraftBot and
 * the agent CLI always present the agent token, which passes (lib_auth.auth).
 * Registered after the adapter's middleware (files load in name order), so the
 * host, origin and record checks have already run.
 */
routerUse((e) => {
  let path = '';
  try { path = String(e.request.url.path || ''); } catch (_e) { path = ''; }
  if (/^\/api\/_a2app\/(tasks|events)(\/|$)/.test(path)) {
    const A = require(`${__hooks}/lib_auth.js`);
    const a = A.auth(e, 'admin');
    if (!a.ok) return e.json(a.code, { a2app: true, ok: false, code: a.code === 401 ? 'sign_in_required' : 'forbidden', message: a.msg });
  }
  return e.next();
});
