/// <reference path="../pb_data/types.d.ts" />
/**
 * Raise max length on loops.body_md so long operating-loop markdown files
 * (from company_os repo) can be imported without 5000-char validation error
 * during company_workbooks scheduler run.
 */
migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('loops');
      if (!col) return;
      const fields = col.fields || [];
      const f = fields.find((x) => x.name === 'body_md');
      if (f) {
        f.max = 200000;
        col.fields = fields;
        app.save(col);
      }
    } catch (e) {
      /* ignore if collection missing */
    }
  },
  (app) => {
    /* no rollback needed for max increase */
  },
);