/// <reference path="../pb_data/types.d.ts" />
/**
 * Company-OS repo readers + Relationships/Metrics aggregation. REQUIRE INSIDE
 * HANDLERS (Goja pooled VMs):
 *   const CD = require(`${__hooks}/lib_company_docs.js`);
 *
 * The company_os git repo lives at <app>/data/company_os and is synced by the
 * existing company-os sync. Markdown/JSON/CSV are read from disk at request
 * time (always as fresh as the last repo sync); binary assets stream via blob.
 *
 * SECURITY: every path is caller-supplied, so reads are gated by (1) a '..'
 * segment ban, (2) a directory-prefix whitelist, and (3) an extension
 * whitelist. Anything outside returns null → 404. Never widen silently.
 */

var DOC_EXTS = { md: 1, json: 1, csv: 1, txt: 1 };
var ASSET_MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml',
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  drawio: 'application/xml',
};
var PREFIXES = [
  'control-center/',
  'note/',
  'operations/',
  'market-and-customers/',
  'money/financial-planning/',
  'money/payroll/',
  'money/reimbursements/',
  'money/corporate/',
  'money/crm/',
  'sales-relationships-and-pr/',
  'growth/',
  'roadmaps-and-performance/',
  'foundation/',
];

// Human labels for the six CRM tracks (canonical ids = metrics-state.json keys).
var TRACKS = [
  { track: '01-investors-seed-us', label: 'Investors' },
  { track: '02-leads-craftbot-live', label: 'Product leads' },
  { track: '03-developers-oss', label: 'Developers' },
  { track: '04-creators-commission', label: 'Creators' },
  { track: '05-collaborators-reach', label: 'Strategic' },
  { track: '06-enterprise-direct', label: 'Services' },
];

function repoRoot() {
  return $filepath.join(__hooks, '..', '..', 'data', 'company_os');
}

// Sanitize a caller-supplied repo-relative path. Returns the cleaned relative
// path or null if it escapes the whitelist.
function safeRel(rel) {
  var p = String(rel || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!p || p.indexOf(String.fromCharCode(0)) >= 0) return null;
  var parts = p.split('/');
  for (var i = 0; i < parts.length; i++) {
    if (parts[i] === '..' || parts[i] === '') return null;
  }
  var ok = false;
  for (var j = 0; j < PREFIXES.length; j++) {
    if (p === PREFIXES[j].slice(0, -1) || p.indexOf(PREFIXES[j]) === 0) { ok = true; break; }
  }
  return ok ? p : null;
}

function ext(p) {
  var m = /\.([A-Za-z0-9]+)$/.exec(String(p));
  return m ? m[1].toLowerCase() : '';
}

