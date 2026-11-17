/// <reference path="../pb_data/types.d.ts" />
/**
 * /xapi/research/* — Growth research pipelines (ported from V1
 * backend/api/research.py). The heavy lifting lives in lib_research.js; the
 * pipeline runs SYNCHRONOUSLY inside the run request (Goja is single-threaded).
 *
 * Response JSON shapes reproduce the V1 `to_dict()` output so the transplanted
 * frontend is unchanged: topics carry a `latestRun`; runs split `sources` into
 * `counts`/`items` (via U.serialize). Every handler is SELF-CONTAINED (Goja VMs
 * are isolated per callback) and degrades gracefully — never 500 on an empty DB
 * or a bridge-down environment. Lists return a BARE array.
 */

// ---- topics ---------------------------------------------------------------
routerAdd('GET', '/xapi/research/topics', (e) => require(`${__hooks}/lib_routes_research.js`).topicsList(e));

routerAdd('POST', '/xapi/research/topics', (e) => require(`${__hooks}/lib_routes_research.js`).topicCreate(e));

routerAdd('PUT', '/xapi/research/topics/{id}', (e) => require(`${__hooks}/lib_routes_research.js`).topicUpdate(e));

routerAdd('DELETE', '/xapi/research/topics/{id}', (e) => require(`${__hooks}/lib_routes_research.js`).topicDelete(e));

// ---- runs -----------------------------------------------------------------
routerAdd('POST', '/xapi/research/topics/{id}/run', (e) => require(`${__hooks}/lib_routes_research.js`).topicRun(e));

routerAdd('GET', '/xapi/research/topics/{id}/runs', (e) => require(`${__hooks}/lib_routes_research.js`).topicRuns(e));

routerAdd('GET', '/xapi/research/runs/{id}', (e) => require(`${__hooks}/lib_routes_research.js`).runGet(e));

routerAdd('POST', '/xapi/research/runs/{id}/promote', (e) => require(`${__hooks}/lib_routes_research.js`).runPromote(e));
