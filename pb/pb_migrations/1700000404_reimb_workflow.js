/// <reference path="../pb_data/types.d.ts" />
/**
 * Reimbursement workflow fields (Money > Reimbursements revamp).
 *
 * App-submitted claims live in the same `reimbursement_entries` collection as
 * the repo mirror, distinguished by `origin`:
 *   'repo', parsed from money/reimbursements/** (read-only, delete-missing)
 *   'app', submitted in the app (receipts uploaded via /xapi/upload, status
 *            pending → approved/rejected by admin; approval creates a linked
 *            cash_flow_entries expense, cash_flow_id)
 * The importer NEVER deletes 'app' rows (protected in sync()).
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('reimbursement_entries');
    col.fields.add(new Field({ type: 'text', name: 'origin', max: 10 }));
    col.fields.add(new Field({ type: 'json', name: 'receipts', maxSize: 100000 }));
    col.fields.add(new Field({ type: 'text', name: 'notes', max: 2000 }));
    col.fields.add(new Field({ type: 'text', name: 'approved_by', max: 120 }));
    col.fields.add(new Field({ type: 'text', name: 'decided_at', max: 40 }));
    col.fields.add(new Field({ type: 'text', name: 'decision_note', max: 500 }));
    col.fields.add(new Field({ type: 'text', name: 'cash_flow_id', max: 30 }));
    app.save(col);

    // Everything mirrored so far came from the repo.
    const rows = app.findRecordsByFilter('reimbursement_entries', "id != ''", '', 0, 0);
    for (const r of rows) {
      if (r) { r.set('origin', 'repo'); app.save(r); }
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('reimbursement_entries');
      for (const n of ['origin', 'receipts', 'notes', 'approved_by', 'decided_at', 'decision_note', 'cash_flow_id']) {
        try { col.fields.removeByName(n); } catch (err) { /* ignore */ }
      }
      app.save(col);
    } catch (err) { /* ignore */ }
  },
);
