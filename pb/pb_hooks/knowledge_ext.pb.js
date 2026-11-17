/// <reference path="../pb_data/types.d.ts" />
/**
 * Knowledge LLM routes — port the V1 `POST /digests` and `POST /qa` endpoints
 * (backend/api/knowledge.py) to `/xapi/digests` and `/xapi/qa`. The GET/DELETE
 * list/read/delete routes live in crud_cfg.js (`digests`, `qa` bases); only the
 * two LLM-generating POSTs are implemented here.
 *
 * Response JSON reproduces the V1 `to_dict()` payloads byte-for-byte
 * (U.serialize) so the transplanted frontend is unchanged. Self-contained
 * handlers (Goja VMs are isolated per route — all helpers required INSIDE the
 * callback). When the CraftBot bridge is unavailable the content falls back to
 * the SAME deterministic recap V1 composes; it never 500s on a missing bridge.
 */

// ---- POST /digests : LLM-generate (or deterministically compose) a digest ----
routerAdd('POST', '/xapi/digests', (e) => require(`${__hooks}/lib_routes_knowledge_ext.js`).digestGenerate(e));

// ---- POST /qa : answer a question over recent activity (LLM-enhanced) --------
routerAdd('POST', '/xapi/qa', (e) => require(`${__hooks}/lib_routes_knowledge_ext.js`).qaAsk(e));
