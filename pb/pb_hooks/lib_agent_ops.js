/// <reference path="../pb_data/types.d.ts" />
/**
 * Agent operations: the /api/ops/* surface declared in operations.json, which
 * CraftBot (and any A2App client) drives with
 *   a2app <app> <module> <op> --param value (a2app <app> --find <op> names the module of an operation)
 *
 * Every op runs the SAME code as the matching UI route: lib_crud.handle for the
 * generic /xapi/<base> CRUD, or a lib_routes_*.js handler for the rest. The
 * handler receives an adapted request event (path values, query and body built
 * from the op's params), so the app's rules (currency conversion, cascades,
 * guards, workbook and markdown write-backs, the activity log) apply exactly as
 * they do for a person using the UI. This layer only:
 *   - types and checks params against operations.json (unknown, missing,
 *     wrong type, not an allowed value -> 400 that names the fix);
 *   - maps flat CLI params onto the route's inputs (comma lists, JSON strings,
 *     *_file / *_path params that read or upload a local file);
 *   - credits the call to the calling agent when it presents the project's
 *     agent token (lib_auth then treats it as an admin agent).
 *
 * operations.json is the declaration, ops.pb.js holds one literal route per op
 * (the validation gate matches them), and IMPL below holds the implementation.
 * Adding an op means touching all three.
 */

// ---- declarations -----------------------------------------------------------

var manifestCache = { mtime: -1, byName: {} };

function declaredOp(name) {
  var file = $filepath.join(__hooks, '..', '..', 'operations.json');
  var mtime = 0;
  try { mtime = $os.stat(file).modTime().unixMilli(); } catch (err) { mtime = 0; }
  if (mtime !== manifestCache.mtime) {
    var byName = {};
    var ops = JSON.parse(toString($os.readFile(file))).operations || [];
    for (var i = 0; i < ops.length; i++) byName[ops[i].name] = ops[i];
    manifestCache = { mtime: mtime, byName: byName };
  }
  return manifestCache.byName[name] || null;
}

function usageOf(decl) {
  var spec = decl.params || {};
  var parts = Object.keys(spec).map(function (k) {
    var p = spec[k];
    var t = p.enum ? p.enum.join('|') : '<' + p.type + '>';
    return p.required ? '--' + k + ' ' + t : '[--' + k + ' ' + t + ']';
  });
  return decl.name + (parts.length ? ' ' + parts.join(' ') : '');
}

// Params that hold a calendar day / month / quarter, in every op of this app.
// Relative words ('tomorrow') are refused rather than stored as text: the
// caller has the real clock and timezone to resolve them.
var DAY_PARAMS = [
  'date', 'due_date', 'event_date', 'occurred_at', 'for_date', 'from', 'to', 'target_date', 'publish_date',
  'interview_date', 'decided_at', 'reported_date', 'next_action_date', 'last_contact', 'last_reviewed',
  'submitted', 'sent_at', 'last_post_at', 'evidence_date',
];
var FORMATS = [
  { keys: DAY_PARAMS, re: /^\d{4}-\d{2}-\d{2}$/, label: 'YYYY-MM-DD' },
  { keys: ['period_month'], re: /^\d{4}-\d{2}$/, label: 'YYYY-MM' },
  { keys: ['quarter'], re: /^\d{4}-Q[1-4]$/, label: 'YYYY-Qn' },
  { keys: ['period'], area: 'objectives', re: /^\d{4}-Q[1-4]$/, label: 'YYYY-Qn' }, // reimbursement period is free text
];

// Coerce the CLI's string values to the declared types and check them.
function typeParams(decl, raw) {
  var spec = decl.params || {};
  var unknown = Object.keys(raw).filter(function (k) { return !Object.prototype.hasOwnProperty.call(spec, k); });
  if (unknown.length) {
    return { error: 'Unknown param ' + unknown.map(function (k) { return '--' + k; }).join(', ') + ' for ' + decl.name + '.' };
  }
  var out = {};
  var keys = Object.keys(spec);
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var p = spec[k];
    var v = raw[k];
    var empty = v === undefined || v === null || v === '';
    if (empty && p.required) return { error: 'Missing required --' + k + (p.description ? ' (' + p.description + ')' : '') };
    if (v === undefined || v === null) continue;
    if (p.type === 'number') {
      if (v === '') continue;
      var num = Number(v);
      if (!isFinite(num)) return { error: '--' + k + ' must be a number, got "' + v + '"' };
      v = num;
    } else if (p.type === 'boolean') {
      if (v === '') continue;
      if (v === true || v === 'true' || v === '1' || v === 1) v = true;
      else if (v === false || v === 'false' || v === '0' || v === 0) v = false;
      else return { error: '--' + k + ' must be true or false, got "' + v + '"' };
    } else {
      v = String(v);
    }
    if (p.enum && p.enum.indexOf(v) < 0) {
      return { error: '--' + k + ' must be one of: ' + p.enum.join(', ') + ' (got "' + v + '")' };
    }
    if (typeof v === 'string' && v !== '') {
      for (var f = 0; f < FORMATS.length; f++) {
        var rule = FORMATS[f];
        if (rule.area && decl.name.indexOf(rule.area + '.') !== 0) continue;
        if (rule.keys.indexOf(k) >= 0 && !rule.re.test(v)) {
          return { error: '--' + k + ' must be ' + rule.label + ' (got "' + v + '"); resolve relative dates yourself' };
        }
      }
    }
    out[k] = v;
  }
  return { params: out };
}

