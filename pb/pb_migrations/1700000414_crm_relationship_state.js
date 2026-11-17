/// <reference path="../pb_data/types.d.ts" />
/**
 * crm_records gets the two live relationship-state fields of the
 * single-workbook model: last_contact and outcome. They were added to
 * 1700000400_relationships_ops.js AFTER that migration had already run here,
 * and PocketBase never re-runs an applied migration, so this database never
 * got them. Without `outcome`, every PATCH carrying the workbook's
 * "Relationship Outcome" column was rejected (400 unknown_field), the
 * importer never advanced its fingerprint, and the 2-minute workbook watcher
 * re-patched the whole CRM on every tick. Fresh installs already have both
 * fields from 1700000400, so each is added only when missing.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('crm_records');
    let changed = false;
    if (!col.fields.getByName('last_contact')) {
      col.fields.add(new Field({ type: 'text', name: 'last_contact', max: 20 }));
      changed = true;
    }
    if (!col.fields.getByName('outcome')) {
      col.fields.add(new Field({ type: 'text', name: 'outcome', max: 500 }));
      changed = true;
    }
    if (changed) app.save(col);
  },
  (app) => {
    // Down is a no-op: on a fresh install these fields belong to 1700000400.
  },
);
