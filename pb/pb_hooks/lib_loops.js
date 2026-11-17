/// <reference path="../pb_data/types.d.ts" />
/**
 * Operating-loop runner, executes a loop (mirrored from the company_os
 * operating-loops md files) one STEP per call, so runs are observable live
 * and never block a request or a cron tick for long.
 *
 *   startRun(app, loopRec, scope, user)  -> { ok, run | error }
 *   advance(app, runId)                  -> executes exactly one step
 *   applyApprovals(app, runId, list, u)  -> founder gate decisions, resumes
 *   cancelRun(app, runId, u)
 *   jobAdvance(app) / jobDue(app)        -> scheduler entries
 *
 * Step kinds are TYPED (read | analyze | draft | gate | write | report); each
 * maps to a concrete executor. LLM steps go through the CraftBot bridge and
 * degrade to deterministic output when it is down, a run never fakes data.
 * Nothing external is ever sent: draft output waits at the gate; the write
 * step applies ONLY founder-approved proposals, and only through the existing
 * tested paths (CRM workbook writeback, appends to the loop's own declared
 * state files). Run Log line is appended to the source md on completion.
 *
 * REQUIRE INSIDE ROUTE HANDLERS (Goja VMs are isolated per callback):
 *   const LP = require(`${__hooks}/lib_loops.js`);
 */

const U = require(`${__hooks}/lib_util.js`);
const I = require(`${__hooks}/lib_integrations.js`);
const CD = require(`${__hooks}/lib_company_docs.js`);

// The six CRM workbooks (repo path -> mirror track). Kept in sync with
// scripts/import_company_data.py TRACKS.
const WB_TRACKS = {
  'money/crm/investors-crm.xlsx': '01-investors-seed-us',
  'sales-relationships-and-pr/crm/workbooks/craftbot-live-craftos-leads-users-crm.xlsx': '02-leads-craftbot-live',
  'sales-relationships-and-pr/crm/workbooks/developers-contributors-integrators-crm.xlsx': '03-developers-oss',
  'growth/crm/content-creators-affiliate-partners-crm.xlsx': '04-creators-commission',
  'sales-relationships-and-pr/crm/workbooks/strategic-partners-collaborators-crm.xlsx': '05-collaborators-reach',
  'sales-relationships-and-pr/crm/workbooks/ai-automation-services-sales-crm.xlsx': '06-enterprise-direct',
};

const CRM_UPDATE_FIELDS = ['status', 'priority', 'owner', 'contact_path', 'notes',
  'last_contact', 'outcome', 'next_action', 'next_action_date', 'email', 'do_not_contact'];

const READ_CAP = 4000;      // chars per state doc excerpt
const CONTEXT_CAP = 12000;  // chars of gathered context fed to LLM steps
const APPEND_CAP = 4000;    // chars per approved file-append proposal

// ---- small helpers ----------------------------------------------------------
function jval(rec, field, dflt) {
  try {
    const v = rec.get(field);
    if (v === null || v === undefined) return dflt;
    const s = String(v);
    if (!s || s === 'null' || s === 'undefined') return dflt;
    const parsed = JSON.parse(s);
    return parsed === null || parsed === undefined ? dflt : parsed;
  } catch (err) { return dflt; }
}

