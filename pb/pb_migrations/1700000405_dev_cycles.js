/// <reference path="../pb_data/types.d.ts" />
/**
 * Development cycles (Product > Development Cycle), the team's versioned
 * release workflow, ported from the Notion template:
 *
 *   dev_cycles, one row per version (V1.4.4): due date, person in charge,
 *                 status active|released, and the FIXED 15-step release
 *                 checklist as JSON (seeded from the template on create by
 *                 the crud beforeSave hook; per-cycle check state).
 *   cycle_items, the feature/ticket/bug checklist, prioritized
 *                 high|medium|low|hold, done flag, manual order.
 */
migrate(
  (app) => {
    const OPEN = { listRule: '', viewRule: '', createRule: '', updateRule: '', deleteRule: '' };
    const TS = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];
    const J = (name, maxSize) => ({ name: name, type: 'json', maxSize: maxSize || 250000 });
    const T = (name, max) => ({ name: name, type: 'text', max: max || 0 });
    const N = (name) => ({ name: name, type: 'number' });

    function make(name, fields, indexes) {
      const c = new Collection(
        Object.assign({ type: 'base', name: name, fields: fields.concat(TS) }, OPEN),
      );
      if (indexes && indexes.length) c.indexes = indexes;
      app.save(c);
    }

    make('dev_cycles', [
      T('product_id', 30), T('version', 40), T('status', 20), T('due_date', 20),
      T('owner', 120), T('notes', 2000), J('release_checklist'), J('attachments', 100000),
      T('started_at', 40), T('released_at', 40),
    ], ['CREATE UNIQUE INDEX idx_dev_cycle ON dev_cycles (product_id, version)']);

    make('cycle_items', [
      T('cycle_id', 30), T('product_id', 30), T('title', 500), T('kind', 20),
      T('priority', 20), T('status', 20), T('notes', 2000), J('attachments', 100000),
      N('order_idx'),
    ], ['CREATE INDEX idx_cycle_items ON cycle_items (cycle_id)']);
  },
  (app) => {
    for (const n of ['dev_cycles', 'cycle_items']) {
      try { app.delete(app.findCollectionByNameOrId(n)); } catch (err) { /* ignore */ }
    }
  },
);
