/// <reference path="../pb_data/types.d.ts" />
/**
 * The Workflows tab (one-click workflows and operating loops) was removed on
 * 2026-12-06. Drops its four collections, the two scheduler rows that drove
 * loop runs, and the two settings only the workflows read. The loop markdown
 * files in data/company_os are untouched.
 */
migrate((app) => {
  for (const name of ['workflow_runs', 'workflows', 'loop_runs', 'loops']) {
    let col = null;
    try { col = app.findCollectionByNameOrId(name); } catch (err) { col = null; }
    if (col) app.delete(col);
  }
  const rows = [
    ['sync_jobs', 'name', 'loops_advance'],
    ['sync_jobs', 'name', 'loops_due'],
    ['app_settings', 'key', 'discord_default_channel_id'],
    ['app_settings', 'key', 'llm_cost_alert_threshold_usd'],
  ];
  for (const [coll, field, value] of rows) {
    let rec = null;
    try { rec = app.findFirstRecordByFilter(coll, field + ' = {:v}', { v: value }); } catch (err) { rec = null; }
    if (rec) app.delete(app.findRecordById(coll, rec.id));
  }
});
