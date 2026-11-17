/// <reference path="../pb_data/types.d.ts" />
/**
 * Company-OS repo surfaces + Relationships endpoints.
 *
 *   GET  /xapi/company-os/doc?path=…    — whitelisted .md/.json/.csv (frontmatter parsed)
 *   GET  /xapi/company-os/list?dir=…    — whitelisted directory listing
 *   GET  /xapi/company-os/asset?path=…  — whitelisted binary (png/pdf/xlsx/…) as blob
 *   GET  /xapi/crm/pipeline             — per-track funnel/summary from the PB CRM mirror
 *   POST /xapi/crm/import               — re-run scripts/import_company_data.py (workbooks → PB)
 *
 * Handlers are self-contained (Goja pooled VMs): helpers live in
 * lib_company_docs.js and are required INSIDE each callback.
 */

routerAdd('GET', '/xapi/company-os/doc', (e) => require(`${__hooks}/lib_routes_company_docs.js`).docGet(e));

routerAdd('GET', '/xapi/company-os/list', (e) => require(`${__hooks}/lib_routes_company_docs.js`).dirList(e));

routerAdd('GET', '/xapi/company-os/asset', (e) => require(`${__hooks}/lib_routes_company_docs.js`).assetGet(e));

// ---- Meeting notes (Operations > Meetings) ---------------------------------
// operations/meetings/<date>-<slug>.md in the repo's meeting record format
// (lib_company_docs parses and writes it). Left uncommitted in git per the
// user's manual-git choice.
//
//   GET    /xapi/company-os/meetings            list, newest meeting first
//   GET    /xapi/company-os/meeting?name=       one meeting with its body
//   POST   /xapi/company-os/meeting             create (no name) or update; renames when date/title change
//   DELETE /xapi/company-os/meeting?name=

routerAdd('GET', '/xapi/company-os/meetings', (e) => require(`${__hooks}/lib_routes_company_docs.js`).meetingsList(e));

routerAdd('GET', '/xapi/company-os/meeting', (e) => require(`${__hooks}/lib_routes_company_docs.js`).meetingGet(e));

routerAdd('POST', '/xapi/company-os/meeting', (e) => require(`${__hooks}/lib_routes_company_docs.js`).meetingSave(e));

routerAdd('DELETE', '/xapi/company-os/meeting', (e) => require(`${__hooks}/lib_routes_company_docs.js`).meetingDelete(e));

// ---- Full-repo browser (Knowledge > Repo tab; read/download only) ----------
// money/** requires admin (payslips, cap table), everything else editor,
// the same rule the asset route applies.

routerAdd('GET', '/xapi/company-os/tree', (e) => require(`${__hooks}/lib_routes_company_docs.js`).treeGet(e));

routerAdd('GET', '/xapi/company-os/raw', (e) => require(`${__hooks}/lib_routes_company_docs.js`).rawGet(e));

routerAdd('GET', '/xapi/company-os/download', (e) => require(`${__hooks}/lib_routes_company_docs.js`).downloadGet(e));

// ---- App-authored repo documents (Knowledge > Notes, Knowledge > SOPs) -------
// Kinds live in lib_company_docs.REPO_DOC_KINDS: note -> note/, sop ->
// operations/sops/. Single-doc reads go through /xapi/company-os/doc (both
// folders are whitelisted).
//
//   GET    /xapi/company-os/repo-docs?kind=     list with metadata + excerpt
//   POST   /xapi/company-os/repo-doc            {kind, name?, title, content, meta?}
//   DELETE /xapi/company-os/repo-doc?kind=&name=

routerAdd('GET', '/xapi/company-os/repo-docs', (e) => require(`${__hooks}/lib_routes_company_docs.js`).repoDocsList(e));

routerAdd('POST', '/xapi/company-os/repo-doc', (e) => require(`${__hooks}/lib_routes_company_docs.js`).repoDocSave(e));

routerAdd('DELETE', '/xapi/company-os/repo-doc', (e) => require(`${__hooks}/lib_routes_company_docs.js`).repoDocDelete(e));

routerAdd('GET', '/xapi/crm/pipeline', (e) => require(`${__hooks}/lib_routes_company_docs.js`).crmPipeline(e));

routerAdd('POST', '/xapi/crm/import', (e) => require(`${__hooks}/lib_routes_company_docs.js`).crmImport(e));
