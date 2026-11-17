/// <reference path="../pb_data/types.d.ts" />
/**
 * Growth > SNS: account metrics. REQUIRE inside handlers:
 *   const S = require(`${__hooks}/lib_sns.js`);
 *
 * Sources per platform (AUTO_FIELDS = what syncs; every other metric is
 * entered by hand):
 *   discord   public invite API (no credentials): members + online now
 *   youtube   YouTube Data API via the CraftBot bridge (google_youtube):
 *             subscribers, videos, total views, latest upload
 *   linkedin  follower count read from the public company page's
 *             description ("N followers on LinkedIn"); posts stay manual.
 *             The integration's member scopes cannot read company stats.
 *   x, facebook, tiktok
 *             manual: X is not connected and refuses automated page reads,
 *             Facebook needs a full browser, TikTok answers with a CAPTCHA.
 */

const AUTO_FIELDS = {
  discord: ['followers', 'online'],
  youtube: ['followers', 'posts', 'views', 'last_post'],
  linkedin: ['followers'],
};
const SOURCE_NOTE = {
  discord: 'Members and online count come from the public Discord invite.',
  youtube: 'Synced from the YouTube Data API through the connected YouTube integration.',
  linkedin: 'Followers are read from the public LinkedIn company page (LinkedIn can block the read, then the last value is kept). Posts are entered by hand.',
  x: 'X is not connected in CraftBot and refuses automated page reads, so numbers are entered by hand.',
  facebook: 'Facebook only shows counts to a full browser, so numbers are entered by hand.',
  tiktok: 'TikTok answers automated visits with a CAPTCHA, so numbers are entered by hand.',
};

function nowIso() { return new Date().toISOString().slice(0, 19) + 'Z'; }
function today() { return new Date().toISOString().slice(0, 10); }

function bridgeError(label, r) {
  if (!r) return label + ': no response';
  if (r.error) return label + ': ' + String(r.error);
  const e = r.data && r.data.error;
  if (e) return label + ' ' + r.status + ': ' + (e.message || JSON.stringify(e));
  return label + ': HTTP ' + r.status;
}

function fetchDiscord(url) {
  const m = /(?:discord\.gg|discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]+)/.exec(String(url || ''));
  if (!m) return { ok: false, error: 'No invite code in the Discord URL' };
  const res = $http.send({
    url: 'https://discord.com/api/v10/invites/' + m[1] + '?with_counts=true',
    method: 'GET',
    timeout: 20,
  });
  const j = res.json;
  if (res.statusCode !== 200 || !j) return { ok: false, error: 'Discord invite API returned HTTP ' + res.statusCode };
  return {
    ok: true,
    followers: Number(j.approximate_member_count) || 0,
    online: Number(j.approximate_presence_count) || 0,
    handle: (j.guild && j.guild.name) || '',
  };
}