function collectParams(e) {
  var info = e.requestInfo();
  var out = {};
  var q = info.query || {};
  var qk = Object.keys(q);
  for (var i = 0; i < qk.length; i++) out[qk[i]] = q[qk[i]];
  var body = info.body || {};
  var bk = Object.keys(body);
  for (var j = 0; j < bk.length; j++) out[bk[j]] = body[bk[j]];
  return out;
}

function headerOf(e, name) {
  try { return String(e.request.header.get(name) || '').trim(); } catch (err) { return ''; }
}

// The agent id when the caller presented the project's agent token, else ''.
function callingAgent(e) {
  var presented = headerOf(e, 'X-A2App-Token');
  if (!presented) return '';
  var token = '';
  try { token = toString($os.readFile($filepath.join(__hooks, '..', '..', '.agent-token'))).trim(); } catch (err) { token = ''; }
  if (!token || !$security.equal(presented, token)) return '';
  return headerOf(e, 'X-A2App-Agent') || 'agent';
}

// ---- running a UI handler with op params ------------------------------------

/**
 * Run a route handler (fn(e)) on an adapted event and capture its response.
 * req: { method, path, pathValues, query, body }. Returns { status, data }.
 */
function callHandler(e, agent, fn, req) {
  var pv = req.pathValues || {};
  var q = req.query || {};
  var body = req.body || {};
  var out = null;
  var real = e.request;
  var fake = {
    app: e.app,
    a2appAgent: agent,
    request: {
      method: req.method,
      url: {
        path: req.path || '',
        query: function () { return { get: function (k) { return q[k] == null ? '' : String(q[k]); } }; },
      },
      header: real.header,
      host: real.host,
      pathValue: function (k) { return pv[k] == null ? '' : String(pv[k]); },
    },
    requestInfo: function () { return { query: q, body: body, headers: e.requestInfo().headers, auth: null }; },
    json: function (status, data) { out = { status: status, data: data }; return null; },
    blob: function (status, mime, bytes) { out = { status: status, data: { mime: mime, bytes: bytes ? bytes.length : 0 } }; return null; },
  };
  try {
    fn(fake);
  } catch (err) {
    out = { status: Number(err && err.status) || 500, data: { detail: String((err && err.message) || err) } };
  }
  return out || { status: 500, data: { detail: 'The handler returned no response' } };
}

function fail(status, detail) {
  return { status: status, detail: detail, isOpError: true };
}

function R(file) { return require(`${__hooks}/lib_routes_${file}.js`); }
function crudHandle(e) { return require(`${__hooks}/lib_crud.js`).handle(e); }

