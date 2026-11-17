/// <reference path="../pb_data/types.d.ts" />
/**
 * Route handlers for workflows_ext.pb.js, shared by its /xapi routes (the UI) and the
 * /api/ops agent operations (lib_agent_ops.js), so both run the same code.
 * Each takes the request event; helpers are required inside the function.
 */

// POST /xapi/workflows/{id}/trigger
function workflowTrigger(e) {
  const U = require(`${__hooks}/lib_util.js`);
  const A = require(`${__hooks}/lib_auth.js`);

  const a = A.auth(e, 'operator');
  if (!a.ok) return e.json(a.code, { detail: a.msg });

  const id = e.request.pathValue('id');
  let w;
  try { w = e.app.findRecordById('workflows', id); }
  catch (err) { return e.json(404, { detail: 'Workflow not found' }); }
  if (w.get('enabled') !== true) return e.json(400, { detail: 'Workflow is disabled' });

  const body = U.safeBody(e);
  const inputPayload = (body && (body.input_payload || body.inputPayload)) || {};
  const key = U.str(w.get('key'));
  const name = U.str(w.get('name'));
  const username = U.str(a.user.get('username'));

  // Create the run in status=pending (external agents pick these up for
  // non-inline workflows).
  const run = new Record(e.app.findCollectionByNameOrId('workflow_runs'));
  run.set('workflow_id', w.id);
  run.set('workflow_key', key);
  run.set('triggered_by', username);
  run.set('status', 'pending');
  run.set('input_payload', inputPayload);
  run.set('started_at', U.nowIso());
  e.app.save(run);

  U.activity(e.app, {
    actor: username, kind: 'workflow.triggered', target: 'workflow:' + key,
    summary: "Triggered workflow '" + name + "'", status: 'info',
    payload: { runId: run.id, inline: w.get('inline') === true },
  });

  // Inline workflows run synchronously through the built-in engine.
  if (w.get('inline') === true) {
    try {
      run.set('status', 'running');
      e.app.save(run);

      const WF = require(`${__hooks}/lib_workflows.js`);
      const result = WF.runBuiltin(e.app, key, inputPayload);

      run.set('status', 'success');
      run.set('result_md', (result && result.md) ? String(result.md) : (result ? String(result) : ''));
      run.set('output_payload', (result && result.payload) ? result.payload : {});
      run.set('finished_at', U.nowIso());
      e.app.save(run);

      U.activity(e.app, {
        actor: 'agent', kind: 'workflow.completed', target: 'workflow:' + key,
        summary: "Completed '" + name + "'", status: 'success', payload: { runId: run.id },
      });
    } catch (err) {
      run.set('status', 'error');
      run.set('error', String(err));
      run.set('finished_at', U.nowIso());
      e.app.save(run);

      U.activity(e.app, {
        actor: 'agent', kind: 'workflow.failed', target: 'workflow:' + key,
        summary: "Failed '" + name + "': " + String(err).slice(0, 200), status: 'error', payload: { runId: run.id },
      });
    }
  }

  return e.json(200, U.serialize(e.app, 'workflow_runs', run));
}

module.exports = { workflowTrigger };