function fetchYouTube(handle) {
  const I = require(`${__hooks}/lib_integrations.js`);
  if (!I.isAvailable()) return { ok: false, error: 'CraftBot bridge unavailable' };
  const h = '@' + String(handle || '').replace(/^@/, '');
  const ch = I.proxy('google_youtube', 'GET',
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&forHandle=' + encodeURIComponent(h));
  if (!ch || ch.status !== 200) return { ok: false, error: bridgeError('YouTube', ch) };
  const item = ch.data && ch.data.items && ch.data.items[0];
  if (!item) return { ok: false, error: 'YouTube channel ' + h + ' not found' };
  const st = item.statistics || {};
  const out = {
    ok: true,
    followers: Number(st.subscriberCount) || 0,
    posts: Number(st.videoCount) || 0,
    views: Number(st.viewCount) || 0,
    lastPostAt: '', lastPostTitle: '', lastPostUrl: '',
  };
  const uploads = item.contentDetails && item.contentDetails.relatedPlaylists && item.contentDetails.relatedPlaylists.uploads;
  if (uploads) {
    const pl = I.proxy('google_youtube', 'GET',
      'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&maxResults=1&playlistId=' + encodeURIComponent(uploads));
    const v = pl && pl.status === 200 && pl.data && pl.data.items && pl.data.items[0];
    if (v) {
      const cd = v.contentDetails || {};
      const sn = v.snippet || {};
      out.lastPostAt = cd.videoPublishedAt || sn.publishedAt || '';
      out.lastPostTitle = sn.title || '';
      const vid = cd.videoId || (sn.resourceId && sn.resourceId.videoId);
      if (vid) out.lastPostUrl = 'https://www.youtube.com/watch?v=' + vid;
    }
  }
  return out;
}

function fetchLinkedIn(url) {
  const page = String(url || '').split('#')[0].split('?')[0];
  if (!/linkedin\.com\/company\//.test(page)) return { ok: false, error: 'Not a LinkedIn company page URL' };
  const res = $http.send({
    url: page,
    method: 'GET',
    timeout: 20,
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (res.statusCode !== 200) return { ok: false, error: 'LinkedIn refused the page read (HTTP ' + res.statusCode + ')' };
  const m = /(\d[\d,.]*)\s*([KkMm])?\s+followers on LinkedIn/.exec(toString(res.body));
  if (!m) return { ok: false, error: 'No follower count on the LinkedIn page (login wall or layout change)' };
  let n = Number(m[1].replace(/,/g, ''));
  if (m[2]) n = Math.round(n * (/[Kk]/.test(m[2]) ? 1000 : 1000000));
  if (!isFinite(n)) return { ok: false, error: 'Could not parse the LinkedIn follower count' };
  return { ok: true, followers: n };
}

const FETCHERS = {
  discord: (r) => fetchDiscord(String(r.get('url'))),
  youtube: (r) => fetchYouTube(String(r.get('handle'))),
  linkedin: (r) => fetchLinkedIn(String(r.get('url'))),
};

/** Upsert today's follower snapshot for one account (once numbers exist). */
function snapshot(app, r) {
  if (!String(r.get('metrics_at') || '')) return;
  const platform = String(r.get('platform'));
  const day = today();
  let s = null;
  try { s = app.findFirstRecordByFilter('sns_snapshots', 'platform = {:p} && day = {:d}', { p: platform, d: day }); } catch (err) { s = null; }
  if (!s) {
    s = new Record(app.findCollectionByNameOrId('sns_snapshots'));
    s.set('platform', platform);
    s.set('day', day);
  }
  s.set('followers', Number(r.get('followers')) || 0);
  s.set('posts', Number(r.get('posts')) || 0);
  app.save(s);
}

/** Sync every auto platform; snapshot all accounts that have numbers. */
function syncAll(app) {
  const rows = app.findRecordsByFilter('sns_accounts', '', 'order_idx', 0, 0).filter(Boolean);
  const results = [];
  for (const r of rows) {
    const p = String(r.get('platform'));
    if (FETCHERS[p]) {
      let res;
      try {
        res = FETCHERS[p](r);
      } catch (err) {
        res = { ok: false, error: String(err) };
      }
      if (res.ok) {
        r.set('followers', res.followers);
        if (res.posts !== undefined) r.set('posts', res.posts);
        if (res.views !== undefined) r.set('views', res.views);
        if (res.online !== undefined) r.set('online', res.online);
        if (res.handle) r.set('handle', res.handle);
        if (res.lastPostAt !== undefined) {
          r.set('last_post_at', res.lastPostAt);
          r.set('last_post_title', res.lastPostTitle);
          r.set('last_post_url', res.lastPostUrl);
        }
        r.set('metrics_at', nowIso());
        r.set('synced_at', nowIso());
        r.set('sync_error', '');
      } else {
        r.set('sync_error', String(res.error).slice(0, 500));
      }
      app.save(r);
      results.push(p + ':' + (res.ok ? 'ok' : 'error'));
    }
    snapshot(app, r);
  }
  return results.join(' ') || 'ok';
}

/** Edit: profile fields always; a metric only when it is not synced. */
function updateAccount(app, rec, body) {
  const p = String(rec.get('platform'));
  const auto = AUTO_FIELDS[p] || [];
  const manual = (k) => auto.indexOf(k) < 0;
  const str = (v, max) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, max);
  if (body.handle !== undefined) rec.set('handle', str(body.handle, 120));
  if (body.url !== undefined) rec.set('url', str(body.url, 500));
  if (body.notes !== undefined) rec.set('notes', String(body.notes || '').slice(0, 2000));
  // metrics_at = the follower count was recorded (by a sync, or by hand where
  // followers are manual); manual_at = hand-entered metrics were saved.
  let touched = false;
  for (const k of ['followers', 'posts', 'views']) {
    if (manual(k) && body[k] !== undefined && body[k] !== null && body[k] !== '') {
      const n = Number(body[k]);
      if (isFinite(n) && n >= 0) {
        rec.set(k, Math.round(n));
        touched = true;
        if (k === 'followers') rec.set('metrics_at', nowIso());
      }
    }
  }
  if (manual('last_post')) {
    if (body.lastPostAt !== undefined) { rec.set('last_post_at', str(body.lastPostAt, 40)); touched = true; }
    if (body.lastPostTitle !== undefined) { rec.set('last_post_title', str(body.lastPostTitle, 300)); touched = true; }
    if (body.lastPostUrl !== undefined) { rec.set('last_post_url', str(body.lastPostUrl, 500)); touched = true; }
  }
  if (touched) rec.set('manual_at', nowIso());
  app.save(rec);
  snapshot(app, rec);
}

function serializeAccounts(app) {
  const rows = app.findRecordsByFilter('sns_accounts', '', 'order_idx', 0, 0).filter(Boolean);
  const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const snaps = app.findRecordsByFilter('sns_snapshots', 'day >= {:s}', 'day', 0, 0, { s: since }).filter(Boolean);
  return rows.map((r) => {
    const p = String(r.get('platform'));
    return {
      id: r.id,
      platform: p,
      handle: String(r.get('handle') || ''),
      url: String(r.get('url') || ''),
      source: AUTO_FIELDS[p] ? 'auto' : 'manual',
      autoFields: AUTO_FIELDS[p] || [],
      sourceNote: SOURCE_NOTE[p] || '',
      manualAt: String(r.get('manual_at') || ''),
      followers: Number(r.get('followers')) || 0,
      posts: Number(r.get('posts')) || 0,
      views: Number(r.get('views')) || 0,
      online: Number(r.get('online')) || 0,
      lastPostAt: String(r.get('last_post_at') || ''),
      lastPostTitle: String(r.get('last_post_title') || ''),
      lastPostUrl: String(r.get('last_post_url') || ''),
      metricsAt: String(r.get('metrics_at') || ''),
      syncedAt: String(r.get('synced_at') || ''),
      syncError: String(r.get('sync_error') || ''),
      notes: String(r.get('notes') || ''),
      series: snaps
        .filter((s) => String(s.get('platform')) === p)
        .map((s) => ({ day: String(s.get('day')), followers: Number(s.get('followers')) || 0 })),
    };
  });
}

function jobSync(app) {
  return syncAll(app);
}

module.exports = { syncAll, updateAccount, serializeAccounts, jobSync, AUTO_FIELDS };
