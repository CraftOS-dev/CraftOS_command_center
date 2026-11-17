/// <reference path="../pb_data/types.d.ts" />
/**
 * Agent operations + a few app-wide routes.
 *
 * The agent-facing verbs (`a2app <app> <module> <op> --param value` (`a2app <app> --find <op>` names the module of an operation)) are
 * declared in operations.json and each has one literal /api/ops/<domain>/<verb>
 * route at the bottom of this file (the validation gate matches every declared
 * op to its routerAdd by exact method + path). All of them run
 * lib_agent_ops.run, which types the params and executes the SAME handler the
 * matching /xapi UI route uses, so an agent and a person get identical rules.
 * Adding a user-facing feature means adding its op here, in operations.json and
 * in lib_agent_ops.js.
 */

/**
 * GET /xapi/config — returns app configuration for the frontend.
 * Accessible without authentication so the frontend can determine authMode
 * before showing the login gate.
 */
routerAdd('GET', '/xapi/config', (e) => {
  var authMode = 'none';
  try {
    var manifest = JSON.parse(
      toString($os.readFile($filepath.join(__hooks, '..', '..', 'manifest.json')))
    );
    authMode = String(manifest.authMode || 'none');
  } catch {
    authMode = 'none';
  }
  return e.json(200, { authMode: authMode });
});

/**
 * Company OS sync status. The company OS GitHub repo is cloned at
 * <app>/data/company_os; these routes report how in-sync that copy is with the
 * remote so the Mission page can show a sync badge.
 *
 * GET  /xapi/company-os/status — local git state only (no network)
 * POST /xapi/company-os/sync   — FULL two-way sync (admin): stage + commit
 *                                local changes, rebase onto the remote, push,
 *                                then fresh state. A pull conflict aborts the
 *                                rebase and reports, leaving the tree as-is.
 */
routerAdd('GET', '/xapi/company-os/status', (e) => require(`${__hooks}/lib_routes_ops.js`).companyOsStatus(e));

routerAdd('POST', '/xapi/company-os/sync', (e) => require(`${__hooks}/lib_routes_ops.js`).companyOsSync(e));

/**
 * POST /xapi/github-stars/sync — run the GitHub stars sync on demand (the
 * scheduler otherwise runs it hourly). Fetches the live star count directly
 * from GitHub and stores a fresh snapshot.
 */
routerAdd('POST', '/xapi/github-stars/sync', (e) => require(`${__hooks}/lib_routes_ops.js`).githubStarsSync(e));

/**
 * GET /xapi/mission/visitors — unique visitor locations from PostHog for the
 * Mission globe. Cached 15 min in app_settings; degrades to an empty set when
 * PostHog/the bridge is unavailable. See lib_visitors.js.
 */
routerAdd('GET', '/xapi/mission/visitors', (e) => require(`${__hooks}/lib_routes_ops.js`).visitors(e));

// ---- Agent operations (declared in operations.json) ---------------------------
routerAdd('GET', '/api/ops/mission/overview', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/mission/visitors', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/priorities/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/priorities/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/priorities/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/priorities/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/priorities/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/announcements/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/announcements/set', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/announcements/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/calendar/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/calendar/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/calendar/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/calendar/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/objectives/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/objectives/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/objectives/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/objectives/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/objectives/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/key-results/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/key-results/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/key-results/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/key-results/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/key-results/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/roadmap/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/roadmap/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/roadmap/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/roadmap/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/roadmap/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/diagrams/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/diagrams/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/diagrams/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/diagrams/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/diagrams/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/team/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/team/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/team/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/team/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/team/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/candidates/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/candidates/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/candidates/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/candidates/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/candidates/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/products/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/products/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/products/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/products/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/products/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/sprint/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/sprint/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/sprint/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/sprint/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/sprint/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/experiments/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/experiments/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/experiments/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/experiments/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/experiments/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/cycles/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/cycles/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/cycles/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/cycles/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/cycles/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/cycles/check', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/cycle-items/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/cycle-items/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/cycle-items/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/cycle-items/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/cycle-items/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/github/overview', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/github/issues', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/github/pulls', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/github/issue-state', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/content/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/content/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/content/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/content/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/content/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/content/repurpose', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/research/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/research/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/research/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/research/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/research/run', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/research/runs', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/research/report', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/research/promote', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/sns/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/sns/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/sns/sync', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/todo/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/todo/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/todo/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/todo/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/todo/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/compliance/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/compliance/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/compliance/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/compliance/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/compliance/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/support/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/support/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/support/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/support/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/support/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/dataroom/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/dataroom/sync', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/metrics/dashboard', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/metrics/refresh', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/meetings/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/meetings/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/meetings/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/meetings/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/meetings/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/cashflow/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/cashflow/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/cashflow/summary', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/cashflow/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/cashflow/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/cashflow/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/revenue/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/revenue/sync', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/accounts/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/accounts/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/accounts/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/accounts/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/accounts/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/llm-costs/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/llm-costs/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/llm-costs/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/llm-costs/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/llm-costs/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/invoices/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/invoices/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/invoices/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/invoices/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/invoices/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/investor-updates/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/investor-updates/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/investor-updates/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/investor-updates/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/investor-updates/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/reimbursements/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/reimbursements/submit', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/reimbursements/decide', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/reimbursements/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/captable/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/payroll/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/plan/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/crm/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/crm/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/crm/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/crm/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/crm/pipeline', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/crm/import', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/notes/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/notes/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/notes/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/notes/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/notes/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/sops/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/sops/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/sops/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/sops/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/sops/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/repo/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/repo/read', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/digests/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/digests/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/digests/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/digests/generate', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/qa/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/qa/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/qa/ask', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/qa/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/company-os/status', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/company-os/sync', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/workflows/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/workflows/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/workflows/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/workflows/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/workflows/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/workflows/trigger', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/workflow-runs/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/workflow-runs/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/workflow-runs/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/workflow-runs/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/loops/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/loops/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/loops/start', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/loops/create', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/loops/edit', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/loop-runs/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/loop-runs/get', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/loop-runs/advance', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/loop-runs/approve', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/loop-runs/cancel', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/loop-runs/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/activity/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/activity/log', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/activity/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/settings/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/settings/set', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('DELETE', '/api/ops/settings/delete', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/sync-jobs/list', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/sync-jobs/update', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/github-stars/sync', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('GET', '/api/ops/integrations/status', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/uploads/add', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/attachments/add', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
routerAdd('POST', '/api/ops/attachments/remove', (e) => require(`${__hooks}/lib_agent_ops.js`).run(e));
