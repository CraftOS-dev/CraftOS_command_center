/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for ops_ext.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// GET /xapi/data-room
function dataRoomList(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const rows = e.app
    .findRecordsByFilter('gdrive_data_room_items', "id != ''", '-modified_at', 0, 0, {})
    .filter(Boolean);
  return e.json(200, rows.map((r) => U.serialize(e.app, 'gdrive_data_room_items', r)));
}

// POST /xapi/data-room/sync
function dataRoomSync(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);
  const I = require(`${__hooks}/lib_integrations.js`);
  const a = A.auth(e, 'admin');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  // Bridge must be up (V1: `if not integration.available`).
  if (!I.isAvailable()) {
    return e.json(200, { status: 'skipped', reason: 'bridge_unavailable' });
  }

  const folderId = String(U.getSetting(e.app, 'gdrive_data_room_folder_id', '') || '').trim();
  if (!folderId) {
    return e.json(200, {
      status: 'skipped',
      reason: 'no_folder_configured',
      hint: 'Set gdrive_data_room_folder_id in Settings',
    });
  }

  // Build the Drive query. `google_drive` is CraftBot's connected Google
  // integration id (the sidebar's "Google / Gdrive"); `google_workspace` is NOT
  // a real integration here, so the old id silently synced 0 files. The
  // supportsAllDrives/includeItemsFromAllDrives params also surface files that
  // live in a Shared Drive or were shared-with-me, not just this account's My Drive.
  const q = "'" + folderId + "' in parents and trashed = false";
  const url =
    'https://www.googleapis.com/drive/v3/files' +
    '?q=' + encodeURIComponent(q) +
    '&fields=files(id,name,mimeType,webViewLink,modifiedTime,size,parents)' +
    '&pageSize=200&orderBy=' + encodeURIComponent('modifiedTime desc') +
    '&supportsAllDrives=true&includeItemsFromAllDrives=true';

  const result = I.proxy('google_drive', 'GET', url) || {};

  if (result.status !== 200) {
    const detail = result.data !== undefined ? result.data : result.error;
    U.activity(e.app, {
      actor: 'scheduler',
      kind: 'sync.failed',
      target: 'gdrive_data_room',
      summary: 'Gdrive sync failed: ' + result.status + ' ' + String(detail).slice(0, 200),
      status: 'error',
    });
    return e.json(200, { status: 'error', detail: detail });
  }

  const data = result.data && typeof result.data === 'object' ? result.data : {};
  const files = Array.isArray(data.files) ? data.files : [];

  const coll = e.app.findCollectionByNameOrId('gdrive_data_room_items');
  const now = U.nowIso();
  const seen = {};
  for (const f of files) {
    const fileId = String((f && f.id) || '');
    seen[fileId] = true;
    let size = 0;
    const raw = f && f.size;
    if (raw !== undefined && raw !== null) {
      const n = parseInt(raw, 10);
      size = isNaN(n) ? 0 : n;
    }
    const parents = f && Array.isArray(f.parents) && f.parents.length ? f.parents : [folderId];

    // Upsert (dedupe by file_id).
    let rec = U.firstOrNull(e.app, 'gdrive_data_room_items', 'file_id = {:fid}', { fid: fileId });
    if (!rec) { rec = new Record(coll); rec.set('file_id', fileId); }
    rec.set('name', String((f && f.name) || ''));
    rec.set('mime_type', String((f && f.mimeType) || ''));
    rec.set('web_view_link', String((f && f.webViewLink) || ''));
    rec.set('modified_at', String((f && f.modifiedTime) || ''));
    rec.set('size_bytes', size);
    rec.set('parent_id', String(parents[0] || ''));
    rec.set('synced_at', now);
    e.app.save(rec);
  }

  // Mirror the folder: drop rows for files no longer present in the listing.
  const existing = e.app.findRecordsByFilter('gdrive_data_room_items', "id != ''", '', 0, 0, {}).filter(Boolean);
  for (const r of existing) { if (!seen[String(r.get('file_id'))]) e.app.delete(r); }

  // If the folder resolved but is empty, surface which account answered so an
  // empty result is diagnosable (wrong account/folder vs a genuinely empty one).
  let diag;
  if (files.length === 0) {
    try {
      const about = I.proxy('google_drive', 'GET',
        'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)') || {};
      const acct = about.status === 200 && about.data && about.data.user ? about.data.user.emailAddress : null;
      diag = {
        connectedAccount: acct,
        folderId: folderId,
        hint: 'Folder query returned no files for this account. Confirm the folder ID and that this Google account can open the folder.',
      };
    } catch (err) { /* diagnostics are best-effort */ }
  }

  // Routine success is visible in the Sync jobs tab (no activity entry).
  return e.json(200, diag ? { status: 'ok', count: 0, diag: diag } : { status: 'ok', count: files.length });
}

module.exports = { dataRoomList, dataRoomSync };
