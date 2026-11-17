/// <reference path="../pb_data/types.d.ts" />
/**
 * Two-way sync WRITE routes — app edits flow into the Excel workbooks first
 * (the source of truth), then into the PB mirror. Tabular workbooks only
 * (user decision 2026-09-23): the six CRM contact workbooks (single-workbook
 * model — the row owns identity, research, and live relationship state) and
 * support cases. Cap table / financial plan / payslips / claims stay read-only.
 *
 *   PUT    /xapi/crm-records/{id}      update a relationship row (whitelist)
 *   POST   /xapi/crm-records           create a relationship (auto <PFX>-APP-### id,
 *                                      cross-CRM duplicate guard per INDEX rules)
 *   PUT    /xapi/support-cases/{id}    update a ticket
 *   POST   /xapi/support-cases         create a ticket (auto SUP-#### id)
 *   DELETE /xapi/support-cases/{id}    delete a ticket
 *
 * Order per request: write the workbook FIRST (scripts/writeback_company_data
 * via lib_company_docs.writeback); only on success mirror the APPLIED fields
 * into PB. A locked workbook (open in Excel) returns 409 and changes nothing.
 * Fields whose column is absent in that workbook are skipped and reported.
 *
 * crud.pb.js does not register these methods (crud_cfg skips create/update/
 * del for these bases), so there are no route conflicts.
 */

routerAdd('PUT', '/xapi/crm-records/{id}', (e) => require(`${__hooks}/lib_routes_crm_write.js`).crmRecordUpdate(e));

routerAdd('POST', '/xapi/crm-records', (e) => require(`${__hooks}/lib_routes_crm_write.js`).crmRecordCreate(e));

routerAdd('PUT', '/xapi/support-cases/{id}', (e) => require(`${__hooks}/lib_routes_crm_write.js`).supportCaseUpdate(e));

routerAdd('POST', '/xapi/support-cases', (e) => require(`${__hooks}/lib_routes_crm_write.js`).supportCaseCreate(e));

routerAdd('DELETE', '/xapi/support-cases/{id}', (e) => require(`${__hooks}/lib_routes_crm_write.js`).supportCaseDelete(e));
