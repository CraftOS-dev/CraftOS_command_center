/// <reference path="../pb_data/types.d.ts" />
/**
 * /xapi/auth/* — IAM routes (ported from V1 auth_routes.py).
 * Every callback runs in an isolated Goja VM, so libs are required INSIDE and
 * all shared helpers live in lib_auth (A.serMembership / A.serInvite / A.VALID_ROLES).
 */

routerAdd('POST', '/xapi/auth/register', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const b = U.safeBody(e);
  const email = U.str(b.email).trim().toLowerCase();
  const username = U.str(b.username).trim();
  const password = U.str(b.password);
  if (!email || !username || !password) return e.json(400, { detail: 'email, username and password are required' });
  if (A.findUserByEmail(e.app, email)) return e.json(400, { detail: 'Email already registered' });
  if (A.findUserByUsername(e.app, username)) return e.json(400, { detail: 'Username already taken' });
  const first = A.countUsers(e.app) === 0;
  try {
    const rec = new Record(e.app.findCollectionByNameOrId('users'));
    rec.set('email', email);
    rec.set('username', username);
    rec.set('role', first ? 'admin' : 'pending');
    rec.set('is_active', true);
    rec.set('verified', true);
    rec.setPassword(password);
    e.app.save(rec);
    const token = A.issueToken(e.app, rec.id);
    U.activity(e.app, {
      actor: username, kind: 'iam.register', target: email,
      summary: first ? 'First user registered (admin)' : 'New user registered (pending approval)', status: 'info',
    });
    return e.json(200, { user: A.serializeUser(rec), token: token });
  } catch (err) {
    return e.json(400, { detail: 'Could not register: ' + String(err) });
  }
});

routerAdd('POST', '/xapi/auth/login', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const b = U.safeBody(e);
  const email = U.str(b.email).trim().toLowerCase();
  const password = U.str(b.password);
  const u = A.findUserByEmail(e.app, email);
  if (!u || !u.validatePassword(password)) return e.json(401, { detail: 'Invalid email or password' });
  if (u.get('is_active') !== true) return e.json(403, { detail: 'Account deactivated. Contact an admin.' });
  const token = A.issueToken(e.app, u.id);
  return e.json(200, { user: A.serializeUser(u), token: token });
});

routerAdd('GET', '/xapi/auth/me', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e);
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  return e.json(200, { user: A.serializeUser(a.user) });
});

routerAdd('POST', '/xapi/auth/logout', (e) => e.json(200, { message: 'Logged out' }));

routerAdd('PUT', '/xapi/auth/me', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e);
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const b = U.safeBody(e);
  const user = a.user;
  if (b.username !== undefined) {
    const uname = U.str(b.username).trim();
    const clash = A.findUserByUsername(e.app, uname);
    if (clash && clash.id !== user.id) return e.json(400, { detail: 'Username already taken' });
    user.set('username', uname);
  }
  if (b.email !== undefined) {
    const email = U.str(b.email).trim().toLowerCase();
    const clash = A.findUserByEmail(e.app, email);
    if (clash && clash.id !== user.id) return e.json(400, { detail: 'Email already registered' });
    user.set('email', email);
  }
  e.app.save(user);
  return e.json(200, { user: A.serializeUser(user) });
});

routerAdd('PUT', '/xapi/auth/me/password', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e);
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const b = U.safeBody(e);
  const cur = U.str(b.current_password);
  const next = U.str(b.new_password);
  if (next.length < 6) return e.json(400, { detail: 'New password must be at least 6 characters' });
  if (!a.user.validatePassword(cur)) return e.json(400, { detail: 'Current password is incorrect' });
  try {
    a.user.setPassword(next);
    e.app.save(a.user);
  } catch (err) { return e.json(400, { detail: String(err) }); }
  return e.json(200, { message: 'Password updated' });
});

// ---- Admin: users ---------------------------------------------------------
routerAdd('GET', '/xapi/auth/users', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const rows = e.app.findRecordsByFilter('users', '', 'created', 0, 0).filter(Boolean);
  return e.json(200, { users: rows.map((r) => A.serializeUser(r)) });
});

routerAdd('GET', '/xapi/auth/usernames', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const rows = e.app.findRecordsByFilter('users', 'is_active = true', 'username', 0, 0).filter(Boolean);
  return e.json(200, { usernames: rows.map((r) => String(r.get('username'))).filter((x) => x) });
});

routerAdd('GET', '/xapi/auth/pending', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const rows = e.app.findRecordsByFilter('users', 'role = "pending"', 'created', 0, 0).filter(Boolean);
  return e.json(200, { users: rows.map((r) => A.serializeUser(r)) });
});

routerAdd('PUT', '/xapi/auth/users/{id}/role', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const id = e.request.pathValue('id');
  const role = U.str(U.safeBody(e).role);
  if (A.VALID_ROLES.indexOf(role) < 0) return e.json(400, { detail: 'Invalid role' });
  let target;
  try { target = e.app.findRecordById('users', id); } catch { return e.json(404, { detail: 'User not found' }); }
  if (String(target.get('role')) === 'admin' && role !== 'admin' && A.adminCount(e.app) <= 1) {
    return e.json(400, { detail: 'Cannot demote the last admin' });
  }
  target.set('role', role);
  e.app.save(target);
  U.activity(e.app, { actor: String(a.user.get('username')), kind: 'iam.role', target: String(target.get('email')), summary: 'Role set to ' + role, status: 'info' });
  return e.json(200, { user: A.serializeUser(target) });
});

