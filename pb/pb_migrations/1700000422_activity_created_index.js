/// <reference path="../pb_data/types.d.ts" />
/**
 * The Activity feed sorts and pages activity_log by created, and its chart
 * counts a 30-day window of it; ~53k rows had no index on created.
 */
migrate((app) => {
  const col = app.findCollectionByNameOrId('activity_log');
  col.addIndex('idx_activity_log_created', false, 'created', '');
  app.save(col);
}, (app) => {
  const col = app.findCollectionByNameOrId('activity_log');
  col.removeIndex('idx_activity_log_created');
  app.save(col);
});
