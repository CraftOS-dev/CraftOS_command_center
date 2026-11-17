/// <reference path="../pb_data/types.d.ts" />
/**
 * Background scheduler entry point. PocketBase cron fires this every minute; the
 * scheduler module then runs any sync_jobs row whose interval has elapsed
 * (mirrors the V1 30s asyncio loop with per-row interval bookkeeping). All jobs
 * no-op quickly when the CraftBot bridge is unavailable.
 */
cronAdd('craftosScheduler', '* * * * *', () => {
  try {
    require(`${__hooks}/lib_scheduler.js`).runDue($app);
  } catch (err) {
    console.log('[scheduler] tick error: ' + err);
  }
});

/**
 * Request-log upkeep. PocketBase drops logs older than logs.maxDays but never
 * shrinks auxiliary.db, so one burst (2.4M rows in two days, Oct 2026) left
 * it at its high-water mark for good. A weekly VACUUM returns that space.
 * Cron is UTC: Saturday 19:30 UTC = Sunday 04:30 JST.
 */
cronAdd('auxLogVacuum', '30 19 * * 6', () => {
  try {
    $app.auxVacuum();
    console.log('[log-upkeep] auxiliary.db vacuumed');
  } catch (err) {
    console.log('[log-upkeep] vacuum failed: ' + err);
  }
});

/**
 * Sync-on-boot. After every restart, refresh everything so the app shows the
 * LATEST data immediately instead of waiting out each job's interval. We clear
 * each sync job's last_run_at (the per-minute cron above then re-runs them all
 * on its next tick) and drop cached on-demand data (the visitor map) so it
 * re-fetches on next view. DB-only and fast, so it never stalls startup on
 * external API calls.
 */
onBootstrap((e) => {
  e.next();
  try {
    const jobs = $app.findRecordsByFilter('sync_jobs', "id != ''", '', 0, 0).filter(Boolean);
    let n = 0;
    for (let i = 0; i < jobs.length; i++) {
      jobs[i].set('last_run_at', '');
      // A job killed mid-run by the restart would otherwise stay 'running'
      // and the scheduler's overlap guard would never start it again.
      if (jobs[i].get('last_status') === 'running') jobs[i].set('last_status', 'idle');
      try { $app.save(jobs[i]); n++; } catch (x) { /* skip a bad row */ }
    }
    try {
      const c = $app.findFirstRecordByFilter('app_settings', "key = 'visitor_map_cache'");
      c.set('value', '');
      $app.save(c);
    } catch (x) { /* no cache row yet */ }
    console.log('[boot-sync] full refresh queued: ' + n + ' sync jobs reset, caches cleared');
  } catch (err) {
    console.log('[boot-sync] skipped: ' + err);
  }
});
