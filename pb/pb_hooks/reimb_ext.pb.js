/// <reference path="../pb_data/types.d.ts" />
/**
 * Reimbursement workflow (Money > Reimbursements).
 *
 *   POST   /xapi/reimbursements              submit a claim (editor), receipts
 *                                            are {url,name,kind} refs from the
 *                                            existing /xapi/upload route
 *   POST   /xapi/reimbursements/{id}/decide  approve/reject (admin); approval
 *                                            creates a linked cash_flow_entries
 *                                            expense so runway/burn include it
 *   DELETE /xapi/reimbursements/{id}         remove an app claim (admin), also
 *                                            removes its linked cash-flow entry
 *
 * Only origin='app' rows are writable; repo-mirrored claims stay read-only.
 * Handlers require helpers INSIDE the callback (Goja pooled VMs).
 */

routerAdd('POST', '/xapi/reimbursements', (e) => require(`${__hooks}/lib_routes_reimb_ext.js`).reimbursementSubmit(e));

routerAdd('POST', '/xapi/reimbursements/{id}/decide', (e) => require(`${__hooks}/lib_routes_reimb_ext.js`).reimbursementDecide(e));

routerAdd('DELETE', '/xapi/reimbursements/{id}', (e) => require(`${__hooks}/lib_routes_reimb_ext.js`).reimbursementDelete(e));