function pick(p, keys) {
  var out = {};
  for (var i = 0; i < keys.length; i++) if (p[keys[i]] !== undefined) out[keys[i]] = p[keys[i]];
  return out;
}
function omit(p, keys) {
  var out = {};
  var ks = Object.keys(p);
  for (var i = 0; i < ks.length; i++) if (keys.indexOf(ks[i]) < 0) out[ks[i]] = p[ks[i]];
  return out;
}
function limitRows(res, limit) {
  if (limit && res.status < 300 && Array.isArray(res.data)) res.data = res.data.slice(0, limit);
  return res;
}
function csv(v) {
  return String(v || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
}
function parseJsonObject(text, what) {
  var v;
  try { v = JSON.parse(String(text)); } catch (err) { throw fail(400, what + ' is not valid JSON: ' + err); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw fail(400, what + ' must be a JSON object');
  return v;
}

// Read a local UTF-8 file named by an op param (POST ops only: the agent token
// guards those, so only a credentialed local caller can make the app read one).
function readLocalText(path, what) {
  var p = String(path || '');
  if (!$filepath.isAbs(p)) throw fail(400, what + ' must be an absolute path');
  var st;
  try { st = $os.stat(p); } catch (err) { throw fail(404, what + ': file not found: ' + p); }
  if (st.isDir()) throw fail(400, what + ' is a folder, not a file: ' + p);
  if (st.size() > 2 * 1024 * 1024) throw fail(413, what + ' is larger than 2 MB');
  return toString($os.readFile(p));
}

// content XOR content_file (or body/body_file) -> string, or undefined if neither.
function textParam(p, key, fileKey) {
  if (p[key] !== undefined && p[fileKey] !== undefined) throw fail(400, 'Pass --' + key + ' or --' + fileKey + ', not both');
  if (p[fileKey] !== undefined) return readLocalText(p[fileKey], '--' + fileKey);
  return p[key];
}

function upload(c, path) {
  var res = require(`${__hooks}/lib_uploads.js`).storeFromPath(c.e.app, path);
  if (!res.url) throw fail(res.status || 400, res.detail);
  return res;
}

// ---- op families --------------------------------------------------------------

// Generic CRUD over lib_crud (the same config, rules and roles as /xapi/<base>).
function crud(base, listKeys) {
  return {
    list: function (c) {
      var q = pick(c.p, (listKeys || []).concat(['limit']));
      return limitRows(c.call(crudHandle, { method: 'GET', path: '/xapi/' + base, query: q }), c.p.limit);
    },
    get: function (c) { return c.call(crudHandle, { method: 'GET', path: '/xapi/' + base + '/' + c.p.id }); },
    create: function (c, body) { return c.call(crudHandle, { method: 'POST', path: '/xapi/' + base, body: body || omit(c.p, ['id']) }); },
    update: function (c, body) { return c.call(crudHandle, { method: 'PUT', path: '/xapi/' + base + '/' + c.p.id, body: body || omit(c.p, ['id']) }); },
    del: function (c) { return c.call(crudHandle, { method: 'DELETE', path: '/xapi/' + base + '/' + c.p.id }); },
  };
}

// res.list/get/create/update/delete entries for a crud base.
function crudOps(res, base, listKeys) {
  var k = crud(base, listKeys);
  var out = {};
  out[res + '.list'] = k.list;
  out[res + '.get'] = k.get;
  out[res + '.create'] = function (c) { return k.create(c); };
  out[res + '.update'] = function (c) { return k.update(c); };
  out[res + '.delete'] = k.del;
  return out;
}

// Notes and SOPs: markdown files in the company repo (lib_company_docs kinds).
function repoDocOps(res, kind, dir, metaKeys) {
  var docs = R('company_docs');
  function docName(p) {
    var name = String(p.name || '').trim();
    if (name && !/\.md$/.test(name)) name += '.md';
    return name;
  }
  var out = {};
  out[res + '.list'] = function (c) {
    var r = c.call(docs.repoDocsList, { method: 'GET', query: { kind: kind } });
    if (r.status < 300 && Array.isArray(r.data)) {
      r.data = r.data.filter(function (d) {
        return (c.p.category === undefined || String(d.meta.category || '') === c.p.category) &&
          (c.p.status === undefined || String(d.meta.status || 'draft') === c.p.status);
      });
    }
    return limitRows(r, c.p.limit);
  };
  out[res + '.get'] = function (c) {
    return c.call(docs.docGet, { method: 'GET', query: { path: dir + '/' + docName(c.p) } });
  };
  out[res + '.create'] = function (c) {
    var meta = pick(c.p, metaKeys);
    if (kind === 'sop') {
      if (meta.status === undefined) meta.status = 'draft';
      if (meta.review_cadence_days === undefined) meta.review_cadence_days = 90;
    }
    return c.call(docs.repoDocSave, {
      method: 'POST',
      body: { kind: kind, title: c.p.title, content: textParam(c.p, 'content', 'content_file') || '', meta: meta },
    });
  };
  out[res + '.update'] = function (c) {
    var name = docName(c.p);
    var existing = require(`${__hooks}/lib_company_docs.js`).readDoc(dir + '/' + name);
    if (!existing) return { status: 404, data: { detail: kind.toUpperCase() === 'SOP' ? 'SOP not found: ' + name : 'Note not found: ' + name } };
    var text = textParam(c.p, 'content', 'content_file');
    var content = existing.md;
    if (text !== undefined) {
      content = c.p.append ? existing.md.replace(/\s+$/, '') + '\n\n' + text : text;
    } else if (c.p.append) {
      return { status: 400, data: { detail: '--append needs --content or --content_file' } };
    }
    return c.call(docs.repoDocSave, {
      method: 'POST',
      body: {
        kind: kind, name: name, content: content, meta: pick(c.p, metaKeys),
        title: c.p.title !== undefined ? c.p.title : existing.frontmatter.title,
      },
    });
  };
  out[res + '.delete'] = function (c) {
    return c.call(docs.repoDocDelete, { method: 'DELETE', query: { kind: kind, name: docName(c.p) } });
  };
  return out;
}

// Board records that carry an attachments list: op type -> crud base + collection.
var ATTACH_TARGETS = {
  todo: ['ops-tasks', 'ops_tasks'], sprint: ['sprint-items', 'sprint_items'], candidates: ['candidates', 'candidates'],
  experiments: ['experiments', 'experiments'], cycles: ['dev-cycles', 'dev_cycles'], 'cycle-items': ['cycle-items', 'cycle_items'],
};

// A json field of a stored record as plain JS. Read from the record, not from
// a handler's serialized output: there a json field is PocketBase's raw JSON
// bytes (only Go's encoder turns them back into JSON), which reads as an array
// of numbers here. Throws a 404 op error when the record does not exist.
function jsonField(app, coll, id, field, label) {
  var rec;
  try { rec = app.findRecordById(coll, String(id)); } catch (err) { throw fail(404, label + ' not found: ' + id); }
  var v = rec.get(field);
  if (v === null || v === undefined || v === '') return null;
  try { return JSON.parse(toString(v)); } catch (err) { return v; }
}

function calendarRow(r) {
  return {
    id: r.id, title: String(r.get('title') || ''), eventDate: String(r.get('event_date') || ''),
    description: String(r.get('description') || ''), eventType: String(r.get('event_type') || ''),
    owner: String(r.get('owner') || ''),
  };
}
function checkDay(v, what) {
  if (v !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw fail(400, what + ' must be YYYY-MM-DD');
}

function findBy(app, coll, field, value, label) {
  try { return app.findFirstRecordByFilter(coll, field + ' = {:v}', { v: String(value) }); }
  catch (err) { throw fail(404, label + ' not found: ' + value); }
}

// ---- implementations ----------------------------------------------------------

function buildImpl() {
  var I = {};
  function add(map) { var ks = Object.keys(map); for (var i = 0; i < ks.length; i++) I[ks[i]] = map[ks[i]]; }
  function route(file, fnName, build) {
    return function (c) {
      var req = build ? build(c) : {};
      return c.call(R(file)[fnName], req);
    };
  }
  var idPath = function (c) { return { pathValues: { id: c.p.id }, body: omit(c.p, ['id']) }; };

  // Mission
  I['mission.overview'] = route('mission_ext', 'overview');
  I['mission.visitors'] = route('ops', 'visitors');
  add(crudOps('priorities', 'priorities'));
  var ann = crud('announcements');
  I['announcements.list'] = ann.list;
  I['announcements.set'] = function (c) {
    checkDay(c.p.for_date, '--for_date');
    return ann.create(c, {
      for_date: c.p.for_date || new Date().toISOString().slice(0, 10),
      content: c.p.content, author: c.p.author !== undefined ? c.p.author : c.agent,
    });
  };
  I['announcements.delete'] = ann.del;
  I['calendar.list'] = function (c) {
    checkDay(c.p.from, '--from');
    checkDay(c.p.to, '--to');
    var parts = [];
    var params = {};
    if (c.p.from) { parts.push('event_date >= {:from}'); params.from = c.p.from; }
    if (c.p.to) { parts.push('event_date <= {:to}'); params.to = c.p.to; }
    var rows = c.e.app.findRecordsByFilter('calendar_events', parts.join(' && '), 'event_date', c.p.limit || 0, 0, params).filter(Boolean);
    return { status: 200, data: rows.map(calendarRow) };
  };
  var CAL_FIELDS = ['title', 'event_date', 'description', 'owner'];
  I['calendar.create'] = function (c) {
    checkDay(c.p.event_date, '--event_date');
    var rec = new Record(c.e.app.findCollectionByNameOrId('calendar_events'));
    var f = pick(c.p, CAL_FIELDS);
    for (var k in f) rec.set(k, f[k]);
    rec.set('event_type', 'custom');
    c.e.app.save(rec);
    return { status: 200, data: calendarRow(rec) };
  };
  I['calendar.update'] = function (c) {
    checkDay(c.p.event_date, '--event_date');
    var rec;
    try { rec = c.e.app.findRecordById('calendar_events', c.p.id); } catch (err) { return { status: 404, data: { detail: 'Event not found' } }; }
    var f = pick(c.p, CAL_FIELDS);
    for (var k in f) rec.set(k, f[k]);
    c.e.app.save(rec);
    return { status: 200, data: calendarRow(rec) };
  };
  I['calendar.delete'] = function (c) {
    var rec;
    try { rec = c.e.app.findRecordById('calendar_events', c.p.id); } catch (err) { return { status: 404, data: { detail: 'Event not found' } }; }
    c.e.app.delete(rec);
    return { status: 200, data: { status: 'deleted' } };
  };

  // Strategy
  add(crudOps('objectives', 'objectives'));
  add(crudOps('key-results', 'key-results', ['objective_id']));
  var roadmap = crud('roadmap', ['product_id']);
  var roadmapBody = function (c) {
    var b = omit(c.p, ['id']);
    if (b.prerequisite_ids !== undefined) b.prerequisite_ids = csv(b.prerequisite_ids);
    return b;
  };
  I['roadmap.list'] = roadmap.list;
  I['roadmap.get'] = roadmap.get;
  I['roadmap.create'] = function (c) { return roadmap.create(c, roadmapBody(c)); };
  I['roadmap.update'] = function (c) { return roadmap.update(c, roadmapBody(c)); };
  I['roadmap.delete'] = roadmap.del;
  add(crudOps('diagrams', 'diagrams'));

  // People
  var team = crud('team-members');
  I['team.list'] = team.list;
  I['team.get'] = team.get;
  I['team.create'] = function (c) { return team.create(c); };
  I['team.update'] = function (c) {
    var b = omit(c.p, ['id', 'page_file', 'avatar_path']);
    var page = textParam(c.p, 'page', 'page_file');
    if (page !== undefined) b.page = page;
    if (c.p.avatar_path !== undefined) {
      if (c.p.avatar !== undefined) return { status: 400, data: { detail: 'Pass --avatar or --avatar_path, not both' } };
      b.avatar = upload(c, c.p.avatar_path).url;
    }
    return c.call(R('people_ext').teamMemberUpdate, { method: 'PUT', pathValues: { id: c.p.id }, body: b });
  };
  I['team.delete'] = team.del;
  add(crudOps('candidates', 'candidates'));

  // Product
  add(crudOps('products', 'products'));
  add(crudOps('sprint', 'sprint-items', ['product_id']));
  add(crudOps('experiments', 'experiments', ['product_id']));
  add(crudOps('cycles', 'dev-cycles', ['product_id']));
  I['cycles.check'] = function (c) {
    var cyc = crud('dev-cycles');
    var list = jsonField(c.e.app, 'dev_cycles', c.p.id, 'release_checklist', 'Development cycle') || [];
    var hit = false;
    var next = list.map(function (s) {
      if (s.id === c.p.step || s.title === c.p.step) { hit = true; return Object.assign({}, s, { done: c.p.done }); }
      return s;
    });
    if (!hit) {
      return { status: 404, data: { detail: 'No checklist step "' + c.p.step + '". Steps: ' + list.map(function (s) { return s.id + ' ' + s.title; }).join('; ') } };
    }
    return cyc.update(c, { release_checklist: next });
  };
  add(crudOps('cycle-items', 'cycle-items', ['cycle_id']));
  I['cycle-items.list'] = function (c) {
    var r = crud('cycle-items', ['cycle_id']).list({ p: omit(c.p, ['assignee', 'limit']), call: c.call });
    if (r.status < 300 && Array.isArray(r.data) && c.p.assignee !== undefined) {
      r.data = r.data.filter(function (x) { return String(x.assignee || '') === c.p.assignee; });
    }
    return limitRows(r, c.p.limit);
  };
  var gh = function (fnName) {
    return route('product_ext', fnName, function (c) {
      return { pathValues: { id: c.p.product_id, number: c.p.number }, body: pick(c.p, ['state']) };
    });
  };
  I['github.overview'] = gh('githubOverview');
  I['github.issues'] = gh('githubIssues');
  I['github.pulls'] = gh('githubPulls');
  I['github.issue-state'] = gh('githubIssueState');

  // Growth
  var content = crud('content');
  var contentBody = function (c) {
    var b = omit(c.p, ['id', 'body_file']);
    var text = textParam(c.p, 'body', 'body_file');
    if (text !== undefined) b.body = text;
    return b;
  };
  I['content.list'] = content.list;
  I['content.get'] = content.get;
  I['content.create'] = function (c) { return content.create(c, contentBody(c)); };
  I['content.update'] = function (c) { return content.update(c, contentBody(c)); };
  I['content.delete'] = content.del;
  I['content.repurpose'] = function (c) {
    var channels = csv(c.p.channels);
    var allowed = ['blog', 'x', 'linkedin', 'youtube', 'newsletter', 'other'];
    var bad = channels.filter(function (ch) { return allowed.indexOf(ch) < 0; });
    if (bad.length) return { status: 400, data: { detail: 'Unknown channel(s): ' + bad.join(', ') + '. Allowed: ' + allowed.join(', ') } };
    return c.call(R('growth_ext').contentRepurpose, { method: 'POST', pathValues: { id: c.p.id }, body: { channels: channels } });
  };
  I['research.list'] = route('research', 'topicsList');
  I['research.create'] = route('research', 'topicCreate', function (c) { return { body: c.p }; });
  I['research.update'] = route('research', 'topicUpdate', idPath);
  I['research.delete'] = route('research', 'topicDelete', idPath);
  I['research.run'] = route('research', 'topicRun', idPath);
  I['research.runs'] = route('research', 'topicRuns', idPath);
  I['research.report'] = route('research', 'runGet', function (c) { return { pathValues: { id: c.p.run_id } }; });
  I['research.promote'] = route('research', 'runPromote', function (c) {
    return { pathValues: { id: c.p.run_id }, body: pick(c.p, ['title', 'channel']) };
  });
  I['sns.list'] = route('sns_ext', 'accountsList');
  I['sns.update'] = function (c) {
    var rec = findBy(c.e.app, 'sns_accounts', 'platform', c.p.platform, 'SNS account');
    var b = pick(c.p, ['handle', 'url', 'notes', 'followers', 'posts', 'views']);
    if (c.p.last_post_at !== undefined) b.lastPostAt = c.p.last_post_at;
    if (c.p.last_post_title !== undefined) b.lastPostTitle = c.p.last_post_title;
    if (c.p.last_post_url !== undefined) b.lastPostUrl = c.p.last_post_url;
    return c.call(R('sns_ext').accountUpdate, { method: 'PUT', pathValues: { id: rec.id }, body: b });
  };
  I['sns.sync'] = route('sns_ext', 'sync');

  // Operations
  add(crudOps('todo', 'ops-tasks', ['status']));
  add(crudOps('compliance', 'compliance-items'));
  var support = crud('support-cases');
  I['support.list'] = support.list;
  I['support.get'] = support.get;
  I['support.create'] = route('crm_write', 'supportCaseCreate', function (c) { return { body: c.p }; });
  I['support.update'] = route('crm_write', 'supportCaseUpdate', idPath);
  I['support.delete'] = route('crm_write', 'supportCaseDelete', idPath);
  I['dataroom.list'] = route('ops_ext', 'dataRoomList');
  I['dataroom.sync'] = route('ops_ext', 'dataRoomSync');
  I['metrics.dashboard'] = route('metrics', 'dashboardGet', function (c) { return { query: pick(c.p, ['days']) }; });
  I['metrics.refresh'] = route('metrics', 'refreshPost', function (c) { return { method: 'POST', query: pick(c.p, ['days']) }; });
  // Meetings: operations/meetings/*.md in the repo's meeting record format.
  var MEETING_KEYS = ['title', 'date', 'timezone', 'participants', 'purpose', 'source'];
  function meetingName(p) {
    var name = String(p.name || '').trim();
    if (name && !/\.md$/.test(name)) name += '.md';
    return name;
  }
  I['meetings.list'] = function (c) {
    var r = c.call(R('company_docs').meetingsList, { method: 'GET' });
    if (r.status < 300 && Array.isArray(r.data) && c.p.search !== undefined) {
      var q = String(c.p.search).toLowerCase();
      r.data = r.data.filter(function (m) {
        return [m.title, m.participants, m.purpose, m.excerpt].join(' ').toLowerCase().indexOf(q) >= 0;
      });
    }
    return limitRows(r, c.p.limit);
  };
  I['meetings.get'] = function (c) {
    return c.call(R('company_docs').meetingGet, { method: 'GET', query: { name: meetingName(c.p) } });
  };
  I['meetings.create'] = function (c) {
    var b = pick(c.p, MEETING_KEYS);
    b.content = textParam(c.p, 'content', 'content_file') || '';
    return c.call(R('company_docs').meetingSave, { method: 'POST', body: b });
  };
  I['meetings.update'] = function (c) {
    var name = meetingName(c.p);
    var b = pick(c.p, MEETING_KEYS);
    b.name = name;
    var text = textParam(c.p, 'content', 'content_file');
    if (c.p.append) {
      if (text === undefined) return { status: 400, data: { detail: '--append needs --content or --content_file' } };
      var cur = c.call(R('company_docs').meetingGet, { method: 'GET', query: { name: name } });
      if (cur.status >= 300) return cur;
      b.body = String(cur.data.body || '').replace(/\s+$/, '') + '\n\n' + text;
    } else if (text !== undefined) {
      b.content = text;
    }
    return c.call(R('company_docs').meetingSave, { method: 'POST', body: b });
  };
  I['meetings.delete'] = function (c) {
    return c.call(R('company_docs').meetingDelete, { method: 'DELETE', query: { name: meetingName(c.p) } });
  };

  // Money
  var cash = crud('cash-flow', ['kind']);
  I['cashflow.list'] = cash.list;
  I['cashflow.get'] = cash.get;
  I['cashflow.summary'] = route('money_ext', 'cashFlowSummary', function (c) { return { query: pick(c.p, ['currency']) }; });
  I['cashflow.create'] = function (c) { return cash.create(c); };
  I['cashflow.update'] = function (c) { return cash.update(c); };
  I['cashflow.delete'] = cash.del;
  I['revenue.list'] = crud('revenues').list;
  I['revenue.sync'] = route('money_ext', 'revenueSync');
  add(crudOps('accounts', 'accounts'));
  add(crudOps('llm-costs', 'llm-costs'));
  add(crudOps('invoices', 'invoices'));
  add(crudOps('investor-updates', 'investor-updates'));
  I['reimbursements.list'] = function (c) {
    var r = crud('reimbursements').list({ p: {}, call: c.call });
    if (r.status < 300 && Array.isArray(r.data) && c.p.status !== undefined) {
      r.data = r.data.filter(function (x) { return String(x.status || '') === c.p.status; });
    }
    return limitRows(r, c.p.limit);
  };
  I['reimbursements.submit'] = function (c) {
    var paths = csv(c.p.receipt_paths);
    if (paths.length > 5) return { status: 400, data: { detail: 'At most 5 receipts per claim' } };
    var receipts = paths.map(function (p) { return upload(c, p); });
    var b = omit(c.p, ['receipt_paths']);
    b.receipts = receipts;
    return c.call(R('reimb_ext').reimbursementSubmit, { method: 'POST', body: b });
  };
  I['reimbursements.decide'] = route('reimb_ext', 'reimbursementDecide', idPath);
  I['reimbursements.delete'] = route('reimb_ext', 'reimbursementDelete', idPath);
  I['captable.list'] = crud('cap-table').list;
  I['payroll.list'] = crud('payroll').list;
  I['plan.list'] = crud('financial-plan').list;

  // Relationships
  var crm = crud('crm-records', ['track']);
  I['crm.list'] = crm.list;
  I['crm.get'] = crm.get;
  I['crm.create'] = route('crm_write', 'crmRecordCreate', function (c) { return { body: c.p }; });
  I['crm.update'] = route('crm_write', 'crmRecordUpdate', idPath);
  I['crm.pipeline'] = route('company_docs', 'crmPipeline');
  I['crm.import'] = route('company_docs', 'crmImport');

  // Knowledge
  add(repoDocOps('notes', 'note', 'note', []));
  add(repoDocOps('sops', 'sop', 'operations/sops', ['category', 'owner', 'status', 'last_reviewed', 'review_cadence_days']));
  I['repo.list'] = function (c) {
    var r = c.call(R('company_docs').treeGet, { method: 'GET', query: { dir: c.p.dir || '' } });
    if (r.status < 300 && r.data && Array.isArray(r.data.entries)) {
      var root = require(`${__hooks}/lib_company_docs.js`).repoRoot();
      r.data.entries = r.data.entries.map(function (en) {
        var rel = (r.data.dir ? r.data.dir + '/' : '') + en.name;
        return Object.assign({}, en, { path: rel, localPath: $filepath.join(root, rel) });
      });
    }
    return r;
  };
  I['repo.read'] = route('company_docs', 'rawGet', function (c) { return { query: { path: c.p.path } }; });
  var digests = crud('digests');
  I['digests.list'] = digests.list;
  I['digests.get'] = digests.get;
  I['digests.delete'] = digests.del;
  I['digests.generate'] = route('knowledge_ext', 'digestGenerate', function (c) { return { body: pick(c.p, ['for_date']) }; });
  var qa = crud('qa');
  I['qa.list'] = qa.list;
  I['qa.get'] = qa.get;
  I['qa.delete'] = qa.del;
  I['qa.ask'] = route('knowledge_ext', 'qaAsk', function (c) { return { body: { question: c.p.question } }; });
  I['company-os.status'] = route('ops', 'companyOsStatus');
  I['company-os.sync'] = route('ops', 'companyOsSync');

  // Workflows + operating loops
  add(crudOps('workflows', 'workflows'));
  I['workflows.trigger'] = function (c) {
    var id = c.p.id;
    if (!id && !c.p.key) return { status: 400, data: { detail: 'Pass --key or --id' } };
    if (!id) id = findBy(c.e.app, 'workflows', 'key', c.p.key, 'Workflow').id;
    var inputText = textParam(c.p, 'input_json', 'input_file');
    var input = inputText !== undefined ? parseJsonObject(inputText, 'The input payload') : {};
    return c.call(R('workflows_ext').workflowTrigger, { method: 'POST', pathValues: { id: id }, body: { input_payload: input } });
  };
  var runs = crud('workflow-runs', ['status', 'workflow_key']);
  I['workflow-runs.list'] = runs.list;
  I['workflow-runs.get'] = runs.get;
  I['workflow-runs.update'] = function (c) {
    var b = omit(c.p, ['id', 'output_json', 'output_file']);
    var outputText = textParam(c.p, 'output_json', 'output_file');
    if (outputText !== undefined) b.output_payload = parseJsonObject(outputText, 'The output payload');
    if (b.status === 'success' || b.status === 'error') b.finished_at = new Date().toISOString().replace('Z', '').replace(/\.\d+/, '');
    return runs.update(c, b);
  };
  I['workflow-runs.delete'] = runs.del;
  var loops = crud('loops');
  I['loops.list'] = loops.list;
  I['loops.get'] = function (c) {
    var rec = findBy(c.e.app, 'loops', 'loop_key', c.p.key, 'Loop');
    return loops.get({ p: { id: rec.id }, call: c.call });
  };
  I['loops.start'] = route('loops_ext', 'loopStart', function (c) { return { pathValues: { key: c.p.key }, body: pick(c.p, ['scope']) }; });
  var specOf = function (c) {
    var text = textParam(c.p, 'spec_json', 'spec_file');
    if (text === undefined) throw fail(400, 'Pass --spec_json or --spec_file');
    return parseJsonObject(text, 'The loop spec');
  };
  I['loops.create'] = function (c) { return c.call(R('loops_ext').loopCreate, { method: 'POST', body: { spec: specOf(c) } }); };
  I['loops.edit'] = function (c) {
    return c.call(R('loops_ext').loopSpecEdit, { method: 'PUT', pathValues: { key: c.p.key }, body: { spec: specOf(c) } });
  };
  var loopRuns = crud('loop-runs', ['status', 'loop_key']);
  I['loop-runs.list'] = loopRuns.list;
  I['loop-runs.get'] = loopRuns.get;
  I['loop-runs.advance'] = route('loops_ext', 'runAdvance', function (c) { return { pathValues: { id: c.p.id } }; });
  I['loop-runs.approve'] = function (c) {
    var decisions = {};
    if (c.p.all !== undefined) {
      (jsonField(c.e.app, 'loop_runs', c.p.id, 'approvals', 'Loop run') || []).forEach(function (a) {
        if (!a.decision || a.decision === 'pending') decisions[a.id] = c.p.all;
      });
    }
    csv(c.p.approve).forEach(function (id) { decisions[id] = 'approved'; });
    csv(c.p.reject).forEach(function (id) { decisions[id] = 'rejected'; });
    var list = Object.keys(decisions).map(function (id) { return { id: id, decision: decisions[id] }; });
    if (!list.length) return { status: 400, data: { detail: 'Pass --approve, --reject or --all' } };
    return c.call(R('loops_ext').runApprove, { method: 'POST', pathValues: { id: c.p.id }, body: { decisions: list } });
  };
  I['loop-runs.cancel'] = route('loops_ext', 'runCancel', function (c) { return { pathValues: { id: c.p.id } }; });
  I['loop-runs.delete'] = loopRuns.del;

  // Activity, settings, infra
  var activity = crud('activity', ['kind', 'actor', 'status']);
  I['activity.list'] = activity.list;
  I['activity.log'] = function (c) {
    return activity.create(c, {
      actor: c.agent || 'agent', kind: c.p.kind || 'agent.note', target: c.p.target || '',
      summary: c.p.summary, status: c.p.status || 'info',
    });
  };
  I['activity.delete'] = activity.del;
  var settings = crud('settings');
  I['settings.list'] = settings.list;
  I['settings.set'] = function (c) { return settings.create(c); };
  I['settings.delete'] = settings.del;
  var jobs = crud('sync-jobs');
  I['sync-jobs.list'] = jobs.list;
  I['sync-jobs.update'] = function (c) { return jobs.update(c); };
  I['github-stars.sync'] = route('ops', 'githubStarsSync');
  I['integrations.status'] = function (c) {
    var Ig = require(`${__hooks}/lib_integrations.js`);
    return {
      status: 200,
      data: {
        bridgeAvailable: Ig.isAvailable(),
        integrations: Ig.available().map(function (x) { return { integrationId: x.id, connected: !!x.connected }; }),
      },
    };
  };
  I['uploads.add'] = function (c) {
    var res = upload(c, c.p.path);
    res.markdown = (res.kind === 'image' ? '!' : '') + '[' + res.name + '](' + res.url + ')';
    return { status: 200, data: res };
  };
  I['attachments.add'] = function (c) {
    if ((c.p.path === undefined) === (c.p.url === undefined)) return { status: 400, data: { detail: 'Pass exactly one of --path or --url' } };
    var target = ATTACH_TARGETS[c.p.type];
    var k = crud(target[0]);
    var current = jsonField(c.e.app, target[1], c.p.id, 'attachments', 'Record') || [];
    var att;
    if (c.p.path !== undefined) {
      att = upload(c, c.p.path);
      if (c.p.name) att.name = c.p.name;
    } else {
      if (!/^https?:\/\//i.test(c.p.url)) return { status: 400, data: { detail: '--url must be a full http(s) URL' } };
      att = {
        name: c.p.name || decodeURIComponent(c.p.url.split('/').pop().split('?')[0] || c.p.url),
        url: c.p.url,
        kind: /\.(png|jpe?g|gif|webp|svg)(\?|#|$)/i.test(c.p.url) ? 'image' : 'file',
      };
    }
    return k.update(c, { attachments: current.concat([att]) });
  };
  I['attachments.remove'] = function (c) {
    var target = ATTACH_TARGETS[c.p.type];
    var k = crud(target[0]);
    var before = jsonField(c.e.app, target[1], c.p.id, 'attachments', 'Record') || [];
    var after = before.filter(function (a) { return a.url !== c.p.url; });
    if (after.length === before.length) return { status: 404, data: { detail: 'No attachment with that url on this record' } };
    return k.update(c, { attachments: after });
  };
  return I;
}

var IMPL = buildImpl();

// ---- entry point (every /api/ops/* route) --------------------------------------

function run(e) {
  var path = String((e.request.url && e.request.url.path) || '');
  var name = path.replace(/^\/api\/ops\//, '').split('/').join('.');
  var decl = declaredOp(name);
  if (!decl) return e.json(404, { detail: 'Unknown operation: ' + name });
  var impl = IMPL[name];
  if (!impl) return e.json(501, { detail: name + ' is declared in operations.json but not implemented in lib_agent_ops.js' });

  var typed = typeParams(decl, collectParams(e));
  if (typed.error) return e.json(400, { detail: typed.error, usage: usageOf(decl) });

  var agent = callingAgent(e);
  var ctx = {
    e: e,
    p: typed.params,
    agent: agent,
    call: function (fn, req) { return callHandler(e, agent, fn, req); },
  };
  var res;
  try {
    res = impl(ctx);
  } catch (err) {
    if (err && err.isOpError) res = { status: err.status, data: { detail: err.detail } };
    else res = { status: Number(err && err.status) || 500, data: { detail: String((err && err.message) || err) } };
  }
  return e.json(res.status, res.data);
}

module.exports = { run: run, typeParams: typeParams, usageOf: usageOf };
