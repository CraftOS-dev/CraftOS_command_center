/// <reference path="../pb_data/types.d.ts" />
/**
 * Growth > SNS: platforms can now mix synced and hand-entered metrics
 * (LinkedIn syncs followers from its public page; posts stay manual).
 * manual_at records when hand-entered metrics were last saved, so a manual
 * field that was never entered shows as "Not recorded" instead of 0.
 */
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('sns_accounts');
    try {
      col.fields.add(new Field({ type: 'text', name: 'manual_at', max: 40 }));
      app.save(col);
    } catch (err) { /* already present */ }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('sns_accounts');
      col.fields.removeByName('manual_at');
      app.save(col);
    } catch (err) { /* ignore */ }
  },
);
