/// <reference path="../pb_data/types.d.ts" />
/**
 * Auth / IAM for CraftOS Command Center: the V1 JWT model on top of the PB
 * `users` auth collection (bcrypt). REQUIRE inside handlers:
 *   const A = require(`${__hooks}/lib_auth.js`);
 *
 * Every person signs in. The manifest's authMode stays `none` for the
 * framework (CraftBot and the agent act as the owner through the agent token),
 * but the app itself never treats an anonymous request as anyone: a share-link
 * visitor reaches PocketBase as the app's own View, so the sign-in token is the
 * only thing that says who a person is.
 *
 * Roles:
 *   team ladder  viewer < editor < operator < admin (`pending` awaits approval)
 *   investor     outside the ladder: passes only a route that opts in with
 *                { investor: true } (the reads behind Mission, Strategy and the
 *                Investor page), never a write.
 * The AI agent (the project's agent token, X-A2App-Token) acts as an admin.
 *
 * Errors use FastAPI-style `{detail}` bodies (the frontend reads `.detail`).
 */

const RANK = { pending: -1, viewer: 0, editor: 1, operator: 2, admin: 3 };
const VALID_ROLES = ['admin', 'operator', 'editor', 'viewer', 'investor'];
const TEAM_ROLES = ['admin', 'operator', 'editor', 'viewer'];
const TOKEN_TTL = 30 * 24 * 60 * 60;
// A second, narrower token in an HttpOnly cookie, so <img src> and download
// links (which cannot carry the Authorization header) still prove who asks.
// It is accepted only by routes that pass { cookie: true }, and only on reads.
const FILE_COOKIE = 'ccc_files';
const LINK_TTL_DAYS = 7;

function iso(v) {
  if (!v) return null;
  return String(v).replace(' ', 'T').replace('Z', '').replace(/\.\d+/, '');
}

function jwtSecret(app) {
  let r;
  try { r = app.findFirstRecordByFilter('meta', 'key = {:k}', { k: 'jwt_secret' }); }
  catch { r = null; }
  if (r) return String(r.get('value'));
  const secret = $security.randomString(50);
  const rec = new Record(app.findCollectionByNameOrId('meta'));
  rec.set('key', 'jwt_secret');
  rec.set('value', secret);
  app.save(rec);
  return secret;
}

function issueToken(app, userId) {
  return $security.createJWT({ id: userId }, jwtSecret(app), TOKEN_TTL);
}

function issueFileToken(app, userId) {
  return $security.createJWT({ id: userId, scope: 'files' }, jwtSecret(app), TOKEN_TTL);
}

function serializeUser(r) {
  return {
    id: r.id,
    email: String(r.get('email')),
    username: String(r.get('username') || ''),
    role: String(r.get('role') || 'pending'),
    isActive: r.get('is_active') === true,
    createdAt: iso(r.get('created')),
    lastSeen: iso(r.get('last_seen')) || null,
  };
}

function header(e, name) {
  try { return String(e.request.header.get(name) || ''); } catch { return ''; }
}

function method(e) {
  try { return String(e.request.method || 'GET').toUpperCase(); } catch { return 'GET'; }
}

function bearer(e) {
  const h = header(e, 'Authorization');
  if (h.indexOf('Bearer ') === 0) return h.slice(7).trim();
  return '';
}

function cookieValue(e, name) {
  const raw = header(e, 'Cookie');
  if (!raw) return '';
  const parts = raw.split(';');
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].trim();
    const eq = p.indexOf('=');
    if (eq > 0 && p.slice(0, eq) === name) return p.slice(eq + 1).trim();
  }
  return '';
}

/** The calling agent's name when the request carries the project's agent token, else ''. */
function agentFromToken(e) {
  const presented = header(e, 'X-A2App-Token').trim();
  if (!presented) return '';
  let token = '';
  try { token = toString($os.readFile($filepath.join(__hooks, '..', '..', '.agent-token'))).trim(); } catch { token = ''; }
  if (!token || !$security.equal(presented, token)) return '';
  return header(e, 'X-A2App-Agent').trim() || 'agent';
}

