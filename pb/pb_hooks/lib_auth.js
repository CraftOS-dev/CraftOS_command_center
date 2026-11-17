/// <reference path="../pb_data/types.d.ts" />
/**
 * Auth / IAM for CraftOS Command Center — the V1 JWT model on top of the PB
 * `users` auth collection (bcrypt). REQUIRE inside handlers:
 *   const A = require(`${__hooks}/lib_auth.js`);
 *
 * Contract preserved from V1: stateless HS256 bearer JWT, 5-tier role ladder,
 * first-registrant becomes admin, everyone else `pending`. Errors use
 * FastAPI-style `{detail}` bodies (the frontend reads `.detail`).
 */

const RANK = { pending: -1, viewer: 0, editor: 1, operator: 2, admin: 3 };
const TOKEN_TTL = 24 * 60 * 60;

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

function serializeUser(r) {
  return {
    id: r.id,
    email: String(r.get('email')),
    username: String(r.get('username') || ''),
    role: String(r.get('role') || 'pending'),
    isActive: r.get('is_active') === true,
    createdAt: iso(r.get('created')),
  };
}

function bearer(e) {
  let h = '';
  try { h = String(e.request.header.get('Authorization') || ''); } catch { h = ''; }
  if (h.indexOf('Bearer ') === 0) return h.slice(7).trim();
  return '';
}

function currentUser(app, e) {
  const token = bearer(e);
  if (!token) return null;
  let claims;
  try { claims = $security.parseJWT(token, jwtSecret(app)); } catch { return null; }
  const id = claims && (claims.id || claims.sub);
  if (!id) return null;
  let r;
  try { r = app.findRecordById('users', String(id)); } catch { return null; }
  if (r.get('is_active') !== true) return null;
  return r;
}

function auth(e, minRole) {
  const app = e.app || $app;

  // An agent operation whose caller presented the project's agent token
  // (lib_agent_ops sets a2appAgent only then; an HTTP request cannot) acts as
  // an admin agent in every auth mode, named after the calling agent so the
  // activity log and authored documents credit it.
  if (e && e.a2appAgent) {
    const agentId = String(e.a2appAgent);
    return {
      ok: true,
      user: {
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
      },
    };
  }

  // authMode:'none' — bypass auth entirely, return synthetic admin guest
  try {
    var _manifest = JSON.parse(
      toString($os.readFile($filepath.join(__hooks, '..', '..', 'manifest.json')))
    );
    if (String(_manifest.authMode || 'none') === 'none') {
      return {
        ok: true,
        user: {
          id: 'guest',
          get: function(key) {
            if (key === 'role') return 'admin';
            if (key === 'username') return 'guest';
            if (key === 'email') return 'guest@local';
            if (key === 'is_active') return true;
            return null;
          },
          validatePassword: function() { return false; },
          setPassword: function() {},
        },
      };
    }
  } catch (_e) { /* fall through to normal auth */ }

  const user = currentUser(app, e);
  if (!user) return { ok: false, code: 401, msg: 'Not authenticated' };
  const need = RANK[minRole];
  const have = RANK[String(user.get('role') || 'pending')];
  if (need !== undefined && (have === undefined || have < need)) {
    return { ok: false, code: 403, msg: 'Insufficient permissions' };
  }
  return { ok: true, user: user };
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

const VALID_ROLES = ['admin', 'operator', 'editor', 'viewer'];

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
  RANK, TOKEN_TTL, VALID_ROLES, jwtSecret, issueToken, serializeUser, currentUser, auth, bearer,
  countUsers, findUserByEmail, findUserByUsername, adminCount, iso, serMembership, serInvite,
};
