/// <reference path="../pb_data/types.d.ts" />
/**
 * People > Team, team-member profile + page updates.
 *
 *   PUT /xapi/team-members/{id}   update a member's profile fields and their
 *                                 free-form Notion-style `page`.
 *
 * Ownership rule (requested): only the app owner (admin) OR the teammate whose
 * account email matches the member's email may update/edit that member's page
 * or profile data. Anyone else with People access can view but not edit.
 *
 * The generic role gate (crud_cfg / lib_crud) can only compare role RANK, not
 * per-record ownership, so team-members `update` is skipped there and owned
 * here. List / get / create / delete stay generic (create + delete are admin).
 *
 * Field policy: admin may set every profile field including `email` (the link
 * to the user account); a self-editing teammate may set everything EXCEPT
 * `email`, changing it would break their own edit access (self-lockout).
 *
 * Helpers are required INSIDE the handler (Goja pooled VMs cannot see
 * file-scope closures), and so are the field allow-lists, for the same
 * reason.
 */

routerAdd('PUT', '/xapi/team-members/{id}', (e) => require(`${__hooks}/lib_routes_people_ext.js`).teamMemberUpdate(e));