function agentUser(agentId) {
  return {
    id: 'agent',
    get: function(key) {
      if (key === 'role') return 'admin';
      if (key === 'username') return agentId;
      if (key === 'email') return '';
      if (key === 'is_active') return true;
      return null;
    },
    validatePassword: function() { return false; },
    setPassword: function() {},
  };
}

/** The signed-in user behind a token, or null. scope '' = a session token. */
function userFromToken(app, token, scope) {
  if (!token) return null;
  let claims;
  try { claims = $security.parseJWT(token, jwtSecret(app)); } catch { return null; }
  if (!claims) return null;
  if (String(claims.scope || '') !== scope) return null;
  const id = claims.id || claims.sub;
  if (!id) return null;
  let r;
  try { r = app.findRecordById('users', String(id)); } catch { return null; }
  if (r.get('is_active') !== true) return null;
  return r;
}

function currentUser(app, e, opts) {
  const u = userFromToken(app, bearer(e), '');
  if (u) return u;
  const m = method(e);
  if (opts && opts.cookie && (m === 'GET' || m === 'HEAD')) {
    return userFromToken(app, cookieValue(e, FILE_COOKIE), 'files');
  }
  return null;
}

/**
 * Who is calling, and may they? minRole undefined = any signed-in account
 * (own-account routes). opts.investor lets an investor account through;
 * opts.cookie also accepts the file cookie on reads.
 */
function auth(e, minRole, opts) {
  const app = e.app || $app;

  // An agent operation whose caller presented the project's agent token
  // (lib_agent_ops sets a2appAgent only then), or a direct call carrying it,
  // acts as an admin agent named after the calling agent, so the activity log
  // and authored documents credit it.
  if (e && e.a2appAgent) return { ok: true, user: agentUser(String(e.a2appAgent)) };
  const agent = agentFromToken(e);
  if (agent) return { ok: true, user: agentUser(agent) };

  const user = currentUser(app, e, opts);
  if (!user) return { ok: false, code: 401, msg: 'Sign in to continue' };
  if (minRole === undefined) return { ok: true, user: user };
  const role = String(user.get('role') || 'pending');
  if (role === 'investor') {
    if (opts && opts.investor && TEAM_ROLES.indexOf(minRole) >= 0) return { ok: true, user: user };
    return { ok: false, code: 403, msg: 'Investor accounts can view Mission, Strategy and the Investor page only' };
  }
  const need = RANK[minRole];
  const have = RANK[role];
  if (need !== undefined && (have === undefined || have < need)) {
    return { ok: false, code: 403, msg: 'Insufficient permissions' };
  }
  return { ok: true, user: user };
}

/** Sets (or clears, token '') the file cookie on a real response; no-op elsewhere (agent ops). */
function setFileCookie(e, token) {
  try {
    const value = token
      ? FILE_COOKIE + '=' + token + '; Path=/; Max-Age=' + TOKEN_TTL + '; HttpOnly; SameSite=Lax'
      : FILE_COOKIE + '=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax';
    e.response.header().add('Set-Cookie', value);
  } catch (_e) { /* no real response (agent operation) */ }
}

/** The body every sign-in answers with: the session token, plus the file cookie. */
function signedIn(e, user) {
  const app = e.app || $app;
  touchLastSeen(app, user, true);
  setFileCookie(e, issueFileToken(app, user.id));
  return { user: serializeUser(user), token: issueToken(app, user.id) };
}

/** Records the last visit, at most every 5 minutes unless forced. */
function touchLastSeen(app, user, force) {
  try {
    const prev = Date.parse(String(user.get('last_seen') || '').replace(' ', 'T'));
    if (!force && !isNaN(prev) && Date.now() - prev < 5 * 60 * 1000) return;
    user.set('last_seen', new Date().toISOString().replace('T', ' '));
    app.saveNoValidate(user);
  } catch (_e) { /* last_seen is informational */ }
}

function countUsers(app) {
  try { return app.findRecordsByFilter('users', '', '', 0, 0).filter(Boolean).length; }
  catch { return 0; }
}