function nowIso() { return new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z'; }
function today() { return new Date().toISOString().slice(0, 10); }
function clip(s, max) { s = String(s || ''); return s.length > max ? s.slice(0, max) + '\n…[truncated]' : s; }

function rows(app, coll, filter, sort, limit, params) {
  try { return app.findRecordsByFilter(coll, filter || '', sort || '-created', limit || 0, 0, params || {}).filter(Boolean); }
  catch (err) { return []; }
}

function activeRunFor(app, loopKey) {
  const r = rows(app, 'loop_runs', "loop_key = {:k} && (status = 'running' || status = 'waiting_approval' || status = 'pending')", '-created', 1, { k: loopKey });
  return r.length ? r[0] : null;
}

// ---- run lifecycle ----------------------------------------------------------
function startRun(app, loopRec, scope, username) {
  const key = U.str(loopRec.get('loop_key'));
  const steps = jval(loopRec, 'steps', []);
  if (!steps.length) return { ok: false, error: 'Loop has no steps' };
  const existing = activeRunFor(app, key);
  if (existing) return { ok: false, error: 'A run is already active for this loop', runId: existing.id };

  const run = new Record(app.findCollectionByNameOrId('loop_runs'));
  run.set('loop_id', loopRec.id);
  run.set('loop_key', key);
  run.set('loop_name', U.str(loopRec.get('name')));
  run.set('scope', String(scope || 'full'));
  run.set('status', 'running');
  run.set('current_step', String(steps[0].id));
  run.set('step_index', 0);
  run.set('step_states', steps.map(function (s) { return { id: s.id, title: s.title, kind: s.kind, owner: s.owner, status: 'pending' }; }));
  run.set('approvals', []);
  run.set('triggered_by', String(username || 'scheduler'));
  run.set('started_at', nowIso());
  run.set('advanced_at', '');
  app.save(run);

  U.activity(app, {
    actor: String(username || 'scheduler'), kind: 'loop.started', target: 'loop:' + key,
    summary: "Started loop '" + U.str(loopRec.get('name')) + "' (" + (scope || 'full') + ')', status: 'info',
    payload: { runId: run.id },
  });
  return { ok: true, run: run };
}

function failRun(app, run, step, err) {
  const states = jval(run, 'step_states', []);
  const i = U.num(run.get('step_index'));
  if (states[i]) { states[i].status = 'failed'; states[i].finished_at = nowIso(); states[i].summary = String(err).slice(0, 300); }
  run.set('step_states', states);
  run.set('status', 'error');
  run.set('error', String(err).slice(0, 1900));
  run.set('finished_at', nowIso());
  app.save(run);
  U.activity(app, {
    actor: 'agent', kind: 'loop.failed', target: 'loop:' + U.str(run.get('loop_key')),
    summary: "Loop step '" + (step ? step.id : '?') + "' failed: " + String(err).slice(0, 160), status: 'error',
    payload: { runId: run.id },
  });
}

function finalizeRun(app, run, loopRec) {
  const states = jval(run, 'step_states', []);
  const approvals = jval(run, 'approvals', []);
  let resultMd = '';
  for (let i = states.length - 1; i >= 0; i--) {
    if (states[i].kind === 'report' && states[i].output_md) { resultMd = states[i].output_md; break; }
  }
  if (!resultMd) resultMd = composeReport(run, loopRec, states, approvals);
  run.set('result_md', resultMd);
  run.set('status', 'success');
  run.set('finished_at', nowIso());
  app.save(run);

  U.activity(app, {
    actor: 'agent', kind: 'loop.completed', target: 'loop:' + U.str(run.get('loop_key')),
    summary: "Completed loop '" + U.str(run.get('loop_name')) + "'", status: 'success',
    payload: { runId: run.id },
  });
  appendRunLog(loopRec, run, states, approvals);
}

// One-line history entry in the source md's "## Run Log" section (the files'
// own convention). Fail-silent: history must never break a finished run.
function appendRunLog(loopRec, run, states, approvals) {
  try {
    const rel = U.str(loopRec.get('source_file'));
    if (!rel) return;
    const abs = $filepath.join(CD.repoRoot(), rel.replace(/\//g, '/'));
    let text = toString($os.readFile(abs));
    if (text.indexOf('\n## Run Log') < 0) return;
    const done = states.filter(function (s) { return s.status === 'done'; }).length;
    const appr = approvals.filter(function (a) { return a.decision === 'approved'; }).length;
    const rej = approvals.filter(function (a) { return a.decision === 'rejected'; }).length;
    const line = '- ' + today() + ', Command Center run: success (' + done + '/' + states.length + ' steps'
      + (approvals.length ? ', ' + appr + ' approved / ' + rej + ' rejected' : '') + ')';
    text = text.replace(/\s+$/, '') + '\n' + line + '\n';
    $os.writeFile(abs, text, 0o644);
  } catch (err) { /* history append is best-effort */ }
}

function composeReport(run, loopRec, states, approvals) {
  const lines = ['# ' + U.str(run.get('loop_name')) + ', run report', '',
    '- scope: ' + U.str(run.get('scope')),
    '- started: ' + U.str(run.get('started_at')), ''];
  for (const s of states) {
    lines.push('## ' + s.title + ' (' + s.kind + '), ' + s.status);
    if (s.summary) lines.push(s.summary);
    if (s.output_md) lines.push('', clip(s.output_md, 2500));
    lines.push('');
  }
  if (approvals.length) {
    lines.push('## Approvals');
    for (const a of approvals) lines.push('- [' + (a.decision || 'pending') + '] ' + a.title);
  }
  return lines.join('\n');
}

// ---- context gathering ------------------------------------------------------
function crmMirrorSummary(app, track) {
  const recs = rows(app, 'crm_records', 'track = {:t}', 'record_id', 0, { t: track });
  const byStatus = {};
  const overdue = [];
  const missing = [];
  const t = today();
  for (const r of recs) {
    const st = U.str(r.get('status')) || 'Unspecified';
    byStatus[st] = (byStatus[st] || 0) + 1;
    const dnc = U.str(r.get('do_not_contact')).toLowerCase() === 'yes';
    if (dnc) continue;
    const nad = U.str(r.get('next_action_date'));
    const active = ['Contacted', 'Replied', 'Qualified', 'Accepted'].indexOf(st) >= 0;
    if (nad && nad < t && st !== 'Declined') {
      overdue.push(U.str(r.get('record_id')) + ' ' + U.str(r.get('name')) + ' [' + st + '] next: ' + U.str(r.get('next_action')) + ' (due ' + nad + ')');
    } else if (active && (!nad || !U.str(r.get('next_action')))) {
      missing.push(U.str(r.get('record_id')) + ' ' + U.str(r.get('name')) + ' [' + st + '], no next action/date');
    }
  }
  const parts = ['rows: ' + recs.length, 'by status: ' + JSON.stringify(byStatus)];
  if (overdue.length) parts.push('OVERDUE (' + overdue.length + '):\n' + overdue.slice(0, 40).join('\n'));
  if (missing.length) parts.push('MISSING NEXT ACTION (' + missing.length + '):\n' + missing.slice(0, 40).join('\n'));
  return parts.join('\n');
}

function gatherContext(app, loopRec) {
  const refs = jval(loopRec, 'state_refs', []);
  const blocks = [];
  for (const ref of refs) {
    if (/^external:/.test(ref)) {
      blocks.push('### ' + ref + '\n(external state, lives outside the company_os repo; not readable here)');
      continue;
    }
    if (WB_TRACKS[ref]) {
      blocks.push('### ' + ref + ' (mirror summary)\n' + crmMirrorSummary(app, WB_TRACKS[ref]));
      continue;
    }
    if (/\.(md|csv|txt)$/i.test(ref)) {
      const doc = CD.readDoc(ref);
      blocks.push('### ' + ref + '\n' + (doc ? clip(doc.md, READ_CAP) : '(missing, declared state file does not exist yet)'));
      continue;
    }
    blocks.push('### ' + ref + '\n(binary state file, not inlined)');
  }
  return clip(blocks.join('\n\n'), CONTEXT_CAP);
}

function priorOutput(states, uptoIndex, kinds) {
  for (let i = uptoIndex - 1; i >= 0; i--) {
    if (kinds.indexOf(states[i].kind) >= 0 && states[i].output_md) return states[i].output_md;
  }
  return '';
}

function agentPersona(loopRec) {
  return 'You are the ' + (U.str(loopRec.get('agent')) || 'operations') + ' running "' + U.str(loopRec.get('name'))
    + '" for CraftOS. Follow the loop instruction faithfully. Never invent data: if a number or fact is not in the context, say it is unknown. Never claim an external action happened.';
}

// ---- structured draft proposals ----------------------------------------------
// The draft executor asks the LLM for a strict JSON array; parseProposals
// enforces the contract (typed fields only, no free-text routing).
function parseProposals(text, loopRec) {
  let t = String(text || '').trim();
  t = t.replace(/^```[a-zA-Z]*\s*\n/, '').replace(/\n```\s*$/, '').trim();
  const start = t.indexOf('[');
  const end = t.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  let arr;
  try { arr = JSON.parse(t.slice(start, end + 1)); } catch (err) { return []; }
  if (!Array.isArray(arr)) return [];
  const refs = jval(loopRec, 'state_refs', []);
  const out = [];
  for (let i = 0; i < arr.length && out.length < 12; i++) {
    const p = arr[i];
    if (!p || typeof p !== 'object') continue;
    const item = {
      id: 'p' + (out.length + 1),
      title: String(p.title || '').slice(0, 200) || ('Proposal ' + (out.length + 1)),
      body: String(p.body || '').slice(0, 3000),
      decision: 'pending',
    };
    // Optional typed target A: a CRM row update.
    if (p.track && p.record_id && p.updates && typeof p.updates === 'object') {
      const updates = {};
      for (const f of CRM_UPDATE_FIELDS) if (f in p.updates) updates[f] = String(p.updates[f]).slice(0, 500);
      if (Object.keys(updates).length) {
        item.track = String(p.track); item.record_id = String(p.record_id); item.updates = updates;
      }
    }
    // Optional typed target B: append a block to one of the loop's own
    // declared markdown state files.
    if (p.file && p.append && refs.indexOf(String(p.file)) >= 0 && /\.md$/i.test(String(p.file))) {
      item.file = String(p.file);
      item.append = String(p.append).slice(0, APPEND_CAP);
    }
    out.push(item);
  }
  return out;
}

// ---- step executors -----------------------------------------------------------
const EXECUTORS = {
  read: function (app, loopRec, run, step) {
    const ctx = gatherContext(app, loopRec);
    return { output_md: ctx, summary: 'Gathered ' + jval(loopRec, 'state_refs', []).length + ' state ref(s)' };
  },

  analyze: function (app, loopRec, run, step, states, idx) {
    const ctx = priorOutput(states, idx, ['read']) || gatherContext(app, loopRec);
    const fallback = '_LLM bridge offline, computed context only._\n\n' + clip(ctx, 3000);
    const md = I.llmOr(
      'Loop instruction:\n' + clip(U.str(loopRec.get('instruction')), 4000)
      + '\n\nCurrent state:\n' + ctx
      + '\n\nTask: ' + step.title + ' (run scope: ' + U.str(run.get('scope')) + ').\nProduce concise markdown findings. Cite record ids / file lines from the state; mark anything unmeasurable as unknown.',
      agentPersona(loopRec), fallback);
    return { output_md: md, summary: 'Findings ready' };
  },

  draft: function (app, loopRec, run, step, states, idx) {
    const ctx = priorOutput(states, idx, ['analyze', 'read']);
    const refs = jval(loopRec, 'state_refs', []).filter(function (r) { return /\.md$/i.test(r) && !/^external:/.test(r); });
    const isCrm = jval(loopRec, 'state_refs', []).some(function (r) { return WB_TRACKS[r]; });
    let shape = '{"title": string, "body": string';
    if (isCrm) shape += ', "track"?: string, "record_id"?: string, "updates"?: {status?, last_contact?, outcome?, next_action?, next_action_date?, notes?}';
    if (refs.length) shape += ', "file"?: one of ' + JSON.stringify(refs) + ', "append"?: markdown block to append';
    shape += '}';
    const raw = I.llmOr(
      'Loop instruction:\n' + clip(U.str(loopRec.get('instruction')), 4000)
      + '\n\nFindings:\n' + clip(ctx, 6000)
      + '\n\nTask: ' + step.title + '.\nOutput ONLY a JSON array (max 8 items) of proposals awaiting founder approval. Item shape: ' + shape
      + '\nEvery draft message goes in "body". NOTHING is sent or written until the founder approves. If there is nothing to draft, output [].',
      agentPersona(loopRec), '[]');
    const proposals = parseProposals(raw, loopRec);
    run.set('approvals', proposals);
    const summary = proposals.length
      ? proposals.length + ' proposal(s) drafted for founder approval'
      : (I.isAvailable() ? 'Nothing to draft this run' : 'LLM bridge offline, no drafts (never fabricated)');
    const body = proposals.length
      ? proposals.map(function (p) { return '### ' + p.title + '\n' + p.body; }).join('\n\n')
      : '_' + summary + '_';
    return { output_md: body, summary: summary };
  },

  gate: function (app, loopRec, run, step) {
    let approvals = jval(run, 'approvals', []);
    if (!approvals.length) {
      approvals = [{
        id: 'confirm', title: step.title, decision: 'pending',
        body: 'Nothing was drafted for this gate. Approve to continue the loop, reject to stop here.',
      }];
      run.set('approvals', approvals);
    }
    return { waiting: true, summary: approvals.length + ' item(s) awaiting founder decision' };
  },

  write: function (app, loopRec, run, step) {
    const approvals = jval(run, 'approvals', []);
    const applied = [];
    const skipped = [];
    for (const p of approvals) {
      if (p.decision !== 'approved') { skipped.push(p.title + ' (' + (p.decision || 'pending') + ')'); continue; }
      if (p.track && p.record_id && p.updates) {
        const wb = CD.writeback(app, { action: 'update', collection: 'crm_records', track: p.track, key: p.record_id, fields: p.updates });
        if (wb.ok) {
          applied.push(p.record_id + ': ' + Object.keys(p.updates).join(', ') + ' (' + (wb.changed || 0) + ' cell(s))');
          try {
            const rec = app.findFirstRecordByFilter('crm_records', 'track = {:t} && record_id = {:r}', { t: p.track, r: p.record_id });
            const preset = {};
            for (const f of (wb.applied || [])) if (f in p.updates) preset[f] = p.updates[f];
            if (rec && Object.keys(preset).length) U.update(app, 'crm_records', rec.id, {}, preset);
          } catch (err) { /* mirror refresh is best-effort; watcher reconciles */ }
        } else {
          skipped.push(p.record_id + ': workbook write failed, ' + String(wb.error || '').slice(0, 120));
        }
      } else if (p.file && p.append) {
        const rel = CD.safeRel ? CD.safeRel(p.file) : p.file;
        if (!rel) { skipped.push(p.title + ': file outside whitelist'); continue; }
        try {
          const abs = $filepath.join(CD.repoRoot(), rel);
          let text = '';
          try { text = toString($os.readFile(abs)); } catch (err2) { text = ''; }
          $os.writeFile(abs, text.replace(/\s+$/, '') + '\n\n' + p.append + '\n', 0o644);
          applied.push(p.file + ': appended "' + p.title + '"');
        } catch (err) {
          skipped.push(p.title + ': append failed, ' + String(err).slice(0, 120));
        }
      } else {
        applied.push(p.title + ' (approved, apply manually, no typed target)');
      }
    }
    const lines = [];
    if (applied.length) lines.push('**Applied**\n- ' + applied.join('\n- '));
    if (skipped.length) lines.push('**Not applied**\n- ' + skipped.join('\n- '));
    if (!lines.length) lines.push('_No approved changes to apply._');
    return { output_md: lines.join('\n\n'), summary: applied.length + ' applied, ' + skipped.length + ' skipped' };
  },

  report: function (app, loopRec, run, step, states) {
    const approvals = jval(run, 'approvals', []);
    const det = composeReport(run, loopRec, states, approvals);
    const md = I.llmOr(
      'Rewrite this loop run report as a tight markdown summary (keep all numbers and record ids; keep the Approvals list verbatim):\n\n' + clip(det, 8000),
      agentPersona(loopRec), det);
    return { output_md: md, summary: 'Run report composed' };
  },
};

// ---- advance: execute exactly one step ---------------------------------------
function advance(app, runId) {
  let run;
  try { run = app.findRecordById('loop_runs', runId); }
  catch (err) { return { ok: false, error: 'Run not found' }; }

  const status = U.str(run.get('status'));
  if (status !== 'running') return { ok: true, noop: true, status: status };

  const states = jval(run, 'step_states', []);
  const idx = U.num(run.get('step_index'));
  if (idx >= states.length) { return { ok: true, noop: true, status: status }; }

  // Busy guard: a step marked running <150s ago is still executing in another
  // request (frontend watcher + cron can overlap).
  if (states[idx].status === 'running') {
    const t = Date.parse(U.str(run.get('advanced_at')).replace(' ', 'T'));
    if (!isNaN(t) && Date.now() - t < 150000) return { ok: true, busy: true, status: status };
  }

  let loopRec;
  try { loopRec = app.findRecordById('loops', U.str(run.get('loop_id'))); }
  catch (err) {
    try { loopRec = app.findFirstRecordByFilter('loops', 'loop_key = {:k}', { k: U.str(run.get('loop_key')) }); }
    catch (err2) { loopRec = null; }
  }
  if (!loopRec) { failRun(app, run, states[idx], 'Loop definition no longer exists'); return { ok: false, error: 'Loop definition missing' }; }

  const step = states[idx];
  states[idx].status = 'running';
  states[idx].started_at = nowIso();
  run.set('step_states', states);
  run.set('current_step', String(step.id));
  run.set('advanced_at', nowIso());
  app.save(run);

  const exec = EXECUTORS[step.kind];
  let result;
  try {
    result = exec ? exec(app, loopRec, run, step, states, idx) : { output_md: '', summary: 'Unknown step kind "' + step.kind + '", skipped' };
  } catch (err) {
    failRun(app, run, step, err);
    return { ok: false, error: String(err) };
  }

  if (result && result.waiting) {
    states[idx].status = 'waiting';
    states[idx].summary = result.summary || '';
    run.set('step_states', states);
    run.set('status', 'waiting_approval');
    app.save(run);
    U.activity(app, {
      actor: 'agent', kind: 'loop.waiting', target: 'loop:' + U.str(run.get('loop_key')),
      summary: "Loop '" + U.str(run.get('loop_name')) + "' is waiting for founder approval", status: 'info',
      payload: { runId: run.id },
    });
    return { ok: true, waiting: true };
  }

  states[idx].status = 'done';
  states[idx].finished_at = nowIso();
  states[idx].summary = (result && result.summary) || '';
  states[idx].output_md = (result && result.output_md) || '';
  run.set('step_states', states);

  const next = idx + 1;
  if (next >= states.length) {
    finalizeRun(app, run, loopRec);
    return { ok: true, finished: true };
  }
  run.set('step_index', next);
  run.set('current_step', String(states[next].id));
  app.save(run);
  return { ok: true, stepDone: step.id, nextStep: states[next].id };
}

// ---- founder decisions --------------------------------------------------------
function applyApprovals(app, runId, decisions, username) {
  let run;
  try { run = app.findRecordById('loop_runs', runId); }
  catch (err) { return { ok: false, error: 'Run not found' }; }
  if (U.str(run.get('status')) !== 'waiting_approval') return { ok: false, error: 'Run is not waiting for approval' };

  const approvals = jval(run, 'approvals', []);
  const byId = {};
  for (const d of (decisions || [])) {
    if (d && d.id && (d.decision === 'approved' || d.decision === 'rejected')) byId[String(d.id)] = String(d.decision);
  }
  let pending = 0;
  for (const a of approvals) {
    if (byId[a.id]) a.decision = byId[a.id];
    if (!a.decision || a.decision === 'pending') pending++;
  }
  if (pending > 0) return { ok: false, error: pending + ' item(s) still undecided, decide all before resuming' };

  const states = jval(run, 'step_states', []);
  const idx = U.num(run.get('step_index'));
  const approved = approvals.filter(function (a) { return a.decision === 'approved'; }).length;
  if (states[idx]) {
    states[idx].status = 'done';
    states[idx].finished_at = nowIso();
    states[idx].summary = approved + ' approved / ' + (approvals.length - approved) + ' rejected by ' + (username || 'founder');
  }
  run.set('approvals', approvals);
  run.set('step_states', states);

  const next = idx + 1;
  if (next >= states.length) {
    let loopRec = null;
    try { loopRec = app.findRecordById('loops', U.str(run.get('loop_id'))); } catch (err) { loopRec = null; }
    if (loopRec) { finalizeRun(app, run, loopRec); } else {
      run.set('status', 'success'); run.set('finished_at', nowIso()); app.save(run);
    }
  } else {
    run.set('status', 'running');
    run.set('step_index', next);
    run.set('current_step', String(states[next].id));
    app.save(run);
  }
  U.activity(app, {
    actor: String(username || 'founder'), kind: 'loop.approved', target: 'loop:' + U.str(run.get('loop_key')),
    summary: approved + '/' + approvals.length + " approved on '" + U.str(run.get('loop_name')) + "'", status: 'info',
    payload: { runId: run.id },
  });
  return { ok: true };
}

function cancelRun(app, runId, username) {
  let run;
  try { run = app.findRecordById('loop_runs', runId); }
  catch (err) { return { ok: false, error: 'Run not found' }; }
  const st = U.str(run.get('status'));
  if (st === 'success' || st === 'error' || st === 'cancelled') return { ok: false, error: 'Run already finished' };
  run.set('status', 'cancelled');
  run.set('finished_at', nowIso());
  app.save(run);
  U.activity(app, {
    actor: String(username || 'admin'), kind: 'loop.cancelled', target: 'loop:' + U.str(run.get('loop_key')),
    summary: "Cancelled loop run '" + U.str(run.get('loop_name')) + "'", status: 'info', payload: { runId: run.id },
  });
  return { ok: true };
}

// ---- cadence ------------------------------------------------------------------
const WEEKDAYS = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

function entryNext(c, from) {
  const parts = String(c.time || '09:00').split(':');
  const hh = parseInt(parts[0], 10) || 0;
  const mm = parseInt(parts[1], 10) || 0;
  if (c.daily) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), hh, mm, 0, 0);
    if (d <= from) d.setDate(d.getDate() + 1);
    return d;
  }
  if (c.monthly_day) {
    let d = new Date(from.getFullYear(), from.getMonth(), Number(c.monthly_day), hh, mm, 0, 0);
    if (d <= from) d = new Date(from.getFullYear(), from.getMonth() + 1, Number(c.monthly_day), hh, mm, 0, 0);
    return d;
  }
  if (c.weekday !== undefined && WEEKDAYS[String(c.weekday)] !== undefined) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate(), hh, mm, 0, 0);
    const delta = (WEEKDAYS[String(c.weekday)] - d.getDay() + 7) % 7;
    d.setDate(d.getDate() + delta);
    if (d <= from) d.setDate(d.getDate() + 7);
    return d;
  }
  return null;
}