routerAdd('POST', '/xapi/auth/users/{id}/approve', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const id = e.request.pathValue('id');
  const role = U.str(U.safeBody(e).role) || 'viewer';
  if (A.VALID_ROLES.indexOf(role) < 0) return e.json(400, { detail: 'Invalid role' });
  let target;
  try { target = e.app.findRecordById('users', id); } catch { return e.json(404, { detail: 'User not found' }); }
  target.set('role', role);
  target.set('is_active', true);
  e.app.save(target);
  U.activity(e.app, { actor: String(a.user.get('username')), kind: 'iam.approve', target: String(target.get('email')), summary: 'Approved as ' + role, status: 'success' });
  return e.json(200, { user: A.serializeUser(target) });
});

routerAdd('POST', '/xapi/auth/users/{id}/reject', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const id = e.request.pathValue('id');
  let target;
  try { target = e.app.findRecordById('users', id); } catch { return e.json(404, { detail: 'User not found' }); }
  target.set('is_active', false);
  e.app.save(target);
  U.activity(e.app, { actor: String(a.user.get('username')), kind: 'iam.reject', target: String(target.get('email')), summary: 'Registration rejected', status: 'warning' });
  return e.json(200, { status: 'rejected' });
});

routerAdd('DELETE', '/xapi/auth/users/{id}', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const id = e.request.pathValue('id');
  let target;
  try { target = e.app.findRecordById('users', id); } catch { return e.json(404, { detail: 'User not found' }); }
  if (String(target.get('role')) === 'admin' && A.adminCount(e.app) <= 1) {
    return e.json(400, { detail: 'Cannot deactivate the last admin' });
  }
  target.set('is_active', false);
  e.app.save(target);
  U.activity(e.app, { actor: String(a.user.get('username')), kind: 'iam.deactivate', target: String(target.get('email')), summary: 'User deactivated', status: 'warning' });
  return e.json(200, { status: 'deleted' });
});

// ---- Generic resource membership + invites (carried from V1; unused by
//      domains but part of the frontend contract). Serializers live in
//      lib_auth (A.serMembership / A.serInvite) so handlers stay self-contained.

routerAdd('GET', '/xapi/auth/members/{type}/{id}', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e);
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const type = e.request.pathValue('type'), rid = e.request.pathValue('id');
  const rows = e.app.findRecordsByFilter('memberships', 'resource_type = {:t} && resource_id = {:r}', 'created', 0, 0, { t: type, r: rid }).filter(Boolean);
  return e.json(200, { members: rows.map((r) => A.serMembership(e.app, r)) });
});

routerAdd('POST', '/xapi/auth/members/{type}/{id}', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e);
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const type = e.request.pathValue('type'), rid = e.request.pathValue('id');
  const b = U.safeBody(e);
  const rec = new Record(e.app.findCollectionByNameOrId('memberships'));
  rec.set('user_id', U.str(b.user_id || b.userId));
  rec.set('resource_type', type);
  rec.set('resource_id', rid);
  rec.set('role', U.str(b.role) || 'member');
  e.app.save(rec);
  return e.json(200, { membership: A.serMembership(e.app, rec) });
});

routerAdd('DELETE', '/xapi/auth/members/{type}/{id}/{userId}', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e);
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const type = e.request.pathValue('type'), rid = e.request.pathValue('id'), uid = e.request.pathValue('userId');
  const rows = e.app.findRecordsByFilter('memberships', 'resource_type = {:t} && resource_id = {:r} && user_id = {:u}', '', 0, 0, { t: type, r: rid, u: uid }).filter(Boolean);
  for (const r of rows) e.app.delete(r);
  return e.json(200, { message: 'Removed' });
});

routerAdd('POST', '/xapi/auth/invites', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e);
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const b = U.safeBody(e);
  const rec = new Record(e.app.findCollectionByNameOrId('invites'));
  rec.set('code', $security.randomString(22));
  rec.set('resource_type', U.str(b.resource_type || b.resourceType));
  rec.set('resource_id', U.str(b.resource_id || b.resourceId));
  rec.set('default_role', U.str(b.default_role || b.defaultRole) || 'member');
  rec.set('created_by', a.user.id);
  rec.set('is_active', true);
  if (b.max_uses !== undefined || b.maxUses !== undefined) rec.set('max_uses', U.num(b.max_uses !== undefined ? b.max_uses : b.maxUses));
  rec.set('use_count', 0);
  e.app.save(rec);
  return e.json(200, { invite: A.serInvite(e.app, rec) });
});

routerAdd('POST', '/xapi/auth/invites/{code}/accept', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e);
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const code = e.request.pathValue('code');
  const inv = U.firstOrNull(e.app, 'invites', 'code = {:c} && is_active = true', { c: code });
  if (!inv) return e.json(404, { detail: 'Invite not found or inactive' });
  const mu = Number(inv.get('max_uses') || 0);
  if (mu > 0 && Number(inv.get('use_count') || 0) >= mu) return e.json(400, { detail: 'Invite has been fully used' });
  const rec = new Record(e.app.findCollectionByNameOrId('memberships'));
  rec.set('user_id', a.user.id);
  rec.set('resource_type', String(inv.get('resource_type')));
  rec.set('resource_id', String(inv.get('resource_id')));
  rec.set('role', String(inv.get('default_role')) || 'member');
  rec.set('invite_code', code);
  e.app.save(rec);
  inv.set('use_count', Number(inv.get('use_count') || 0) + 1);
  e.app.save(inv);
  return e.json(200, { membership: A.serMembership(e.app, rec) });
});
