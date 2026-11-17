/// <reference path="../pb_data/types.d.ts" />
/**
 * Growth > SNS: the company's social accounts and their metrics.
 *
 *   sns_accounts   one row per platform: profile link + latest metrics.
 *                  metrics_at is empty until numbers are first recorded
 *                  (PB number fields cannot be null, so 0 alone would be
 *                  ambiguous). source: auto (synced) | manual (entered).
 *   sns_snapshots  one row per platform per day, for follower trends.
 *
 * Seeds the six accounts with links only: no metric is invented.
 */
migrate(
  (app) => {
    const OPEN = { listRule: '', viewRule: '', createRule: '', updateRule: '', deleteRule: '' };
    const TS = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];
    const T = (name, max) => ({ name: name, type: 'text', max: max || 0 });
    const N = (name) => ({ name: name, type: 'number' });

    function make(name, fields, indexes) {
      const c = new Collection(Object.assign({ type: 'base', name: name, fields: fields.concat(TS) }, OPEN));
      if (indexes && indexes.length) c.indexes = indexes;
      app.save(c);
    }

    make('sns_accounts', [
      T('platform', 20), T('handle', 120), T('url', 500), T('source', 10),
      N('followers'), N('posts'), N('views'), N('online'),
      T('last_post_at', 40), T('last_post_title', 300), T('last_post_url', 500),
      T('metrics_at', 40), T('synced_at', 40), T('sync_error', 500), T('notes', 2000), N('order_idx'),
    ], ['CREATE UNIQUE INDEX idx_sns_platform ON sns_accounts (platform)']);

    make('sns_snapshots', [
      T('platform', 20), T('day', 10), N('followers'), N('posts'),
    ], ['CREATE UNIQUE INDEX idx_sns_snap_day ON sns_snapshots (platform, day)']);

    const col = app.findCollectionByNameOrId('sns_accounts');
    const SEED = [
      ['facebook', '', 'https://www.facebook.com/profile.php?id=61574088467077', 'manual'],
      ['linkedin', 'craftaiagent', 'https://www.linkedin.com/company/craftaiagent/?viewAsMember=true', 'manual'],
      ['youtube', '@craftos-ai', 'https://www.youtube.com/@craftos-ai', 'auto'],
      ['x', '@craftos_team', 'https://x.com/craftos_team', 'manual'],
      ['discord', 'CraftOS', 'https://discord.com/invite/ZN9YHc37HG', 'auto'],
      ['tiktok', '@craftos_team', 'https://www.tiktok.com/@craftos_team', 'manual'],
    ];
    SEED.forEach((s, i) => {
      const r = new Record(col);
      r.set('platform', s[0]);
      r.set('handle', s[1]);
      r.set('url', s[2]);
      r.set('source', s[3]);
      r.set('order_idx', i);
      app.save(r);
    });

    // Auto platforms re-sync every 6 hours (plus the Sync now button).
    const sj = app.findCollectionByNameOrId('sync_jobs');
    let job = null;
    try { job = app.findFirstRecordByFilter('sync_jobs', 'name = {:n}', { n: 'sns_sync' }); } catch (err) { job = null; }
    if (!job) { job = new Record(sj); job.set('name', 'sns_sync'); }
    job.set('interval_min', 360);
    job.set('enabled', true);
    job.set('last_status', 'idle');
    app.save(job);
  },
  (app) => {
    for (const n of ['sns_accounts', 'sns_snapshots']) {
      try { app.delete(app.findCollectionByNameOrId(n)); } catch (err) { /* ignore */ }
    }
    try { app.delete(app.findFirstRecordByFilter('sync_jobs', 'name = {:n}', { n: 'sns_sync' })); } catch (err) { /* ignore */ }
  },
);
