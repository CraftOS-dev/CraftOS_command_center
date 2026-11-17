/// <reference path="../pb_data/types.d.ts" />
/**
 * metric_points: one value per metric per day, the history behind
 * Operations > Metrics / KPIs. The `metrics_snapshot` sync job (hourly,
 * lib_metrics.js) writes today's value for every metric from the live sources
 * (Stripe, GitHub, PostHog, social accounts, the CRM, the cash ledger) and
 * fills earlier days it can recover. Rows are never pruned, unlike
 * repo_star_snapshots (90 days).
 *
 *   metric  e.g. github.stars:CraftOS-dev/CraftBot, web.visitors, crm.status:Contacted
 *   day     YYYY-MM-DD (UTC)
 *   value   the day's value (the latest snapshot of that day wins)
 *   source  stripe | github | posthog | social | crm | cash | history
 */
migrate(
  (app) => {
    const OPEN = { listRule: '', viewRule: '', createRule: '', updateRule: '', deleteRule: '' };
    const c = new Collection(Object.assign({
      type: 'base',
      name: 'metric_points',
      fields: [
        { name: 'metric', type: 'text', max: 160, required: true },
        { name: 'day', type: 'text', max: 10, required: true },
        { name: 'value', type: 'number' },
        { name: 'source', type: 'text', max: 40 },
        { name: 'created', type: 'autodate', onCreate: true },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_metric_points_day ON metric_points (metric, day)'],
    }, OPEN));
    app.save(c);

    const job = new Record(app.findCollectionByNameOrId('sync_jobs'));
    job.set('name', 'metrics_snapshot');
    job.set('interval_min', 60);
    job.set('enabled', true);
    job.set('last_status', 'idle');
    app.save(job);
  },
  (app) => {
    try { app.delete(app.findCollectionByNameOrId('metric_points')); } catch (err) { /* ignore */ }
    try { app.delete(app.findFirstRecordByFilter('sync_jobs', 'name = {:n}', { n: 'metrics_snapshot' })); } catch (err) { /* ignore */ }
  },
);
