/// <reference path="../pb_data/types.d.ts" />
/**
 * Team member profile picture (People > Team), stores the URL of an uploaded
 * image (/api/files/uploads/…) from the existing /xapi/upload route. Empty =
 * fall back to initials. Editable by the app owner or the matching teammate,
 * same as the rest of the profile (people_ext.pb.js).
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('team_members');
    try {
      col.fields.add(new Field({ type: 'text', name: 'avatar', max: 500 }));
      app.save(col);
    } catch (err) { /* already present */ }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('team_members');
      col.fields.removeByName('avatar');
      app.save(col);
    } catch (err) { /* ignore */ }
  },
);
