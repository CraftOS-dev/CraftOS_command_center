/// <reference path="../pb_data/types.d.ts" />
/**
 * Per-collection CRUD config — a faithful port of the V1 FastAPI routers:
 * paths (single-segment only; nested/LLM routes live in their own files),
 * role gating, list filters, upserts, guards, cascades. Read by lib_crud.js.
 *
 * roles: pending < viewer < editor < operator < admin (null = public).
 */
function q(e) { try { return e.requestInfo().query || {}; } catch { return {}; } }
function qstr(e, k) { const v = q(e)[k]; return v === undefined || v === null ? '' : String(v); }
function qint(e, k, d) { const v = q(e)[k]; const n = Number(v); return isNaN(n) ? d : n; }

const byBase = {
  // -------- Mission-ish --------
  priorities: {
    coll: 'priorities', roles: { list: 'viewer', get: 'viewer', create: 'editor', update: 'editor', del: 'editor' },
    sort: 'order_idx',
  },
  announcements: {
    coll: 'announcements', roles: { list: 'viewer', create: 'editor', del: 'editor' },
    sort: '-for_date', upsertKey: 'for_date', skip: { get: true, update: true },
    list: (e) => ({ sort: '-for_date', limit: qint(e, 'limit', 7) }),
  },

  // -------- Strategy --------
  objectives: {
    coll: 'objectives', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    cascade: (e, U, rec) => {
      const krs = e.app.findRecordsByFilter('key_results', 'objective_id = {:o}', '', 0, 0, { o: rec.id }).filter(Boolean);
      for (const k of krs) e.app.delete(k);
    },
  },
  'key-results': {
    coll: 'key_results', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    sort: 'created',
    list: (e, U) => { const o = qstr(e, 'objective_id'); return o ? { filter: 'objective_id = {:o}', params: { o: o }, sort: 'created' } : { sort: 'created' }; },
  },
  roadmap: {
    coll: 'roadmap_items', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    // No product_id query -> company roadmap (product_id empty); else that product.
    // PocketBase does NOT match an empty-string value through a bound param
    // ({:p}=''), so the company case uses a literal `product_id = ''` filter.
    list: (e) => {
      const p = qstr(e, 'product_id');
      return p
        ? { filter: 'product_id = {:p}', params: { p: p }, sort: 'created' }
        : { filter: "product_id = ''", params: {}, sort: 'created' };
    },
  },
  diagrams: {
    coll: 'diagram_refs', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
  },

  // -------- People --------
  'team-members': {
    // Roster management (invite / remove) is owner-only; profile + page edits
    // are owner-OR-self, which the generic role gate can't express, so update
    // is handled in people_ext.pb.js (PUT /xapi/team-members/{id}).
    coll: 'team_members', roles: { list: 'editor', get: 'editor', create: 'admin', del: 'admin' },
    sort: 'created', skip: { update: true },
  },
  candidates: {
    coll: 'candidates', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    sort: 'created',
    beforeSave: (e, U, rec, data, isCreate, before) => {
      if (isCreate) { if (!data.stage_changed_at) rec.set('stage_changed_at', U.nowIso()); return; }
      if (data.stage !== undefined && before && before.stage !== data.stage) rec.set('stage_changed_at', U.nowIso());
    },
    afterSave: (e, U, rec, isCreate, before) => {
      if (isCreate || !before) return;
      const stage = U.str(rec.get('stage'));
      if ((stage === 'hired' || stage === 'rejected') && before.stage !== stage) {
        U.activity(e.app, {
          actor: 'system', kind: 'people.candidate.' + stage, target: U.str(rec.get('name')),
          summary: U.str(rec.get('name')) + ' moved to ' + stage, status: stage === 'hired' ? 'success' : 'info',
        });
      }
    },
  },

  // -------- Product --------
  products: {
    coll: 'products', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    sort: 'created',
    guardDelete: (e, U, rec) => {
      const s = e.app.findRecordsByFilter('sprint_items', 'product_id = {:p}', '', 1, 0, { p: rec.id }).filter(Boolean);
      const x = e.app.findRecordsByFilter('experiments', 'product_id = {:p}', '', 1, 0, { p: rec.id }).filter(Boolean);
      if (s.length || x.length) return 'Product still has sprint items or experiments; reassign or delete them first.';
      return null;
    },
  },
  'sprint-items': {
    coll: 'sprint_items', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    sort: 'order_idx',
    list: (e, U) => { const p = qstr(e, 'product_id'); return p ? { filter: 'product_id = {:p}', params: { p: p }, sort: 'order_idx' } : { sort: 'order_idx' }; },
  },
  experiments: {
    coll: 'experiments', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    sort: '-created',
    list: (e, U) => { const p = qstr(e, 'product_id'); return p ? { filter: 'product_id = {:p}', params: { p: p }, sort: '-created' } : { sort: '-created' }; },
  },

  // -------- Growth (repurpose in growth_ext.pb.js) --------
  content: {
    coll: 'content_items', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    sort: '-created',
  },

  // -------- Money (admin) --------
  accounts: {
    coll: 'accounts', roles: { list: 'admin', get: 'admin', create: 'admin', update: 'admin', del: 'admin' },
    sort: '-period_month',
    beforeSave: (e, U, rec, data) => {
      const cash = U.num(rec.get('cash_balance')), burn = U.num(rec.get('monthly_burn'));
      rec.set('runway_months', burn > 0 ? Math.round((cash / burn) * 10) / 10 : 0);
    },
  },
  revenues: {
    coll: 'revenues', roles: { list: 'admin' }, sort: '-period_month',
    skip: { get: true, create: true, update: true, del: true },
  },
  'llm-costs': {
    coll: 'llm_cost_entries', roles: { list: 'admin', get: 'admin', create: 'admin', update: 'admin', del: 'admin' },
    sort: '-period_month',
  },
  invoices: {
    coll: 'invoices', roles: { list: 'admin', get: 'admin', create: 'admin', update: 'admin', del: 'admin' },
    sort: '-created',
  },
  'cash-flow': {
    coll: 'cash_flow_entries', roles: { list: 'admin', get: 'admin', create: 'admin', update: 'admin', del: 'admin' },
    // Keep both currencies populated so the Money page USD/JPY toggle works.
    // The entered `amount` is interpreted in `currency` (default USD). A JPY
    // entry stores its yen as amount_jpy and converts to the canonical USD
    // `amount` at the current rate; a USD entry back-fills amount_jpy.
    beforeSave: (e, U, rec, data, isCreate) => {
      let jpyPerUsd = 150;
      try {
        const fx = require(`${__hooks}/lib_revenue.js`).fxRates(e.app);
        const u = fx && Number(fx.jpy);
        if (u && isFinite(u) && u > 0) jpyPerUsd = Math.round((1 / u) * 100) / 100;
      } catch (err) { /* keep default */ }
      const ccy = String(U.str(rec.get('currency')) || 'USD').toUpperCase();
      if (isCreate && ccy === 'JPY') {
        // `amount` was typed in JPY -> store native JPY, convert to USD canonical.
        const jpy = U.num(rec.get('amount'), 0);
        rec.set('amount_jpy', jpy);
        rec.set('amount', Math.round((jpy / jpyPerUsd) * 100) / 100);
        rec.set('currency', 'JPY');
        rec.set('fx_rate', jpyPerUsd);
      } else {
        // USD create, or any edit: `amount` stays USD; keep amount_jpy in sync
        // using the entry's own rate (falls back to the current rate).
        const usd = U.num(rec.get('amount'), 0);
        const rate = U.num(rec.get('fx_rate'), 0) || jpyPerUsd;
        rec.set('amount_jpy', Math.round(usd * rate));
        if (!U.str(rec.get('currency'))) rec.set('currency', 'USD');
        if (!U.num(rec.get('fx_rate'), 0)) rec.set('fx_rate', jpyPerUsd);
      }
    },
    sort: '-occurred_at',
    list: (e, U) => {
      const kind = qstr(e, 'kind'); const limit = qint(e, 'limit', 0);
      return kind ? { filter: 'kind = {:k}', params: { k: kind }, sort: '-occurred_at', limit: limit } : { sort: '-occurred_at', limit: limit };
    },
  },
  'investor-updates': {
    coll: 'investor_updates', roles: { list: 'admin', get: 'admin', create: 'admin', update: 'admin', del: 'admin' },
    sort: '-period_month',
  },

  // -------- Operations (compliance; data-room in ops_ext.pb.js) --------
  'ops-tasks': {
    coll: 'ops_tasks', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    sort: 'created',
    list: (e, U) => {
      const s = qstr(e, 'status');
      return s ? { filter: 'status = {:s}', params: { s: s }, sort: 'created' } : { sort: 'created' };
    },
  },
  'compliance-items': {
    coll: 'compliance_items', roles: { list: 'admin', get: 'admin', create: 'admin', update: 'admin', del: 'admin' },
    sort: '-created',
  },
  'support-cases': {
    coll: 'support_cases', roles: { list: 'admin', get: 'admin' },
    sort: '-reported_date', skip: { create: true, update: true, del: true },
  },

  // -------- Relationships (mirror of the six CRM workbooks; writes go
  // through crm_write.pb.js so the workbook stays the source of truth) ------
  'crm-records': {
    coll: 'crm_records', roles: { list: 'editor', get: 'editor' },
    sort: 'record_id', skip: { create: true, update: true, del: true },
    list: (e) => {
      const t = qstr(e, 'track');
      return t ? { filter: 'track = {:t}', params: { t: t }, sort: 'record_id' } : { sort: 'record_id' };
    },
  },

  // -------- Money mirrors (cap table / payroll / reimbursements / plan) ----
  'cap-table': {
    coll: 'cap_table_entries', roles: { list: 'admin' },
    sort: 'created', skip: { get: true, create: true, update: true, del: true },
  },
  payroll: {
    coll: 'payroll_entries', roles: { list: 'admin' },
    sort: '-period', skip: { get: true, create: true, update: true, del: true },
  },
  reimbursements: {
    coll: 'reimbursement_entries', roles: { list: 'admin' },
    sort: '-submitted', skip: { get: true, create: true, update: true, del: true },
  },
  'financial-plan': {
    coll: 'financial_plan', roles: { list: 'admin' },
    sort: 'month', skip: { get: true, create: true, update: true, del: true },
  },

  // -------- Knowledge (POST digests/qa are LLM ops -> knowledge_ext.pb.js) --------
  digests: {
    coll: 'knowledge_digests', roles: { list: 'editor', get: 'editor', del: 'editor' },
    sort: '-for_date', skip: { create: true, update: true },
  },
  qa: {
    coll: 'knowledge_qa', roles: { list: 'editor', get: 'editor', del: 'editor' },
    sort: '-asked_at', skip: { create: true, update: true },
  },

  // -------- Activity --------
  activity: {
    coll: 'activity_log', roles: { list: 'admin', get: 'admin', create: 'editor', del: 'admin' },
    sort: '-created', skip: { update: true },
    list: (e, U) => {
      const qq = q(e); const parts = []; const params = {};
      if (qq.kind) { parts.push('kind = {:kind}'); params.kind = String(qq.kind); }
      if (qq.actor) { parts.push('actor = {:actor}'); params.actor = String(qq.actor); }
      if (qq.status) { parts.push('status = {:status}'); params.status = String(qq.status); }
      return { filter: parts.join(' && '), params: params, sort: '-created', limit: qint(e, 'limit', 50) };
    },
  },

  // -------- Workflows (trigger in workflows_ext.pb.js) --------
  workflows: {
    coll: 'workflows', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    sort: 'created', upsertKey: 'key',
    guardDelete: (e, U, rec) => (rec.get('is_builtin') === true ? 'Built-in workflows cannot be deleted.' : null),
  },
  'workflow-runs': {
    coll: 'workflow_runs', roles: { list: 'editor', get: 'editor', update: 'editor', del: 'editor' },
    sort: '-started_at', skip: { create: true },
    list: (e, U) => {
      const qq = q(e); const parts = []; const params = {};
      if (qq.status) { parts.push('status = {:status}'); params.status = String(qq.status); }
      if (qq.workflow_key) { parts.push('workflow_key = {:wk}'); params.wk = String(qq.workflow_key); }
      return { filter: parts.join(' && '), params: params, sort: '-started_at', limit: qint(e, 'limit', 50) };
    },
  },

  // -------- Development cycles (Product > Development Cycle) --------
  // The fixed release checklist every cycle carries: the team's Notion
  // template, seeded per-cycle on create ({version} substituted).
  'dev-cycles': {
    coll: 'dev_cycles', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    sort: '-created',
    list: (e) => {
      const p = qstr(e, 'product_id');
      return p ? { filter: 'product_id = {:p}', params: { p: p }, sort: '-created' } : { sort: '-created' };
    },
    beforeSave: (e, U, rec, data, isCreate) => {
      const RELEASE_TEMPLATE = [
        'Fully test {version}',
        'Update AGENT.md',
        'Update README',
        'Check versioning, API key leak',
        'Rebase from main',
        'Merge to dev',
        'Run time profiler and token profiler',
        'Merge to Staging',
        'Hard-onboarding check',
        'Clean installation & test',
        'Update documentation',
        'Merge to Main',
        'Build release',
        'Release Note',
        'Post release note',
      ];
      if (isCreate) {
        if (!U.str(rec.get('version'))) throw new BadRequestError('Version is required');
        if (!U.str(rec.get('status'))) rec.set('status', 'active');
        if (!U.str(rec.get('started_at'))) rec.set('started_at', U.nowIso());
        let existing = [];
        try { existing = JSON.parse(String(rec.get('release_checklist') || '[]')) || []; } catch (err) { existing = []; }
        if (!Array.isArray(existing) || existing.length === 0) {
          const v = U.str(rec.get('version'));
          rec.set('release_checklist', RELEASE_TEMPLATE.map(function (t, i) {
            return { id: 's' + (i + 1), title: t.replace('{version}', v), done: false };
          }));
        }
      } else if (U.str(rec.get('status')) === 'released' && !U.str(rec.get('released_at'))) {
        rec.set('released_at', U.nowIso());
      }
    },
  },
  'cycle-items': {
    coll: 'cycle_items', roles: { list: 'editor', get: 'editor', create: 'editor', update: 'editor', del: 'editor' },
    sort: 'order_idx',
    list: (e) => {
      const c = qstr(e, 'cycle_id');
      return c ? { filter: 'cycle_id = {:c}', params: { c: c }, sort: 'order_idx' } : { sort: 'order_idx' };
    },
  },

  // -------- Operating loops (mirror of operations/operating-loops/*.md;
  // writes go through loops_ext.pb.js so the md files stay source of truth) --
  loops: {
    coll: 'loops', roles: { list: 'editor', get: 'editor' },
    sort: 'number', skip: { create: true, update: true, del: true },
  },
  'loop-runs': {
    coll: 'loop_runs', roles: { list: 'editor', get: 'editor', del: 'editor' },
    sort: '-created', skip: { create: true, update: true },
    list: (e, U) => {
      const qq = q(e); const parts = []; const params = {};
      if (qq.status) { parts.push('status = {:status}'); params.status = String(qq.status); }
      if (qq.loop_key) { parts.push('loop_key = {:lk}'); params.lk = String(qq.loop_key); }
      return { filter: parts.join(' && '), params: params, sort: '-created', limit: qint(e, 'limit', 50) };
    },
  },

  // -------- Settings / infra (admin) --------
  settings: {
    coll: 'app_settings', roles: { list: 'admin', get: 'admin', create: 'admin', update: 'admin', del: 'admin' },
    sort: 'key', upsertKey: 'key',
  },
  'sync-jobs': {
    coll: 'sync_jobs', roles: { list: 'admin', get: 'admin', create: 'admin', update: 'admin', del: 'admin' },
    sort: 'name',
  },
};

module.exports = { byBase };
