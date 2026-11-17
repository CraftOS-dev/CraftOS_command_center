/// <reference path="../pb_data/types.d.ts" />
/**
 * Development cycle items get an assignee (Product > Development Cycle): the
 * app username of the person working on the feature/ticket/bug, picked from
 * the same member list as every other owner field. Empty = unassigned.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('cycle_items');
    try {
      col.fields.add(new Field({ type: 'text', name: 'assignee', max: 120 }));
      app.save(col);
    } catch (err) { /* already present */ }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('cycle_items');
      col.fields.removeByName('assignee');
      app.save(col);
    } catch (err) { /* ignore */ }
  },
);
