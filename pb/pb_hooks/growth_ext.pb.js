/// <reference path="../pb_data/types.d.ts" />
/**
 * Growth LLM route — ports the V1 `POST /content/{item_id}/repurpose` endpoint
 * (backend/api/growth.py) to `/xapi/content/{id}/repurpose`. Content CRUD lives
 * in crud_cfg.js (`content` base); only the repurpose fan-out is implemented
 * here.
 *
 * Response JSON reproduces the V1 payload byte-for-byte
 *   { created: [content.to_dict(), ...], llm: <bool> }
 * so the transplanted frontend is unchanged. Self-contained handler (Goja VMs
 * are isolated per route — all helpers required INSIDE the callback). When the
 * CraftBot bridge is unavailable the drafts fall back to the SAME deterministic
 * placeholder text V1 emits; it never 500s on a missing bridge.
 */

// V1 CHANNEL_STYLE (backend/api/growth.py) — inlined inside the handler below.

routerAdd('POST', '/xapi/content/{id}/repurpose', (e) => require(`${__hooks}/lib_routes_growth_ext.js`).contentRepurpose(e));
