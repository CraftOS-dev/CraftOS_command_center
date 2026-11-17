/// <reference path="../pb_data/types.d.ts" />
/**
 * Development-cycle redesign (2026-09-25): items carry a real status
 * (todo | in_progress | done) instead of a done flag, and both cycles and
 * items support attachments (pasted screenshots, files) on their notes.
 *
 * 1700000405 already ran on the live DB with the old shape, so this migration
 * converges it. Each change is guarded so a FRESH database (where the edited
 * 1700000405 already creates the new shape) migrates cleanly too. No data
 * conversion: no cycle items existed before the redesign.
 */
migrate(
  (app) => {
    const cycles = app.findCollectionByNameOrId('dev_cycles');
    try { cycles.fields.add(new Field({ type: 'json', name: 'attachments', maxSize: 100000 })); app.save(cycles); } catch (err) { /* already present */ }

    const items = app.findCollectionByNameOrId('cycle_items');
    try { items.fields.removeByName('done'); } catch (err) { /* already gone */ }
    try { items.fields.add(new Field({ type: 'text', name: 'status', max: 20 })); } catch (err) { /* already present */ }
    try { items.fields.add(new Field({ type: 'json', name: 'attachments', maxSize: 100000 })); } catch (err) { /* already present */ }
    app.save(items);
  },
  (app) => {
    try {
      const items = app.findCollectionByNameOrId('cycle_items');
      try { items.fields.removeByName('status'); } catch (err) { /* ignore */ }
      try { items.fields.removeByName('attachments'); } catch (err) { /* ignore */ }
      app.save(items);
    } catch (err) { /* ignore */ }
    try {
      const cycles = app.findCollectionByNameOrId('dev_cycles');
      try { cycles.fields.removeByName('attachments'); } catch (err) { /* ignore */ }
      app.save(cycles);
    } catch (err) { /* ignore */ }
  },
);
