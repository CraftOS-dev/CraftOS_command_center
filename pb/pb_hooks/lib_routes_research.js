/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for research.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// GET /xapi/research/topics
function topicsList(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const R = require(`${__hooks}/lib_research.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  try {
    const rows = e.app.findRecordsByFilter('research_topics', "id != ''", 'created', 0, 0, {}).filter(Boolean);
    return e.json(200, rows.map((t) => R.topicDict(e.app, t)));
  } catch (err) {
    return e.json(200, []);
  }
}

// POST /xapi/research/topics
function topicCreate(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const R = require(`${__hooks}/lib_research.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const b = U.safeBody(e);
  const name = U.str(b.name).trim();
  if (!name) return e.json(400, { detail: 'Topic name is required' });
  try {
    const rec = new Record(e.app.findCollectionByNameOrId('research_topics'));
    rec.set('name', name);
    rec.set('keywords', U.str(b.keywords).trim());
    rec.set('notes', U.str(b.notes));
    e.app.save(rec);
    U.activity(e.app, {
      actor: U.str(a.user.get('username')), kind: 'research.topic_created',
      target: 'research_topic:' + rec.id, summary: "Research pipeline '" + name + "' created", status: 'success',
    });
    return e.json(200, R.topicDict(e.app, rec));
  } catch (err) {
    return e.json(400, { detail: 'Could not create topic: ' + String(err) });
  }
}

// PUT /xapi/research/topics/{id}
function topicUpdate(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const R = require(`${__hooks}/lib_research.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const id = e.request.pathValue('id');
  let rec;
  try { rec = e.app.findRecordById('research_topics', id); } catch (err) { return e.json(404, { detail: 'Topic not found' }); }
  const b = U.safeBody(e);
  if (b.name !== undefined && b.name !== null) rec.set('name', U.str(b.name));
  if (b.keywords !== undefined && b.keywords !== null) rec.set('keywords', U.str(b.keywords));
  if (b.notes !== undefined && b.notes !== null) rec.set('notes', U.str(b.notes));
  e.app.save(rec);
  return e.json(200, R.topicDict(e.app, rec));
}

// DELETE /xapi/research/topics/{id}
function topicDelete(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const id = e.request.pathValue('id');
  let rec;
  try { rec = e.app.findRecordById('research_topics', id); } catch (err) { return e.json(200, { status: 'not_found' }); }
  const name = U.str(rec.get('name'));
  try {
    const runs = e.app.findRecordsByFilter('research_runs', 'topic_id = {:t}', '', 0, 0, { t: id }).filter(Boolean);
    for (const run of runs) e.app.delete(run);
    e.app.delete(rec);
    U.activity(e.app, {
      actor: U.str(a.user.get('username')), kind: 'research.topic_deleted',
      target: 'research_topic:' + id, summary: "Research pipeline '" + name + "' deleted (with its reports)", status: 'warning',
    });
  } catch (err) {
    return e.json(400, { detail: 'Could not delete topic: ' + String(err) });
  }
  return e.json(200, { status: 'deleted', id: id });
}

// POST /xapi/research/topics/{id}/run
function topicRun(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const R = require(`${__hooks}/lib_research.js`);
  const a = A.auth(e, 'operator');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const id = e.request.pathValue('id');
  let topic;
  try { topic = e.app.findRecordById('research_topics', id); } catch (err) { return e.json(404, { detail: 'Topic not found' }); }

  // One run at a time per topic; a run stuck "running" >15 min is stale
  // (backend restarted mid-run) and gets swept aside.
  const active = U.firstOrNull(e.app, 'research_runs', 'topic_id = {:t} && status = "running"', { t: id });
  if (active) {
    const created = U.iso(active.get('created'));
    const ageSec = created ? (Date.now() - Date.parse(created + 'Z')) / 1000 : 0;
    if (created && ageSec < 900) {
      return e.json(409, { detail: 'A research run is already in progress for this topic' });
    }
    active.set('status', 'failed');
    active.set('error', 'Interrupted (backend restarted mid-run)');
    active.set('stage', 'done');
    active.set('finished_at', U.nowIso());
    e.app.save(active);
  }

  const run = new Record(e.app.findCollectionByNameOrId('research_runs'));
  run.set('topic_id', id);
  run.set('status', 'running');
  run.set('stage', 'planning');
  e.app.save(run);

  // Run the pipeline synchronously (a few seconds — acceptable for a loopback
  // tool). executeRun never throws and marks the run failed on any error.
  R.executeRun(e.app, run.id, U.str(a.user.get('username')));

  let fresh;
  try { fresh = e.app.findRecordById('research_runs', run.id); } catch (err) { fresh = run; }
  return e.json(200, U.serialize(e.app, 'research_runs', fresh));
}

// GET /xapi/research/topics/{id}/runs
function topicRuns(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const id = e.request.pathValue('id');
  try {
    const runs = e.app.findRecordsByFilter('research_runs', 'topic_id = {:t}', '-created', 20, 0, { t: id }).filter(Boolean);
    return e.json(200, runs.map((r) => U.serialize(e.app, 'research_runs', r)));
  } catch (err) {
    return e.json(200, []);
  }
}

// GET /xapi/research/runs/{id}
function runGet(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const id = e.request.pathValue('id');
  let rec;
  try { rec = e.app.findRecordById('research_runs', id); } catch (err) { return e.json(404, { detail: 'Run not found' }); }
  return e.json(200, U.serialize(e.app, 'research_runs', rec));
}

// POST /xapi/research/runs/{id}/promote
function runPromote(e) {
  const A = require(`${__hooks}/lib_auth.js`);
  const U = require(`${__hooks}/lib_util.js`);
  const a = A.auth(e, 'editor');
  if (!a.ok) return e.json(a.code, { detail: a.msg });
  const id = e.request.pathValue('id');
  let run;
  try { run = e.app.findRecordById('research_runs', id); } catch (err) { return e.json(404, { detail: 'Run not found' }); }
  if (U.str(run.get('status')) !== 'done') return e.json(400, { detail: 'Only finished runs can be promoted' });

  let topicName = 'research';
  try { topicName = U.str(e.app.findRecordById('research_topics', U.str(run.get('topic_id'))).get('name')) || 'research'; } catch (err) { /* topic gone */ }

  const b = U.safeBody(e);
  const when = (U.iso(run.get('finished_at')) || U.iso(run.get('created')) || U.nowIso()).slice(0, 10);
  const item = U.create(e.app, 'content_items', {}, {
    title: U.str(b.title).trim() || ('Content from research: ' + topicName),
    channel: U.str(b.channel) || 'blog',
    status: 'idea',
    owner: U.str(a.user.get('username')),
    summary: "Seeded from the '" + topicName + "' research run of " + when,
    body: U.str(run.get('report_md')),
    source: 'research',
  });
  U.activity(e.app, {
    actor: U.str(a.user.get('username')), kind: 'research.promoted',
    target: 'research_run:' + run.id, summary: "Promoted research on '" + topicName + "' into a content idea", status: 'success',
  });
  return e.json(200, item);
}

module.exports = { topicsList, topicCreate, topicUpdate, topicDelete, topicRun, topicRuns, runGet, runPromote };
