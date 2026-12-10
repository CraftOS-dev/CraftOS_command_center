/// <reference path="../pb_data/types.d.ts" />
/**
 * Mission Control aggregate — ports the V1 `GET /mission/overview` endpoint
 * (backend/api/mission.py) to `/xapi/mission/overview`. The Priorities and
 * Announcements CRUD live in crud_cfg.js, so only the read-only overview
 * aggregate is implemented here.
 *
 * The response JSON shape reproduces the V1 `mission_overview()` payload
 * byte-for-byte so the transplanted frontend is unchanged. Self-contained
 * handler: all helpers are required INSIDE the callback (Goja VMs are isolated
 * per route). Degrades gracefully on an empty DB — never 500s.
 */

routerAdd('GET', '/xapi/mission/overview', (e) => require(`${__hooks}/lib_routes_mission_ext.js`).overview(e));

// Mission's calendar (roadmap targets, compliance deadlines for admins, custom events).
routerAdd('GET', '/xapi/calendar/feed', (e) => require(`${__hooks}/lib_routes_mission_ext.js`).calendarFeed(e));
routerAdd('POST', '/xapi/calendar/events', (e) => require(`${__hooks}/lib_routes_mission_ext.js`).calendarCreate(e));
routerAdd('DELETE', '/xapi/calendar/events/{id}', (e) => require(`${__hooks}/lib_routes_mission_ext.js`).calendarDelete(e));
