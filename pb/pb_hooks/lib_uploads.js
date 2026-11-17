/// <reference path="../pb_data/types.d.ts" />
/**
 * Upload policy + storage, shared by POST /xapi/upload (browser multipart)
 * and the uploads.add / attachments.add agent operations (a local file path).
 * Files live on an `uploads` record; the returned URL is PocketBase's
 * same-origin file URL.
 */

var IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg'];
var ALLOWED_EXTS = IMAGE_EXTS.concat(['.pdf', '.txt', '.md', '.csv', '.json', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.zip']);
var MAX_BYTES = 10 * 1024 * 1024;

/** Validate a file by name + size. Returns { kind } or { status, detail }. */
function check(origName, size) {
  var orig = String(origName || '');
  var dot = orig.lastIndexOf('.');
  var ext = dot >= 0 ? orig.slice(dot).toLowerCase() : '';
  if (ALLOWED_EXTS.indexOf(ext) < 0) return { status: 400, detail: "Unsupported file type '" + (ext || 'none') + "'" };
  if (Number(size) > MAX_BYTES) return { status: 413, detail: 'File exceeds the 10 MB limit' };
  return { kind: IMAGE_EXTS.indexOf(ext) >= 0 ? 'image' : 'file' };
}

/** Save a PocketBase filesystem.File on a new uploads record -> { url, name, kind }. */
function store(app, file, origName, kind) {
  var rec = new Record(app.findCollectionByNameOrId('uploads'));
  rec.set('orig_name', origName);
  rec.set('kind', kind);
  rec.set('file', file);
  app.save(rec);
  var stored = String(rec.get('file'));
  return { url: '/api/files/uploads/' + rec.id + '/' + stored, name: origName || stored, kind: kind };
}

/** Upload a local file by absolute path -> { url, name, kind } or { status, detail }. */
function storeFromPath(app, absPath) {
  var p = String(absPath || '');
  if (!p || !$filepath.isAbs(p)) return { status: 400, detail: 'path must be an absolute path to a local file' };
  var st;
  try { st = $os.stat(p); } catch (err) { return { status: 404, detail: 'File not found: ' + p }; }
  if (st.isDir()) return { status: 400, detail: 'path is a folder, not a file: ' + p };
  var orig = $filepath.base(p);
  var ok = check(orig, st.size());
  if (!ok.kind) return ok;
  try {
    return store(app, $filesystem.fileFromPath(p), orig, ok.kind);
  } catch (err) {
    return { status: 400, detail: 'Upload failed: ' + String(err) };
  }
}

module.exports = { check: check, store: store, storeFromPath: storeFromPath };
