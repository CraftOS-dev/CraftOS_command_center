/// <reference path="../pb_data/types.d.ts" />
/**
 * Accounts and access: handlers shared by the /xapi/auth routes (the UI) and
 * the access.* agent operations (lib_agent_ops.js), so both run the same code.
 *
 * Joining works through one-time setup links. An admin creates the account
 * (any role, Investor by default) and gets a link, valid LINK_TTL_DAYS days,
 * where the person sets their own password; the same link resets a forgotten
 * password. No password ever passes through an admin or the agent.
 * Require helpers INSIDE each function (Goja pooled VMs cannot see file scope).
 */

function lower(v) { return String(v == null ? '' : v).trim().toLowerCase(); }

function actorName(a) {
  try { return String(a.user.get('username') || 'admin'); } catch (_e) { return 'admin'; }
}

function findTarget(e) {
  const id = e.request.pathValue('id');
  try { return e.app.findRecordById('users', id); } catch (_e) { return null; }
}

// GET /xapi/auth/users: every account, with a pending setup link's expiry.
function usersList(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const pending = A.pendingLinks(e.app);
  const rows = e.app.findRecordsByFilter('users', '', 'created', 0, 0).filter(Boolean);
  return e.json(200, {
    users: rows.map((r) => Object.assign(A.serializeUser(r), { linkExpiresAt: pending[r.id] || null })),
  });
}

// POST /xapi/auth/users {email, username, role}: a new account plus its setup link.
function userCreate(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const b = U.safeBody(e);
  const email = lower(b.email);
  const role = U.str(b.role).trim() || 'investor';
  let username = U.str(b.username || b.name).trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return e.json(400, { detail: 'Enter a valid email address' });
  if (A.VALID_ROLES.indexOf(role) < 0) return e.json(400, { detail: 'role must be one of: ' + A.VALID_ROLES.join(', ') });
  if (!username) username = email.split('@')[0];
  if (A.findUserByEmail(e.app, email)) return e.json(400, { detail: 'An account with this email already exists. Send it a new setup link instead.' });
  if (A.findUserByUsername(e.app, username)) return e.json(400, { detail: 'The name "' + username + '" is already used by another account' });
  try {
    const rec = new Record(e.app.findCollectionByNameOrId('users'));
    rec.set('email', email);
    rec.set('username', username);
    rec.set('role', role);
    rec.set('is_active', true);
    rec.set('verified', true);
    // Unusable until the person sets their own through the link.
    rec.setPassword($security.randomString(48));
    e.app.save(rec);
    const link = A.createSetupLink(e.app, rec, actorName(a));
    U.activity(e.app, { actor: actorName(a), kind: 'iam.invite', target: email, summary: 'Account created (' + role + '); setup link issued', status: 'info' });
    return e.json(200, { user: Object.assign(A.serializeUser(rec), { linkExpiresAt: link.expiresAt }), link: link });
  } catch (err) {
    return e.json(400, { detail: 'Could not create the account: ' + String(err) });
  }
}

// POST /xapi/auth/users/{id}/setup-link: a new one-time link (invite or password reset).
function userSetupLink(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const target = findTarget(e);
  if (!target) return e.json(404, { detail: 'User not found' });
  const link = A.createSetupLink(e.app, target, actorName(a));
  U.activity(e.app, { actor: actorName(a), kind: 'iam.link', target: String(target.get('email')), summary: 'Setup link issued', status: 'info' });
  return e.json(200, { user: Object.assign(A.serializeUser(target), { linkExpiresAt: link.expiresAt }), link: link });
}

// PUT /xapi/auth/users/{id}/role {role}
function userSetRole(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const role = U.str(U.safeBody(e).role).trim();
  if (A.VALID_ROLES.indexOf(role) < 0) return e.json(400, { detail: 'role must be one of: ' + A.VALID_ROLES.join(', ') });
  const target = findTarget(e);
  if (!target) return e.json(404, { detail: 'User not found' });
  if (String(target.get('role')) === 'admin' && role !== 'admin' && A.adminCount(e.app) <= 1) {
    return e.json(400, { detail: 'Cannot demote the last admin' });
  }
  target.set('role', role);
  e.app.save(target);
  U.activity(e.app, { actor: actorName(a), kind: 'iam.role', target: String(target.get('email')), summary: 'Role set to ' + role, status: 'info' });
  return e.json(200, { user: A.serializeUser(target) });
}

// DELETE /xapi/auth/users/{id}: deactivate (the record stays; approve reactivates).
function userDeactivate(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const target = findTarget(e);
  if (!target) return e.json(404, { detail: 'User not found' });
  if (String(target.get('role')) === 'admin' && A.adminCount(e.app) <= 1) {
    return e.json(400, { detail: 'Cannot deactivate the last admin' });
  }
  target.set('is_active', false);
  e.app.save(target);
  const links = e.app.findRecordsByFilter('account_links', 'user_id = {:u} && used_at = ""', '', 0, 0, { u: target.id }).filter(Boolean);
  for (let i = 0; i < links.length; i++) e.app.delete(links[i]);
  U.activity(e.app, { actor: actorName(a), kind: 'iam.deactivate', target: String(target.get('email')), summary: 'User deactivated', status: 'warning' });
  return e.json(200, { status: 'deleted', user: A.serializeUser(target) });
}

// GET /xapi/auth/setup?token=: who the link is for (public; the token is the proof).
function setupInfo(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  let token = '';
  try { token = String((e.requestInfo().query || {}).token || ''); } catch (_e) { token = ''; }
  const r = A.readSetupLink(e.app, token);
  if (r.error) return e.json(410, { detail: r.error });
  return e.json(200, {
    email: String(r.user.get('email')),
    username: String(r.user.get('username') || ''),
    role: String(r.user.get('role') || ''),
    expiresAt: String(r.link.get('expires_at')),
  });
}

// POST /xapi/auth/setup {token, password, username?}: set the password and sign in.
function setupComplete(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const b = U.safeBody(e);
  const r = A.readSetupLink(e.app, U.str(b.token));
  if (r.error) return e.json(410, { detail: r.error });
  const password = U.str(b.password);
  if (password.length < 8) return e.json(400, { detail: 'Use at least 8 characters for the password' });
  const user = r.user;
  const username = U.str(b.username).trim();
  if (username && username !== String(user.get('username') || '')) {
    const clash = A.findUserByUsername(e.app, username);
    if (clash && clash.id !== user.id) return e.json(400, { detail: 'The name "' + username + '" is already used by another account' });
    user.set('username', username);
  }
  user.setPassword(password);
  user.set('is_active', true);
  e.app.save(user);
  r.link.set('used_at', new Date().toISOString());
  e.app.save(r.link);
  U.activity(e.app, { actor: String(user.get('username') || ''), kind: 'iam.setup', target: String(user.get('email')), summary: 'Password set through a setup link', status: 'success' });
  return e.json(200, A.signedIn(e, user));
}

module.exports = { usersList, userCreate, userSetupLink, userSetRole, userDeactivate, setupInfo, setupComplete };