function findUserByEmail(app, email) {
  try { return app.findAuthRecordByEmail('users', String(email)); } catch { return null; }
}
function findUserByUsername(app, username) {
  try { return app.findFirstRecordByFilter('users', 'username = {:u}', { u: String(username) }); } catch { return null; }
}

function adminCount(app) {
  try { return app.findRecordsByFilter('users', 'role = "admin" && is_active = true', '', 0, 0).filter(Boolean).length; }
  catch { return 0; }
}

// ---- One-time setup links (invites and password resets) ---------------------

/**
 * A new one-time link for a user: the raw token goes back to the admin once,
 * only its hash is stored. Older unused links for the same user stop working.
 */
function createSetupLink(app, user, createdBy) {
  const old = app.findRecordsByFilter('account_links', 'user_id = {:u} && used_at = ""', '', 0, 0, { u: user.id }).filter(Boolean);
  for (let i = 0; i < old.length; i++) app.delete(old[i]);
  const token = $security.randomString(40);
  const expires = new Date(Date.now() + LINK_TTL_DAYS * 86400000).toISOString();
  const rec = new Record(app.findCollectionByNameOrId('account_links'));
  rec.set('token_hash', $security.sha256(token));
  rec.set('user_id', user.id);
  rec.set('expires_at', expires);
  rec.set('used_at', '');
  rec.set('created_by', String(createdBy || ''));
  app.save(rec);
  return { token: token, expiresAt: expires, path: '/#/setup/' + token };
}

/** { link, user } for a live token, or { error } naming why it cannot be used. */
function readSetupLink(app, token) {
  const t = String(token || '').trim();
  if (!t) return { error: 'This link is incomplete.' };
  let link;
  try { link = app.findFirstRecordByFilter('account_links', 'token_hash = {:h}', { h: $security.sha256(t) }); } catch { link = null; }
  if (!link) return { error: 'This link is not valid. Ask for a new one.' };
  if (String(link.get('used_at') || '')) return { error: 'This link has already been used. Sign in instead.' };
  if (Date.parse(String(link.get('expires_at'))) < Date.now()) return { error: 'This link has expired. Ask for a new one.' };
  let user;
  try { user = app.findRecordById('users', String(link.get('user_id'))); } catch { user = null; }
  if (!user) return { error: 'This account no longer exists.' };
  return { link: link, user: user };
}

/** Pending (unused, unexpired) link expiry per user id, for the accounts list. */
function pendingLinks(app) {
  const out = {};
  const now = Date.now();
  const rows = app.findRecordsByFilter('account_links', 'used_at = ""', '', 0, 0).filter(Boolean);
  for (let i = 0; i < rows.length; i++) {
    const exp = String(rows[i].get('expires_at'));
    if (Date.parse(exp) > now) out[String(rows[i].get('user_id'))] = exp;
  }
  return out;
}

function serMembership(app, r) {
  let user = null;
  try { user = serializeUser(app.findRecordById('users', String(r.get('user_id')))); } catch { user = null; }
  return {
    id: r.id, userId: String(r.get('user_id')), resourceType: String(r.get('resource_type')),
    resourceId: String(r.get('resource_id')), role: String(r.get('role')),
    joinedAt: iso(r.get('created')), user: user,
  };
}
function serInvite(app, r) {
  const mu = r.get('max_uses');
  return {
    id: r.id, code: String(r.get('code')), resourceType: String(r.get('resource_type')),
    resourceId: String(r.get('resource_id')), defaultRole: String(r.get('default_role')),
    isActive: r.get('is_active') === true, maxUses: mu ? Number(mu) : null,
    useCount: Number(r.get('use_count') || 0), createdAt: iso(r.get('created')),
  };
}

module.exports = {
  RANK, TOKEN_TTL, VALID_ROLES, TEAM_ROLES, LINK_TTL_DAYS, jwtSecret, issueToken, serializeUser, currentUser, auth, bearer,
  countUsers, findUserByEmail, findUserByUsername, adminCount, iso, serMembership, serInvite,
  signedIn, setFileCookie, touchLastSeen, createSetupLink, readSetupLink, pendingLinks, agentFromToken,
};
