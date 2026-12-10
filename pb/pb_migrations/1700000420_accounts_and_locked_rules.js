/// <reference path="../pb_data/types.d.ts" />
/**
 * Accounts with real access: every person signs in, and investors get their
 * own account type (lib_auth.js).
 *
 *   account_links  one-time setup links (invites and password resets). Only a
 *                  SHA-256 of the token is stored; the token is shown once.
 *                    token_hash   sha256 hex of the link token (unique)
 *                    user_id      the account it sets up
 *                    expires_at   ISO time after which it no longer works
 *                    used_at      ISO time it was used ('' while unused)
 *                    created_by   who issued it
 *   users.last_seen   the account's last visit (shown in Settings > Users)
 *
 * Every app collection becomes superuser-only. The UI reads and writes
 * through the app's /xapi routes, which check the signed-in account; the AI
 * agent's token acts as the superuser, so `agent-app data` keeps working. With
 * the old public rules a share-link visitor could read any record directly,
 * including `meta` (the sign-in signing secret), and create a `users` record
 * with any role. PocketBase's own password sign-in on `users` is turned off:
 * the app signs people in itself (/xapi/auth/login).
 */
migrate(
  (app) => {
    const links = new Collection({
      type: 'base',
      name: 'account_links',
      listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
      fields: [
        { name: 'token_hash', type: 'text', max: 128, required: true },
        { name: 'user_id', type: 'text', max: 32, required: true },
        { name: 'expires_at', type: 'text', max: 40 },
        { name: 'used_at', type: 'text', max: 40 },
        { name: 'created_by', type: 'text', max: 120 },
        { name: 'created', type: 'autodate', onCreate: true },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_account_links_hash ON account_links (token_hash)'],
    });
    app.save(links);

    const users = app.findCollectionByNameOrId('users');
    if (!users.fields.getByName('last_seen')) users.fields.add(new DateField({ name: 'last_seen' }));
    users.passwordAuth.enabled = false;
    users.authRule = null;
    users.manageRule = null;
    app.save(users);

    const all = app.findAllCollections();
    for (let i = 0; i < all.length; i++) {
      const c = all[i];
      if (c.system || String(c.name).indexOf('_') === 0) continue;
      c.listRule = null;
      c.viewRule = null;
      c.createRule = null;
      c.updateRule = null;
      c.deleteRule = null;
      app.save(c);
    }
  },
  (app) => {
    const all = app.findAllCollections();
    for (let i = 0; i < all.length; i++) {
      const c = all[i];
      if (c.system || String(c.name).indexOf('_') === 0 || c.name === 'account_links') continue;
      if (c.name === 'users') {
        c.listRule = 'id = @request.auth.id';
        c.viewRule = 'id = @request.auth.id';
        c.createRule = '';
        c.updateRule = 'id = @request.auth.id';
        c.deleteRule = 'id = @request.auth.id';
        c.authRule = '';
        c.passwordAuth.enabled = true;
      } else {
        c.listRule = '';
        c.viewRule = '';
        c.createRule = '';
        c.updateRule = '';
        c.deleteRule = '';
      }
      app.save(c);
    }
    try { app.delete(app.findCollectionByNameOrId('account_links')); } catch (err) { /* ignore */ }
  },
);
