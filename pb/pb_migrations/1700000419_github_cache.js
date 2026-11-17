/// <reference path="../pb_data/types.d.ts" />
/**
 * github_cache: the last good GitHub read per URL, behind the Product pages
 * (lib_github.js). One row per URL, so a README or an issue list fits.
 *
 * It replaces the `github_cache` app_settings value: that held every URL in
 * one text value capped at 5,000 characters, so any real payload failed to
 * save, the pages refetched live on every view, the hourly unauthenticated
 * budget ran out, and a refused (403) read had nothing stored to show. The old
 * value is dropped; the new collection fills on the next good reads.
 *
 *   url         the GitHub API URL the pages request
 *   data        the payload as GitHub returned it (a README as plain text)
 *   fetched_at  when it was stored (ms)
 */
migrate(
  (app) => {
    const OPEN = { listRule: '', viewRule: '', createRule: '', updateRule: '', deleteRule: '' };
    const c = new Collection(Object.assign({
      type: 'base',
      name: 'github_cache',
      fields: [
        { name: 'url', type: 'text', max: 500, required: true },
        { name: 'data', type: 'json', maxSize: 5000000 },
        { name: 'fetched_at', type: 'number' },
        { name: 'created', type: 'autodate', onCreate: true },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_github_cache_url ON github_cache (url)'],
    }, OPEN));
    app.save(c);

    try { app.delete(app.findFirstRecordByFilter('app_settings', "key = 'github_cache'")); } catch (err) { /* never written */ }
  },
  (app) => {
    try { app.delete(app.findCollectionByNameOrId('github_cache')); } catch (err) { /* ignore */ }
  },
);
