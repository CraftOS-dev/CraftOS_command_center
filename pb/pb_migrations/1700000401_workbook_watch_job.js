/// <reference path="../pb_data/types.d.ts" />
/**
 * Seed the workbook-watcher scheduler job: every 2 minutes the importer's
 * --if-changed mode mirrors any edited company_os workbook into PB, so Excel
 * edits (or pulled repo changes) reflect in the app without manual steps.
 * Upsert-by-name so re-running (fresh installs) stays idempotent.
 */
migrate(
  (app) => {
    let row = null;
    try { row = app.findFirstRecordByFilter('sync_jobs', 'name = {:n}', { n: 'company_workbooks' }); }
    catch (err) { row = null; }
    if (!row) {
      row = new Record(app.findCollectionByNameOrId('sync_jobs'));
      row.set('name', 'company_workbooks');
    }
    row.set('interval_min', 2);
    row.set('enabled', true);
    app.save(row);
  },
  (app) => {
    try {
      const row = app.findFirstRecordByFilter('sync_jobs', 'name = {:n}', { n: 'company_workbooks' });
      if (row) app.delete(row);
    } catch (err) { /* absent */ }
  },
);
