/// <reference path="../pb_data/types.d.ts" />
/**
 * /xapi/workflows/{id}/trigger — workflow trigger + inline run lifecycle,
 * ported from V1 api/workflows.py `trigger_workflow`. CRUD for workflows and
 * workflow-runs is served by crud.pb.js (see crud_cfg.js); this file only owns
 * the trigger, which runs the built-in engine synchronously for inline flows.
 *
 * Goja isolation: the callback runs in an isolated pooled VM, so all helpers
 * (util, auth, and the workflow engine) are required INSIDE the handler.
 */

routerAdd('POST', '/xapi/workflows/{id}/trigger', (e) => require(`${__hooks}/lib_routes_workflows_ext.js`).workflowTrigger(e));