// ---- frontmatter ------------------------------------------------------------
// Quoted YAML scalars ("…" or '…') are unquoted so a value written by
// yamlScalar() reads back exactly as it was saved.
function yamlUnquote(v) {
  var s = String(v).trim();
  if (s.length >= 2 && s.charAt(0) === '"' && s.charAt(s.length - 1) === '"') {
    try { return JSON.parse(s); } catch (err) { return s.slice(1, -1); }
  }
  if (s.length >= 2 && s.charAt(0) === "'" && s.charAt(s.length - 1) === "'") {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s;
}

// A single-line YAML scalar: plain when unambiguous, otherwise a JSON string
// (valid YAML), so a title like "SOP: refunds" stays a parseable value.
function yamlScalar(v) {
  var s = String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim();
  if (/^[A-Za-z0-9][A-Za-z0-9 _.,:\/()+-]*$/.test(s) && !/:\s|:$/.test(s)) return s;
  return JSON.stringify(s);
}

function parseFrontmatter(text) {
  var fm = {};
  var body = text;
  if (text.indexOf('---') === 0) {
    var end = text.indexOf('\n---', 3);
    if (end > 0) {
      var block = text.slice(3, end);
      body = text.slice(end + 4).replace(/^\r?\n/, '');
      var lines = block.split(/\r?\n/);
      for (var i = 0; i < lines.length; i++) {
        var mm = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(lines[i]);
        if (mm) fm[mm[1]] = yamlUnquote(mm[2]);
      }
    }
  }
  return { frontmatter: fm, body: body };
}

// ---- readers ----------------------------------------------------------------
function readDoc(rel) {
  var p = safeRel(rel);
  if (!p || !DOC_EXTS[ext(p)]) return null;
  var raw;
  try { raw = toString($os.readFile($filepath.join(repoRoot(), p))); }
  catch (err) { return null; }
  var parsed = parseFrontmatter(raw);
  return { path: p, frontmatter: parsed.frontmatter, md: parsed.body };
}

function listDir(rel) {
  var p = safeRel(rel);
  if (p === null) return null;
  var out = [];
  try {
    var entries = $os.readDir($filepath.join(repoRoot(), p));
    for (var i = 0; i < entries.length; i++) {
      var en = entries[i];
      out.push({ name: en.name(), isDir: en.isDir() });
    }
  } catch (err) { return null; }
  out.sort(function (a, b) { return a.name < b.name ? -1 : 1; });
  return out;
}

function readAsset(rel) {
  var p = safeRel(rel);
  if (!p) return null;
  var mime = ASSET_MIME[ext(p)];
  if (!mime) return null;
  try {
    var bytes = $os.readFile($filepath.join(repoRoot(), p));
    return { mime: mime, bytes: bytes };
  } catch (err) { return null; }
}

// ---- Full-repo browser (Knowledge > Repo tab) -------------------------------
// Read/download-only surface over the WHOLE company_os tree, unlike the
// whitelisted doc prefixes above. Blocks traversal and repo internals; the
// money/ subtree is admin-gated at the route layer like readAsset.
var BROWSE_EXCLUDE = { '.git': 1, '__pycache__': 1, 'node_modules': 1, '.venv': 1, '.idea': 1, '.vscode': 1 };

var TEXT_EXTS = {
  md: 1, txt: 1, json: 1, csv: 1, py: 1, js: 1, ts: 1, tsx: 1, jsx: 1, yml: 1, yaml: 1,
  toml: 1, html: 1, css: 1, xml: 1, sh: 1, bat: 1, ps1: 1, sql: 1, ini: 1, cfg: 1, log: 1, drawio: 1,
};

var BROWSE_MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  svg: 'image/svg+xml', webp: 'image/webp', pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

function browseRel(rel) {
  var p = String(rel || '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/+$/, '');
  if (p.indexOf(String.fromCharCode(0)) >= 0) return null;
  if (p === '') return '';
  var parts = p.split('/');
  for (var i = 0; i < parts.length; i++) {
    if (parts[i] === '..' || parts[i] === '' || BROWSE_EXCLUDE[parts[i].toLowerCase()]) return null;
  }
  return p;
}

function browseDir(rel) {
  var p = browseRel(rel);
  if (p === null) return null;
  var out = [];
  try {
    var abs = $filepath.join(repoRoot(), p);
    var entries = $os.readDir(abs);
    for (var i = 0; i < entries.length; i++) {
      var en = entries[i];
      var name = en.name();
      if (BROWSE_EXCLUDE[String(name).toLowerCase()]) continue;
      var item = { name: name, isDir: en.isDir(), size: 0 };
      if (!item.isDir) {
        try { item.size = Number($os.stat($filepath.join(abs, name)).size()); } catch (err) { item.size = 0; }
      }
      out.push(item);
    }
  } catch (err) { return null; }
  out.sort(function (a, b) {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1;
  });
  return out;
}

var RAW_CAP = 300000;

function readRawText(rel) {
  var p = browseRel(rel);
  if (!p || !TEXT_EXTS[ext(p)]) return null;
  var raw;
  try { raw = toString($os.readFile($filepath.join(repoRoot(), p))); }
  catch (err) { return null; }
  var truncated = raw.length > RAW_CAP;
  return {
    path: p, name: p.split('/').pop(), ext: ext(p), size: raw.length,
    truncated: truncated, content: truncated ? raw.slice(0, RAW_CAP) : raw,
  };
}

function readAnyFile(rel) {
  var p = browseRel(rel);
  if (!p) return null;
  try {
    var bytes = $os.readFile($filepath.join(repoRoot(), p));
    return { path: p, name: p.split('/').pop(), mime: BROWSE_MIME[ext(p)] || 'application/octet-stream', bytes: bytes };
  } catch (err) { return null; }
}

// ---- CSV (minimal RFC-4180: quoted fields, embedded commas/quotes) ----------
function parseCsv(text) {
  var rows = [];
  var row = [];
  var cur = '';
  var inQ = false;
  var s = String(text || '');
  for (var i = 0; i < s.length; i++) {
    var c = s[i];
    if (inQ) {
      if (c === '"') {
        if (s[i + 1] === '"') { cur += '"'; i++; } else { inQ = false; }
      } else { cur += c; }
    } else if (c === '"') { inQ = true; }
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; }
    else { cur += c; }
  }
  if (cur !== '' || row.length) { row.push(cur.replace(/\r$/, '')); rows.push(row); }
  return rows.filter(function (r) { return r.length > 1 || (r.length === 1 && r[0] !== ''); });
}

// ---- Metrics (metrics-state.json + metric-observations.csv) -----------------
// ---- Relationships summary (single-workbook model: the contact row owns
// status, next actions and outcomes; per-track trackers were retired) --------
var RESEARCH_STATUSES = { Researching: 1, Verified: 1, Unspecified: 1, Unknown: 1, '': 1 };

function crmSummary(app) {
  var U = require(`${__hooks}/lib_util.js`);
  var today = U.todayStr();
  var soonMs = new Date(today).getTime() + 7 * 86400000;

  var tracks = [];
  var totals = { records: 0, active: 0, overdue: 0, dueSoon: 0 };
  var lastImportAt = '';

  for (var i = 0; i < TRACKS.length; i++) {
    var key = TRACKS[i].track;
    var recs = [];
    try { recs = app.findRecordsByFilter('crm_records', 'track = {:t}', '', 0, 0, { t: key }).filter(Boolean); } catch (err) { recs = []; }

    var statuses = {};
    var active = 0;
    var overdue = 0;
    var dueSoon = 0;
    var dnc = 0;
    for (var r = 0; r < recs.length; r++) {
      var st = U.str(recs[r].get('status')) || 'Unknown';
      statuses[st] = (statuses[st] || 0) + 1;
      // "Live conversation" = any status beyond research, except Declined.
      if (!RESEARCH_STATUSES[st] && st !== 'Declined') active++;
      if (/^yes$/i.test(U.str(recs[r].get('do_not_contact')))) dnc++;
      var nad = U.str(recs[r].get('next_action_date')).slice(0, 10);
      if (nad) {
        if (nad < today) overdue++;
        else if (new Date(nad).getTime() <= soonMs) dueSoon++;
      }
      var ia = U.str(recs[r].get('imported_at'));
      if (ia > lastImportAt) lastImportAt = ia;
    }

    tracks.push({
      track: key,
      label: TRACKS[i].label,
      records: recs.length,
      statuses: statuses,
      active: active,
      overdue: overdue,
      dueSoon: dueSoon,
      doNotContact: dnc,
    });
    totals.records += recs.length;
    totals.active += active;
    totals.overdue += overdue;
    totals.dueSoon += dueSoon;
  }

  return {
    tracks: tracks,
    totals: totals,
    lastImportAt: lastImportAt || null,
    loop: {
      key: 'loop-07',
      name: 'Loop 07 — CRM Follow-Ups',
      cadence: 'Mon full review · Thu overdue check',
      maintainer: 'Codex (agent) · Foong owns external actions',
      rule: 'Every outbound message is founder-approved (Tier 3). Workbooks stay the source of truth.',
      file: 'operations/operating-loops/loop-07-outreach-followups.md',
    },
  };
}

// ---- Workbook write-back (app edit -> Excel file) ---------------------------
// Runs scripts/writeback_company_data.py, which writes the edit into the
// source workbook (tabular files only) and prints one JSON line. The caller
// updates the PB mirror ONLY for fields the script reports as applied.
function writeback(app, payload) {
  var U = require(`${__hooks}/lib_util.js`);
  var appRoot = $filepath.join(__hooks, '..', '..');
  var script = $filepath.join(appRoot, 'scripts', 'writeback_company_data.py');
  var py = U.getSetting(app, 'python_exe', 'python');
  var out = '';
  try {
    var cmd = $os.cmd(py, script, '--app-root', appRoot, '--payload', JSON.stringify(payload));
    out = toString(cmd.output());
  } catch (err) {
    return { ok: false, error: 'write-back runner failed (' + String(err) + '). Set the python_exe app setting if python is not on PATH.' };
  }
  var lines = String(out).trim().split(/\r?\n/);
  for (var i = lines.length - 1; i >= 0; i--) {
    try { return JSON.parse(lines[i]); } catch (err) { /* keep scanning */ }
  }
  return { ok: false, error: 'no JSON result from write-back', raw: String(out).slice(0, 500) };
}

// Run the importer (mirrors workbooks -> PB). ifChanged=true is the cheap
// watcher mode used by the scheduler and the post-sync refresh.
function runImport(app, ifChanged) {
  var U = require(`${__hooks}/lib_util.js`);
  var appRoot = $filepath.join(__hooks, '..', '..');
  var script = $filepath.join(appRoot, 'scripts', 'import_company_data.py');
  var py = U.getSetting(app, 'python_exe', 'python');
  var args = [py, script, '--app-root', appRoot];
  if (ifChanged) args.push('--if-changed');
  var out = '';
  try {
    var cmd = $os.cmd.apply(null, args);
    out = toString(cmd.output());
  } catch (err) {
    return { ok: false, error: 'importer failed to run (' + String(err) + '). Set the python_exe app setting if python is not on PATH.' };
  }
  var lines = String(out).trim().split(/\r?\n/);
  for (var i = lines.length - 1; i >= 0; i--) {
    try { return JSON.parse(lines[i]); } catch (err) { /* keep scanning */ }
  }
  return { ok: false, error: 'no JSON summary in importer output', raw: String(out).slice(0, 500) };
}

// ---- App-authored repo documents (Knowledge > Notes, Knowledge > SOPs) -------
// One writer for every markdown collection the app authors in the repo. A kind
// is a folder plus the frontmatter keys it owns. File format: frontmatter
// (title, <kind fields>, created, updated, author) + markdown body. The file
// name is the slug of the creation title and never changes, so a rename only
// touches frontmatter. README.md / _template.md never match REPO_DOC_NAME, so
// they are neither listed nor writable through the app.
var REPO_DOC_KINDS = {
  note: { dir: 'note', label: 'Note', fields: [] },
  sop: {
    dir: 'operations/sops', label: 'SOP',
    fields: ['category', 'owner', 'status', 'last_reviewed', 'review_cadence_days'],
  },
};
var REPO_DOC_NAME = /^[a-z0-9][a-z0-9-]*\.md$/;

function repoDocKind(kind) {
  return Object.prototype.hasOwnProperty.call(REPO_DOC_KINDS, kind) ? REPO_DOC_KINDS[kind] : null;
}

function oneLine(v, max) {
  return String(v == null ? '' : v).replace(/[\r\n]+/g, ' ').trim().slice(0, max);
}

/** Every document of a kind: frontmatter-derived metadata + a body excerpt. */
function listRepoDocs(kind) {
  var K = repoDocKind(kind);
  if (!K) return null;
  var dirAbs = $filepath.join(repoRoot(), K.dir);
  var entries;
  try { entries = $os.readDir(dirAbs); } catch (err) { return []; }
  var out = [];
  for (var i = 0; i < entries.length; i++) {
    var name = entries[i].name();
    if (entries[i].isDir() || !REPO_DOC_NAME.test(name)) continue;
    var parsed;
    try { parsed = parseFrontmatter(toString($os.readFile($filepath.join(dirAbs, name)))); }
    catch (err) { continue; }
    var fm = parsed.frontmatter;
    var meta = {};
    for (var f = 0; f < K.fields.length; f++) meta[K.fields[f]] = fm[K.fields[f]] || '';
    out.push({
      name: name, file: K.dir + '/' + name, title: fm.title || '', meta: meta,
      createdAt: fm.created || '', updatedAt: fm.updated || fm.created || '', author: fm.author || '',
      excerpt: parsed.body.slice(0, 800),
    });
  }
  out.sort(function (a, b) { return a.updatedAt < b.updatedAt ? 1 : -1; });
  return out;
}

/**
 * Create (no name) or update (name given) one document of `kind`.
 * input = { name?, title, content, meta? }. On update, created/author and any
 * kind field the caller omits are kept from the existing file.
 * Returns { ok:false, status, error } or { ok:true, created, name, file, title,
 * meta, createdAt, updatedAt, author }.
 */
function writeRepoDoc(kind, input, username) {
  var K = repoDocKind(kind);
  if (!K) return { ok: false, status: 400, error: 'Unknown document kind: ' + kind };
  var dirAbs = $filepath.join(repoRoot(), K.dir);
  try { $os.mkdirAll(dirAbs, 0o755); } catch (err) { /* exists */ }

  var title = oneLine(input.title, 200) || 'Untitled';
  var content = String(input.content == null ? '' : input.content).replace(/\r\n/g, '\n').replace(/\s+$/, '');
  var nameIn = String(input.name == null ? '' : input.name).trim();
  var metaIn = input.meta && typeof input.meta === 'object' ? input.meta : {};
  var nowIso = new Date().toISOString().slice(0, 19) + 'Z';
  var name = '';
  var created = nowIso;
  var author = username || 'user';
  var prevFm = {};
  var isCreate = true;

  if (nameIn) {
    if (!REPO_DOC_NAME.test(nameIn)) return { ok: false, status: 400, error: 'Invalid ' + K.label + ' name' };
    var prev;
    try { prev = toString($os.readFile($filepath.join(dirAbs, nameIn))); }
    catch (err) { return { ok: false, status: 404, error: K.label + ' not found: ' + nameIn }; }
    name = nameIn;
    isCreate = false;
    prevFm = parseFrontmatter(prev).frontmatter;
    if (prevFm.created) created = prevFm.created;
    if (prevFm.author) author = prevFm.author;
  } else {
    var slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'untitled';
    name = slug + '.md';
    for (var n = 2; n < 500; n++) {
      var exists = false;
      try { $os.stat($filepath.join(dirAbs, name)); exists = true; } catch (err) { exists = false; }
      if (!exists) break;
      name = slug + '-' + n + '.md';
    }
  }

  var meta = {};
  var lines = ['---', 'title: ' + yamlScalar(title)];
  for (var f = 0; f < K.fields.length; f++) {
    var key = K.fields[f];
    meta[key] = oneLine(metaIn[key] !== undefined ? metaIn[key] : prevFm[key], 200);
    if (meta[key] !== '') lines.push(key + ': ' + yamlScalar(meta[key]));
  }
  lines.push('created: ' + yamlScalar(created), 'updated: ' + yamlScalar(nowIso), 'author: ' + yamlScalar(author), '---');
  var md = lines.join('\n') + '\n\n' + content + (content ? '\n' : '');

  try { $os.writeFile($filepath.join(dirAbs, name), md, 0o644); }
  catch (err) { return { ok: false, status: 500, error: 'Could not write the ' + K.label + ': ' + err }; }
  return {
    ok: true, created: isCreate, name: name, file: K.dir + '/' + name, title: title, meta: meta,
    createdAt: created, updatedAt: nowIso, author: author,
  };
}

function deleteRepoDoc(kind, name) {
  var K = repoDocKind(kind);
  if (!K) return { ok: false, status: 400, error: 'Unknown document kind: ' + kind };
  if (!REPO_DOC_NAME.test(String(name || ''))) return { ok: false, status: 400, error: 'Invalid ' + K.label + ' name' };
  var abs = $filepath.join(repoRoot(), K.dir, name);
  try { $os.stat(abs); } catch (err) { return { ok: false, status: 404, error: K.label + ' not found: ' + name }; }
  try { $os.remove(abs); } catch (err) { return { ok: false, status: 500, error: 'Could not delete the ' + K.label + ': ' + err }; }
  return { ok: true, file: K.dir + '/' + name };
}

// ---- Meeting notes (Operations > Meetings) ------------------------------------
// operations/meetings/<date>-<slug>.md in the repo's own record format
// (operations/meetings/_template.md), not frontmatter:
//
//   # <title>
//
//   Meeting date and timezone: 2026-10-20 (JST)
//   Participants: ...
//   Purpose: ...
//   Source notes / recording: ...
//
//   ## Discussion and evidence ... (the body: every section below)
//
// The property lines are parsed into fields and written back in that order,
// so a note edited in the app reads the same as one written by hand. The file
// name follows the date and title: a save that changes either renames it.
var MEETINGS_DIR = 'operations/meetings';
var MEETING_NAME = /^[a-z0-9][a-z0-9-]*\.md$/;
var MEETING_PROPS = [
  { key: 'date', label: 'Meeting date and timezone' },
  { key: 'participants', label: 'Participants' },
  { key: 'purpose', label: 'Purpose' },
  { key: 'source', label: 'Source notes / recording' },
];
var MEETING_FIELDS = ['title', 'date', 'timezone', 'participants', 'purpose', 'source'];
var MEETING_DEFAULT_TZ = 'JST';

function meetingsDirAbs() {
  return $filepath.join(repoRoot(), MEETINGS_DIR);
}

function meetingMtime(abs) {
  try { return $os.stat(abs).modTime().unixMilli(); } catch (err) { return 0; }
}

/** Markdown in the meeting record format -> { title, date, timezone, participants, purpose, source, body }. */
function parseMeeting(md) {
  var lines = String(md == null ? '' : md).replace(/\r\n/g, '\n').split('\n');
  var out = { title: '', date: '', timezone: '', participants: '', purpose: '', source: '', body: '' };
  var firstSection = lines.length;
  for (var i = 0; i < lines.length; i++) {
    if (/^##\s/.test(lines[i])) { firstSection = i; break; }
  }
  var rest = [];
  for (var j = 0; j < firstSection; j++) {
    var line = lines[j];
    var h1 = /^#\s+(.*)$/.exec(line);
    if (h1 && !out.title) { out.title = h1[1].trim(); continue; }
    var matched = false;
    for (var p = 0; p < MEETING_PROPS.length; p++) {
      var prefix = MEETING_PROPS[p].label + ':';
      if (line.indexOf(prefix) !== 0) continue;
      var value = line.slice(prefix.length).trim();
      if (MEETING_PROPS[p].key === 'date') {
        var d = /(\d{4}-\d{2}-\d{2})/.exec(value);
        var tz = /\(([^)]+)\)/.exec(value);
        out.date = d ? d[1] : '';
        out.timezone = tz ? tz[1].trim() : '';
      } else {
        out[MEETING_PROPS[p].key] = value;
      }
      matched = true;
      break;
    }
    if (!matched) rest.push(line);
  }
  var lead = rest.join('\n').trim();
  var sections = lines.slice(firstSection).join('\n').trim();
  out.body = lead && sections ? lead + '\n\n' + sections : lead || sections;
  return out;
}

function serializeMeeting(m) {
  var lines = ['# ' + m.title, ''];
  for (var p = 0; p < MEETING_PROPS.length; p++) {
    var key = MEETING_PROPS[p].key;
    var value = key === 'date' ? (m.date ? m.date + (m.timezone ? ' (' + m.timezone + ')' : '') : '') : m[key];
    lines.push(MEETING_PROPS[p].label + ':' + (value ? ' ' + value : ''));
  }
  var body = String(m.body || '').replace(/\r\n/g, '\n').replace(/\s+$/, '');
  return lines.join('\n') + '\n' + (body ? '\n' + body + '\n' : '');
}

function meetingRow(name, md, mtime, full) {
  var m = parseMeeting(md);
  var row = {
    name: name, file: MEETINGS_DIR + '/' + name, title: m.title, date: m.date, timezone: m.timezone,
    participants: m.participants, purpose: m.purpose, source: m.source, mtime: mtime,
  };
  if (full) row.body = m.body;
  else row.excerpt = m.body.slice(0, 600);
  return row;
}

/** Every meeting note, newest meeting date first. */
function listMeetings() {
  var dirAbs = meetingsDirAbs();
  var entries;
  try { entries = $os.readDir(dirAbs); } catch (err) { return []; }
  var out = [];
  for (var i = 0; i < entries.length; i++) {
    var name = entries[i].name();
    if (entries[i].isDir() || !MEETING_NAME.test(name)) continue;
    var abs = $filepath.join(dirAbs, name);
    var md;
    try { md = toString($os.readFile(abs)); } catch (err) { continue; }
    out.push(meetingRow(name, md, meetingMtime(abs), false));
  }
  out.sort(function (a, b) {
    var ka = (a.date || a.name.slice(0, 10)) + '\u0000' + a.name;
    var kb = (b.date || b.name.slice(0, 10)) + '\u0000' + b.name;
    return ka < kb ? 1 : ka > kb ? -1 : 0;
  });
  return out;
}

function readMeeting(name) {
  if (!MEETING_NAME.test(String(name || ''))) return { ok: false, status: 400, error: 'Invalid meeting name: ' + name };
  var abs = $filepath.join(meetingsDirAbs(), name);
  var md;
  try { md = toString($os.readFile(abs)); } catch (err) { return { ok: false, status: 404, error: 'Meeting not found: ' + name }; }
  return { ok: true, meeting: meetingRow(name, md, meetingMtime(abs), true) };
}

function meetingSlug(title) {
  return String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'meeting';
}

function fileExists(abs) {
  try { $os.stat(abs); return true; } catch (err) { return false; }
}

/**
 * Create (no name) or update (name given) a meeting note.
 * input = { name?, title?, date?, timezone?, participants?, purpose?, source?, body?, content? }.
 * On update every field left undefined keeps its value from the file. `body`
 * replaces the sections verbatim (the page editor). `content` is the agent
 * form: a "# title" or property lines at its top are read as fields where the
 * caller gave none, so a whole note passed as content keeps its properties.
 * Returns { ok:false, status, error } or { ok:true, created, renamedFrom, meeting }.
 */
function writeMeeting(input) {
  input = input || {};
  var dirAbs = meetingsDirAbs();
  try { $os.mkdirAll(dirAbs, 0o755); } catch (err) { /* exists */ }

  var nameIn = String(input.name == null ? '' : input.name).trim();
  var prev = { title: '', date: '', timezone: '', participants: '', purpose: '', source: '', body: '' };
  if (nameIn) {
    if (!MEETING_NAME.test(nameIn)) return { ok: false, status: 400, error: 'Invalid meeting name: ' + nameIn };
    try { prev = parseMeeting(toString($os.readFile($filepath.join(dirAbs, nameIn)))); }
    catch (err) { return { ok: false, status: 404, error: 'Meeting not found: ' + nameIn }; }
  } else {
    prev.timezone = MEETING_DEFAULT_TZ;
  }

  var fromContent = input.body !== undefined ? { body: String(input.body == null ? '' : input.body) }
    : input.content === undefined ? null : parseMeeting(input.content);
  var m = {};
  for (var f = 0; f < MEETING_FIELDS.length; f++) {
    var key = MEETING_FIELDS[f];
    var v = input[key];
    if (v === undefined && fromContent && fromContent[key]) v = fromContent[key];
    m[key] = v === undefined ? prev[key] : oneLine(v, key === 'title' ? 200 : 1000);
  }
  m.body = fromContent ? fromContent.body : prev.body;
  if (!m.title) m.title = 'Untitled meeting';
  if (m.date && !/^\d{4}-\d{2}-\d{2}$/.test(m.date)) return { ok: false, status: 400, error: 'Date must be YYYY-MM-DD' };
  if (!m.date && !nameIn) m.date = new Date().toISOString().slice(0, 10);
  if (m.date && !m.timezone) m.timezone = MEETING_DEFAULT_TZ;

  // The name follows the date and title. Keep the current name while it still
  // matches (including its -2 style suffix); otherwise take the first free one.
  var namePrefix = m.date || (/^\d{4}-\d{2}-\d{2}/.exec(nameIn) || [new Date().toISOString().slice(0, 10)])[0];
  var base = namePrefix + '-' + meetingSlug(m.title);
  var name = nameIn;
  var stem = nameIn.replace(/\.md$/, '');
  if (!nameIn || (stem !== base && !new RegExp('^' + base + '-\\d+$').test(stem))) {
    name = base + '.md';
    for (var n = 2; n < 500 && fileExists($filepath.join(dirAbs, name)); n++) name = base + '-' + n + '.md';
  }

  var abs = $filepath.join(dirAbs, name);
  try { $os.writeFile(abs, serializeMeeting(m), 0o644); }
  catch (err) { return { ok: false, status: 500, error: 'Could not write the meeting: ' + err }; }
  var renamedFrom = '';
  if (nameIn && name !== nameIn) {
    try { $os.remove($filepath.join(dirAbs, nameIn)); renamedFrom = nameIn; }
    catch (err) { return { ok: false, status: 500, error: 'Saved as ' + name + ' but could not remove ' + nameIn + ': ' + err }; }
  }
  return {
    ok: true, created: !nameIn, renamedFrom: renamedFrom,
    meeting: meetingRow(name, serializeMeeting(m), meetingMtime(abs), true),
  };
}

function deleteMeeting(name) {
  if (!MEETING_NAME.test(String(name || ''))) return { ok: false, status: 400, error: 'Invalid meeting name: ' + name };
  var abs = $filepath.join(meetingsDirAbs(), name);
  if (!fileExists(abs)) return { ok: false, status: 404, error: 'Meeting not found: ' + name };
  try { $os.remove(abs); } catch (err) { return { ok: false, status: 500, error: 'Could not delete the meeting: ' + err }; }
  return { ok: true, file: MEETINGS_DIR + '/' + name };
}

module.exports = {
  TRACKS: TRACKS,
  repoRoot: repoRoot,
  repoDocKind: repoDocKind,
  listRepoDocs: listRepoDocs,
  writeRepoDoc: writeRepoDoc,
  deleteRepoDoc: deleteRepoDoc,
  listMeetings: listMeetings,
  readMeeting: readMeeting,
  writeMeeting: writeMeeting,
  deleteMeeting: deleteMeeting,
  safeRel: safeRel,
  readDoc: readDoc,
  listDir: listDir,
  readAsset: readAsset,
  browseDir: browseDir,
  readRawText: readRawText,
  readAnyFile: readAnyFile,
  parseCsv: parseCsv,
  crmSummary: crmSummary,
  writeback: writeback,
  runImport: runImport,
};