function nextDue(cadence, from) {
  let best = null;
  for (const c of (cadence || [])) {
    const d = entryNext(c, from);
    if (d && (!best || d < best)) best = { at: d, scope: String(c.scope || 'full') };
  }
  return best; // { at: Date, scope } | null
}

// ---- scheduler jobs -------------------------------------------------------------
function jobAdvance(app) {
  const running = rows(app, 'loop_runs', "status = 'running'", 'started_at', 5, {});
  let advanced = 0;
  for (const r of running) {
    const res = advance(app, r.id);
    if (res && (res.stepDone || res.finished || res.waiting)) advanced++;
  }
  return 'ok:' + advanced + '/' + running.length + ' advanced';
}

function jobDue(app) {
  const loops = rows(app, 'loops', "activation = 'active'", 'number', 0, {});
  const now = new Date();
  let started = 0;
  for (const L of loops) {
    const cadence = jval(L, 'cadence', []);
    if (!cadence.length) continue;
    const stored = U.str(L.get('next_due_at'));
    if (!stored) {
      const nd = nextDue(cadence, now);
      if (nd) { L.set('next_due_at', nd.at.toISOString()); app.save(L); }
      continue;
    }
    const due = Date.parse(stored);
    if (isNaN(due) || due > now.getTime()) continue;
    // Fire: recompute which entry owned the stored slot to get its scope.
    const owner = nextDue(cadence, new Date(due - 60000));
    const scope = owner ? owner.scope : 'full';
    if (!activeRunFor(app, U.str(L.get('loop_key')))) {
      const res = startRun(app, L, scope, 'scheduler');
      if (res.ok) started++;
    }
    const nd = nextDue(cadence, now);
    L.set('next_due_at', nd ? nd.at.toISOString() : '');
    app.save(L);
  }
  return 'ok:' + started + ' started';
}

module.exports = {
  startRun: startRun,
  advance: advance,
  applyApprovals: applyApprovals,
  cancelRun: cancelRun,
  nextDue: nextDue,
  jobAdvance: jobAdvance,
  jobDue: jobDue,
};
