/// <reference path="../pb_data/types.d.ts" />
/**
 * Operating-loops system (Workflows > Loops tab).
 *
 *   loops, MIRROR of operations/operating-loops/loop-*.md frontmatter in
 *               the company_os repo (the md files remain the source of truth;
 *               scripts/import_company_data.py section `loops` upserts here by
 *               loop_key). steps JSON carries app-side card positions merged
 *               across re-imports; everything else is repo-declared.
 *   loop_runs, runtime state of loop executions (app-owned, never in the repo;
 *               the repo only receives the one-line Run Log append on success).
 *
 * Scheduler rows: loops_advance (1 min, advance any running run one step so
 * unattended runs still finish), loops_due (5 min, cadence auto-start).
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

    make('loops', [
      T('loop_key', 120), N('number'), T('name', 255), T('agent', 60),
      T('activation', 20), T('activation_condition', 255),
      J('cadence'), J('state_refs'), J('steps'), J('layout'),
      T('instruction'), T('body_md'), T('source_file', 500),
      T('next_due_at', 40), T('imported_at', 40),
    ], ['CREATE UNIQUE INDEX idx_loop_key ON loops (loop_key)']);

    make('loop_runs', [
      T('loop_id', 30), T('loop_key', 120), T('loop_name', 255), T('scope', 40),
      T('status', 30), T('current_step', 60), N('step_index'),
      J('step_states'), J('approvals'),
      T('result_md'), T('error', 2000), T('triggered_by', 120),
      T('started_at', 40), T('finished_at', 40), T('advanced_at', 40),
    ], ['CREATE INDEX idx_loop_runs_key ON loop_runs (loop_key)']);

    const sjCol = app.findCollectionByNameOrId('sync_jobs');
    const JOBS = [{ name: 'loops_advance', interval: 1 }, { name: 'loops_due', interval: 5 }];
    for (const j of JOBS) {
      let row = null;
      try { row = app.findFirstRecordByFilter('sync_jobs', 'name = {:n}', { n: j.name }); } catch (err) { row = null; }
      if (!row) { row = new Record(sjCol); row.set('name', j.name); }
      row.set('interval_min', j.interval);
      row.set('enabled', true);
      row.set('last_status', 'idle');
      app.save(row);
    }
  },
  (app) => {
    for (const n of ['loops', 'loop_runs']) {
      try { app.delete(app.findCollectionByNameOrId(n)); } catch (err) { /* ignore */ }
    }
    for (const n of ['loops_advance', 'loops_due']) {
      try { app.delete(app.findFirstRecordByFilter('sync_jobs', 'name = {:n}', { n: n })); } catch (err) { /* ignore */ }
    }
  },
);
