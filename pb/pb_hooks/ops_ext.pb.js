/// <reference path="../pb_data/types.d.ts" />
/**
 * Operations extension — Gdrive data-room endpoints ported EXACTLY from V1
 * `backend/api/ops.py` (compliance-items CRUD is handled by crud.pb.js /
 * crud_cfg.js). PB's Go mux treats `/xapi/data-room` and `/xapi/data-room/sync`
 * as distinct routes, so both are registered explicitly here. Handlers are
 * self-contained: every helper is required INSIDE the handler (Goja pooled VM).
 *
 * Roles: admin (V1 used require_admin on both routes).
 */

// GET /xapi/data-room: cached listing (bare array), newest-modified first.
routerAdd('GET', '/xapi/data-room', (e) => require(`${__hooks}/lib_routes_ops_ext.js`).dataRoomList(e));

// POST /xapi/data-room/sync: refresh the listing for the configured folder.
routerAdd('POST', '/xapi/data-room/sync', (e) => require(`${__hooks}/lib_routes_ops_ext.js`).dataRoomSync(e));
