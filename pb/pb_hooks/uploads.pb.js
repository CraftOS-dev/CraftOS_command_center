/// <reference path="../pb_data/types.d.ts" />
/**
 * POST /xapi/upload — multipart card-attachment upload (ported from V1
 * api/uploads.py). Stores the file on an `uploads` record's file field and
 * returns { url, name, kind }; the URL is PocketBase's same-origin file URL.
 * The type/size policy lives in lib_uploads.js (shared with the agent ops).
 */
routerAdd('POST', '/xapi/upload', (e) => {
  const A = require(`${__hooks}/lib_auth.js`);
  const UP = require(`${__hooks}/lib_uploads.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  let fh;
  try {
    e.request.parseMultipartForm(32 << 20);
    const arr = e.request.multipartForm.file['file'];
    fh = arr && arr.length ? arr[0] : null;
  } catch (err) {
    return e.json(400, { detail: 'Invalid upload: ' + String(err) });
  }
  if (!fh) return e.json(400, { detail: 'No file provided' });

  const orig = String(fh.filename || '');
  const ok = UP.check(orig, fh.size);
  if (!ok.kind) return e.json(ok.status, { detail: ok.detail });

  try {
    return e.json(200, UP.store(e.app, $filesystem.fileFromMultipart(fh), orig, ok.kind));
  } catch (err) {
    return e.json(400, { detail: 'Upload failed: ' + String(err) });
  }
});
