/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for people_ext.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// PUT /xapi/team-members/{id}
function teamMemberUpdate(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);

  // Fields a teammate may edit on their own record; admin may additionally
  // set the account-link email.
  const SELF_FIELDS = ['name', 'role_title', 'discord_id', 'focus', 'status', 'page', 'avatar'];
  const ADMIN_ONLY_FIELDS = ['email'];

  // Must at least be an approved People-domain user.
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let rec;
  try { rec = e.app.findRecordById('team_members', e.request.pathValue('id')); }
  catch (err) { return e.json(404, { detail: 'Team member not found' }); }

  const role = U.str(a.user.get('role'));
  const userEmail = U.str(a.user.get('email')).trim().toLowerCase();
  const memberEmail = U.str(rec.get('email')).trim().toLowerCase();
  const isAdmin = role === 'admin';
  const isSelf = userEmail !== '' && memberEmail !== '' && userEmail === memberEmail;

  if (!isAdmin && !isSelf) {
    return e.json(403, {
      detail: 'Only the app owner or the teammate with the matching account email can edit this profile.',
    });
  }

  const data = U.normalizeBody(U.safeBody(e));
  const allowed = isAdmin ? SELF_FIELDS.concat(ADMIN_ONLY_FIELDS) : SELF_FIELDS;

  // Name, if provided, must not be blanked out.
  if ('name' in data && !U.str(data.name).trim()) {
    return e.json(400, { detail: 'Name cannot be empty' });
  }

  let changed = false;
  for (const f of allowed) {
    if (f in data) {
      rec.set(f, U.str(data[f]));
      changed = true;
    }
  }
  if (!changed) return e.json(200, U.serialize(e.app, 'team_members', rec));

  try { e.app.save(rec); } catch (err) { return e.json(400, { detail: String(err) }); }

  U.activity(e.app, {
    actor: U.str(a.user.get('username')) || (isAdmin ? 'admin' : 'user'),
    kind: 'people.member.updated',
    target: 'team_member:' + U.str(rec.get('name')),
    summary: U.str(rec.get('name')) + ' profile updated' + (isSelf && !isAdmin ? ' (self)' : ''),
    status: 'info',
  });

  return e.json(200, U.serialize(e.app, 'team_members', rec));
}

module.exports = { teamMemberUpdate };
