/// <reference path="../pb_data/types.d.ts" />
/**
 * Dev-cycle notes became markdown documents with INLINE images/files
 * (![name](/api/files/uploads/…) per pasted screenshot), so the original
 * 2000-char cap truncates real notes. Raise to 20000 on both collections.
 * Guarded: works whether or not the earlier dev-cycle migrations created the
 * fields with the old cap.
 */
migrate(
  (app) => {
    for (const name of ['dev_cycles', 'cycle_items']) {
      try {
        const col = app.findCollectionByNameOrId(name);
        const f = col.fields.getByName('notes');
        if (f) {
          f.max = 20000;
          app.save(col);
        }
      } catch (err) { /* collection/field missing, nothing to raise */ }
    }
  },
  (app) => {
    for (const name of ['dev_cycles', 'cycle_items']) {
      try {
        const col = app.findCollectionByNameOrId(name);
        const f = col.fields.getByName('notes');
        if (f) {
          f.max = 2000;
          app.save(col);
        }
      } catch (err) { /* ignore */ }
    }
  },
);
