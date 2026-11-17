/// <reference path="../pb_data/types.d.ts" />
/**
 * Lift the 500-character caps on the free-text crm_records fields that the
 * outreach work writes as prose: warm_path, next_action, outcome,
 * contact_path and secondary_url. They now take PocketBase's default text
 * limit, the same as why_fit and notes.
 *
 * crm_records is a read-only mirror of the company_os workbooks, so a cap
 * here only rejects rows the workbook already holds. From 2026-11-10 three
 * workbook rows carried a warm_path over 500 characters: every POST for them
 * 400'd (validation_max_text_constraint), the importer never advanced its
 * fingerprint, and the 2-minute workbook watcher re-patched the whole CRM on
 * every tick. Applied migrations are never edited, so the caps from
 * 1700000400 are lifted here.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('crm_records');
    let changed = false;
    for (const name of ['warm_path', 'next_action', 'outcome', 'contact_path', 'secondary_url']) {
      const f = col.fields.getByName(name);
      if (f && f.max !== 0) {
        f.max = 0;
        changed = true;
      }
    }
    if (changed) app.save(col);
  },
  (app) => {
    // Down is a no-op: restoring the caps would reject rows already stored.
  },
);
