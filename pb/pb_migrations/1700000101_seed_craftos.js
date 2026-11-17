/// <reference path="../pb_data/types.d.ts" />
/**
 * Seed the built-in workflows, scheduler sync-job rows, the settings those jobs
 * depend on, and a default product (ported from V1
 * workflows_engine.bootstrap_builtins + scheduler.bootstrap_sync_jobs). Done in
 * a migration (not a boot hook) so collections are guaranteed to exist. Built-in
 * workflows cannot be deleted via the API, so seeding once is sufficient.
 */
migrate(
  (app) => {
    const BUILTINS = [
      { key: 'daily_digest', name: 'Daily digest', description: 'Summarize the last 24h of activity into a markdown digest. Optional Discord post.', category: 'knowledge', side_effects: 'discord_post' },
      { key: 'standup_rollup', name: 'Standup rollup', description: 'Per-actor activity recap for the last 24h. Optional Discord post.', category: 'people', side_effects: 'discord_post' },
      { key: 'weekly_review', name: 'Weekly review prep', description: 'Pre-fill the weekly review template from the week\'s activity.', category: 'strategy', side_effects: '' },
      { key: 'research_sweep', name: 'Research sweep', description: 'Launch the deep-research pipeline for every topic at once — reports land in Growth > Research.', category: 'growth', side_effects: '' },
      { key: 'content_ideas', name: 'Content ideas from research', description: 'LLM proposes 5 fresh content ideas from the latest research reports + past top performers, straight into the Idea column.', category: 'growth', side_effects: 'writes_content_ideas' },
      { key: 'hiring_digest', name: 'Hiring digest', description: 'Funnel snapshot: stage counts, upcoming interviews, and candidates stuck ≥7 days. Optional Discord post.', category: 'people', side_effects: 'discord_post' },
      { key: 'repo_health', name: 'Repo health report', description: 'Stars, open issues/PRs and last push for every product\'s bound GitHub repo.', category: 'product', side_effects: '' },
    ];
    const wfCol = app.findCollectionByNameOrId('workflows');
    for (const w of BUILTINS) {
      const r = new Record(wfCol);
      r.set('key', w.key); r.set('name', w.name); r.set('description', w.description);
      r.set('category', w.category); r.set('side_effects', w.side_effects);
      r.set('inline', true); r.set('enabled', true); r.set('is_builtin', true);
      app.save(r);
    }

    const INTERVALS = { integration_status: 5, stripe_revenue: 60, discord_pulse: 15, gdrive_data_room: 60, github_stars: 60, content_performance: 60, research_refresh: 60 };
    const sjCol = app.findCollectionByNameOrId('sync_jobs');
    for (const name of Object.keys(INTERVALS)) {
      const r = new Record(sjCol);
      r.set('name', name); r.set('interval_min', INTERVALS[name]); r.set('enabled', true); r.set('last_status', 'idle');
      app.save(r);
    }

    const SETTINGS = [
      { key: 'github_stars_repo', value: '', description: 'owner/repo whose star count Mission Control tracks (falls back to the first product\'s repo)' },
      { key: 'runway_alert_months', value: '6', description: 'Runway-check workflow alerts when runway drops below this many months' },
      { key: 'research_refresh_days', value: '7', description: 'Re-run research topics whose last report is older than this many days (0 disables auto-refresh)' },
    ];
    const setCol = app.findCollectionByNameOrId('app_settings');
    for (const s of SETTINGS) {
      const r = new Record(setCol);
      r.set('key', s.key); r.set('value', s.value); r.set('description', s.description);
      app.save(r);
    }

    const p = new Record(app.findCollectionByNameOrId('products'));
    p.set('name', 'Core product'); p.set('description', 'Default product line');
    app.save(p);
  },
  (app) => {
    for (const n of ['workflows', 'sync_jobs', 'app_settings']) {
      try {
        const rows = app.findRecordsByFilter(n, "id != ''", '', 0, 0);
        for (const r of rows) { if (r) app.delete(r); }
      } catch (e) { /* ignore */ }
    }
  },
);
