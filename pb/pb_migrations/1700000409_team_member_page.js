/// <reference path="../pb_data/types.d.ts" />
/**
 * Team member "page" (People > Team > member profile page), a free-form,
 * Notion-style markdown page per teammate: notes with inline images/files
 * (![name](/api/files/uploads/…) per pasted screenshot). Long text, so a
 * generous cap. Only the app owner (admin) or the teammate whose account email
 * matches can edit it, enforced in people_ext.pb.js.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('team_members');
    try {
      col.fields.add(new Field({ type: 'text', name: 'page', max: 200000 }));
      app.save(col);
    } catch (err) { /* already present */ }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('team_members');
      col.fields.removeByName('page');
      app.save(col);
    } catch (err) { /* ignore */ }
  },
);
