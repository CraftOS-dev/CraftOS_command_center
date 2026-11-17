/// <reference path="../pb_data/types.d.ts" />
/**
 * Operating-loops routes (Workflows > Loops tab). Read CRUD is served by
 * crud.pb.js (crud_cfg `loops` / `loop-runs`); this file owns the lifecycle
 * and the md write-backs:
 *
 *   POST /xapi/loops/{key}/start        start a run (operator)
 *   POST /xapi/loop-runs/{id}/advance   execute exactly one step (operator)
 *   POST /xapi/loop-runs/{id}/approve   founder gate decisions (operator)
 *   POST /xapi/loop-runs/{id}/cancel    cancel an active run (operator)
 *   PUT  /xapi/loops/{id}/layout        save graph card positions (editor)
 *   PUT  /xapi/loops/{key}/spec         edit frontmatter -> md writeback (admin)
 *   POST /xapi/loops                    create a new loop md file (admin)
 *
 * Handlers require helpers INSIDE the callback (Goja pooled VMs).
 */

routerAdd('POST', '/xapi/loops/{key}/start', (e) => require(`${__hooks}/lib_routes_loops_ext.js`).loopStart(e));

routerAdd('POST', '/xapi/loop-runs/{id}/advance', (e) => require(`${__hooks}/lib_routes_loops_ext.js`).runAdvance(e));

routerAdd('POST', '/xapi/loop-runs/{id}/approve', (e) => require(`${__hooks}/lib_routes_loops_ext.js`).runApprove(e));

routerAdd('POST', '/xapi/loop-runs/{id}/cancel', (e) => require(`${__hooks}/lib_routes_loops_ext.js`).runCancel(e));

// Card positions on the WorkflowLoop graph, app-side presentation state only
// (the importer never touches `layout`, so it survives re-imports).
routerAdd('PUT', '/xapi/loops/{id}/layout', (e) => require(`${__hooks}/lib_routes_loops_ext.js`).loopLayout(e));

// Edit a loop's frontmatter spec, md file first (source of truth), then
// re-import so the mirror reflects it.
routerAdd('PUT', '/xapi/loops/{key}/spec', (e) => require(`${__hooks}/lib_routes_loops_ext.js`).loopSpecEdit(e));

// Create a brand-new loop: writes operations/operating-loops/<key>.md from the
// template, then imports it.
routerAdd('POST', '/xapi/loops', (e) => require(`${__hooks}/lib_routes_loops_ext.js`).loopCreate(e));
