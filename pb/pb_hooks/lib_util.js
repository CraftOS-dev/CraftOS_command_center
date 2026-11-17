/// <reference path="../pb_data/types.d.ts" />
/**
 * Shared CRUD engine + serializers for CraftOS Command Center.
 * REQUIRE THIS INSIDE EACH HANDLER (Goja VMs are isolated per callback):
 *   const U = require(`${__hooks}/lib_util.js`);
 *
 * Serializers reproduce the V1 SQLAlchemy `to_dict()` output byte-for-byte
 * (camelCase keys, computed fields, defaults) so the transplanted frontend is
 * unchanged. Record ids are PocketBase strings; the frontend treats ids as
 * opaque (URLs + React keys only), so that is safe.
 */

// ---- case + coercion ------------------------------------------------------
function camelToSnake(s) {
  return String(s).replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
}
function normalizeBody(body) {
  const out = {};
  if (!body || typeof body !== 'object') return out;
  for (const k of Object.keys(body)) out[camelToSnake(k)] = body[k];
  return out;
}
function num(v, d) { const n = Number(v); return isNaN(n) ? (d || 0) : n; }
function str(v) { return v === null || v === undefined ? '' : String(v); }
function bool(v) { return v === true || v === 'true' || v === 1; }

// ---- dates ----------------------------------------------------------------
function iso(v) {
  if (!v) return null;
  let s = String(v);
  if (s === '') return null;
  s = s.replace(' ', 'T').replace('Z', '').replace(/\.\d+/, '');
  return s;
}
function nowIso() {
  return new Date().toISOString().replace('Z', '').replace(/\.\d+/, '');
}
function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

// ---- json field access ----------------------------------------------------
function jget(record, field, dflt) {
  try {
    const v = record.get(field);
    if (v === null || v === undefined || v === '') return dflt;
    if (typeof v === 'string') { try { return JSON.parse(v); } catch { return dflt; } }
    return v;
  } catch { return dflt; }
}

// ---- collection specs (writable field -> type) ----------------------------
// type: t=text, n=number, b=bool, j=json. Timestamps handled separately.
const SPEC = {
  app_state: { data: 'j' },
  ui_snapshot: {
    html_structure: 't', visible_text: 'j', input_values: 'j', component_state: 'j',
    current_view: 't', viewport: 'j', timestamp: 't',
  },
  ui_screenshot: { image_data: 't', width: 'n', height: 'n', timestamp: 't' },
  objectives: { title: 't', description: 't', owner: 't', period: 't', status: 't' },
  key_results: { objective_id: 't', title: 't', metric: 't', start_value: 'n', current_value: 'n', target_value: 'n', owner: 't' },
  roadmap_items: {
    title: 't', description: 't', quarter: 't', status: 't', owner: 't', target_date: 't',
    pos_x: 'n', pos_y: 'n', prerequisite_ids: 'j', product_id: 't', github_ref: 't',
  },
  diagram_refs: { name: 't', gdrive_file_id: 't', url: 't', description: 't', last_modified: 't' },
  team_members: {
    name: 't', role_title: 't', email: 't', discord_id: 't', focus: 't', status: 't', page: 't', avatar: 't',
    discord_msg_count_7d: 'n', discord_last_seen: 't', discord_daily_28d: 'j',
  },
  candidates: {
    name: 't', role: 't', stage: 't', next_action: 't', notes: 't', source: 't', email: 't',
    link: 't', salary_expectation: 't', rating: 'n', interview_date: 't', rejection_reason: 't',
    attachments: 'j', stage_changed_at: 't',
  },
  products: { name: 't', description: 't', github_repo: 't', roadmap_dividers: 'j' },
  sprint_items: { product_id: 't', title: 't', description: 't', status: 't', owner: 't', sprint: 't', estimate: 'n', order_idx: 'n', attachments: 'j' },
  ops_tasks: { title: 't', description: 't', status: 't', owner: 't', priority: 't', due_date: 't', order_idx: 'n', attachments: 'j' },
  experiments: { product_id: 't', name: 't', hypothesis: 't', status: 't', metric: 't', result: 't', decided_at: 't', owner: 't', attachments: 'j' },
  content_items: { title: 't', channel: 't', status: 't', publish_date: 't', owner: 't', url: 't', summary: 't', body: 't', parent_id: 't', source: 't', performance: 'j' },
  accounts: { period_month: 't', cash_balance: 'n', monthly_burn: 'n', runway_months: 'n', notes: 't' },
  revenues: { period_month: 't', mrr: 'n', arr: 'n', new_revenue: 'n', churn: 'n', expansion: 'n', customer_count: 'n', synced_at: 't' },
  llm_cost_entries: { period_month: 't', vendor: 't', model: 't', cost: 'n', tokens: 'n', notes: 't' },
  invoices: { counterparty: 't', amount: 'n', due_date: 't', status: 't', invoice_number: 't', notes: 't' },
  cash_flow_entries: { occurred_at: 't', kind: 't', amount: 'n', category: 't', description: 't', currency: 't', amount_jpy: 'n', fx_rate: 'n' },
  investor_updates: { period_month: 't', title: 't', draft_md: 't', highlights: 't', asks: 't', status: 't', sent_at: 't' },
  compliance_items: { name: 't', category: 't', status: 't', due_date: 't', owner: 't', notes: 't' },
  gdrive_data_room_items: { file_id: 't', name: 't', mime_type: 't', web_view_link: 't', modified_at: 't', size_bytes: 'n', parent_id: 't', synced_at: 't' },
  knowledge_digests: { for_date: 't', content_md: 't', sources_json: 'j' },
  knowledge_qa: { question: 't', answer_md: 't', citations_json: 'j', asked_by: 't', asked_at: 't' },
  activity_log: { actor: 't', kind: 't', target: 't', summary: 't', payload: 'j', status: 't' },
  workflows: { key: 't', name: 't', description: 't', category: 't', side_effects: 't', inline: 'b', enabled: 'b', is_builtin: 'b' },
  workflow_runs: { workflow_id: 't', workflow_key: 't', triggered_by: 't', status: 't', input_payload: 'j', output_payload: 'j', result_md: 't', error: 't', started_at: 't', finished_at: 't' },
  app_settings: { key: 't', value: 't', description: 't' },
  sync_jobs: { name: 't', interval_min: 'n', enabled: 'b', last_run_at: 't', last_status: 't', last_error: 't' },
  integration_status_cache: { integration_id: 't', connected: 'b', last_checked: 't' },
  announcements: { for_date: 't', content: 't', author: 't' },
  repo_star_snapshots: { repo: 't', stars: 'n', recorded_at: 't' },
  priorities: { title: 't', note: 't', completed: 'b', order_idx: 'n', owner: 't' },
  research_topics: { name: 't', keywords: 't', notes: 't', last_run_at: 't' },
  research_runs: { topic_id: 't', status: 't', stage: 't', summary: 't', report_md: 't', sources: 'j', metrics: 'j', error: 't', finished_at: 't' },
  memberships: { user_id: 't', resource_type: 't', resource_id: 't', role: 't', invite_code: 't' },
  invites: { code: 't', resource_type: 't', resource_id: 't', default_role: 't', created_by: 't', is_active: 'b', max_uses: 'n', use_count: 'n' },
  meta: { key: 't', value: 't' },
  // Company-OS mirrors (imported from repo workbooks; read-only in the app)
  crm_records: {
    track: 't', record_id: 't', name: 't', organization: 't', role: 't', market: 't', priority: 't',
    status: 't', contact_path: 't', source_url: 't', secondary_url: 't', qual_score: 'n',
    evidence_score: 'n', reach_score: 'n', outreach_channel: 't', warm_path: 't', why_fit: 't',
    owner: 't', verified_date: 't', next_review_date: 't', last_contact: 't', outcome: 't',
    next_action: 't', next_action_date: 't',
    email: 't', do_not_contact: 't', notes: 't', extra: 'j', source_file: 't', imported_at: 't',
  },
  support_cases: {
    case_id: 't', account_id: 't', product: 't', reported_date: 't', problem: 't', priority: 't',
    owner: 't', status: 't', next_action: 't', due_date: 't', resolution: 't', source: 't',
    evidence_date: 't', imported_at: 't',
  },
  cap_table_entries: {
    kind: 't', holder: 't', entity_type: 't', category: 't', common: 'n', seed_pref: 'n',
    options_fd: 'n', warrants_fd: 'n', total_basic: 'n', pct_basic: 'n', total_fd: 'n', pct_fd: 'n',
    notes: 't', label: 't', value_text: 't', value_num: 'n', imported_at: 't',
  },
  payroll_entries: {
    period: 't', employee: 't', pay_date: 't', base_salary: 'n', allowance: 'n', total_earnings: 'n',
    income_tax: 'n', resident_tax: 'n', social_insurance: 'n', total_deductions: 'n', net_pay: 'n',
    currency: 't', notes: 't', file: 't', imported_at: 't',
  },
  reimbursement_entries: {
    claim_key: 't', employee: 't', department: 't', submitted: 't', period: 't', purpose: 't',
    total: 'n', currency: 't', status: 't', items: 'j', file: 't', imported_at: 't',
    origin: 't', receipts: 'j', notes: 't', approved_by: 't', decided_at: 't',
    decision_note: 't', cash_flow_id: 't',
  },
  financial_plan: {
    kind: 't', month: 't', mrr_usd: 'n', revenue_jpy: 'n', cost_of_sales: 'n', gross_profit: 'n',
    personnel: 'n', statutory: 'n', professional: 'n', business_operating: 'n', total_opex: 'n',
    op_profit: 'n', vc_funding: 'n', interest: 'n', net_cash_flow: 'n', opening_cash: 'n',
    name: 't', value: 't', unit: 't', source: 't', status: 't', imported_at: 't',
  },
  loops: {
    loop_key: 't', number: 'n', name: 't', agent: 't', activation: 't', activation_condition: 't',
    cadence: 'j', state_refs: 'j', steps: 'j', layout: 'j', instruction: 't', body_md: 't',
    source_file: 't', next_due_at: 't', imported_at: 't',
  },
  dev_cycles: {
    product_id: 't', version: 't', status: 't', due_date: 't', owner: 't', notes: 't',
    release_checklist: 'j', attachments: 'j', started_at: 't', released_at: 't',
  },
  cycle_items: {
    cycle_id: 't', product_id: 't', title: 't', kind: 't', priority: 't', status: 't',
    assignee: 't', notes: 't', attachments: 'j', order_idx: 'n',
  },
  loop_runs: {
    loop_id: 't', loop_key: 't', loop_name: 't', scope: 't', status: 't', current_step: 't',
    step_index: 'n', step_states: 'j', approvals: 'j', result_md: 't', error: 't',
    triggered_by: 't', started_at: 't', finished_at: 't', advanced_at: 't',
  },
};

function setFields(record, coll, dataSnake) {
  const spec = SPEC[coll] || {};
  for (const f of Object.keys(spec)) {
    if (!(f in dataSnake)) continue;
    const v = dataSnake[f];
    const t = spec[f];
    if (t === 'n') record.set(f, num(v));
    else if (t === 'b') record.set(f, bool(v));
    else if (t === 'j') record.set(f, v === undefined ? null : v);
    else record.set(f, str(v));
  }
}

// ---- serializers ----------------------------------------------------------
function base(app, r) { return { id: r.id, createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')) }; }

const S = {
  objectives: function (app, r) {
    const krs = app.findRecordsByFilter('key_results', 'objective_id = {:oid}', 'created', 0, 0, { oid: r.id })
      .filter(Boolean).map((k) => S.key_results(app, k));
    let progress = 0;
    if (krs.length) progress = Math.round(krs.reduce((a, k) => a + k.progress, 0) / krs.length);
    return {
      id: r.id, title: r.get('title'), description: str(r.get('description')), owner: str(r.get('owner')),
      period: str(r.get('period')) || '', status: str(r.get('status')) || 'active', progress: progress,
      keyResults: krs, createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  key_results: function (app, r) {
    const sv = num(r.get('start_value')), cv = num(r.get('current_value')), tv = num(r.get('target_value'));
    const span = tv - sv, done = cv - sv;
    const progress = span === 0 ? 0 : Math.max(0, Math.min(100, Math.trunc((done / span) * 100)));
    return {
      id: r.id, objectiveId: str(r.get('objective_id')) || null, title: r.get('title'), metric: str(r.get('metric')),
      startValue: sv, currentValue: cv, targetValue: tv, progress: progress, owner: str(r.get('owner')),
      createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  roadmap_items: function (app, r) {
    return {
      id: r.id, title: r.get('title'), description: str(r.get('description')), quarter: str(r.get('quarter')) || '',
      status: str(r.get('status')) || 'planned', owner: str(r.get('owner')), targetDate: str(r.get('target_date')),
      posX: num(r.get('pos_x')), posY: num(r.get('pos_y')), prerequisiteIds: jget(r, 'prerequisite_ids', []),
      productId: str(r.get('product_id')) || null, githubRef: str(r.get('github_ref')),
      createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  diagram_refs: function (app, r) {
    const gid = str(r.get('gdrive_file_id'));
    return {
      id: r.id, name: r.get('name'), gdriveFileId: gid, url: str(r.get('url')), description: str(r.get('description')),
      embedUrl: gid ? ('https://drive.google.com/file/d/' + gid + '/preview') : (str(r.get('url')) || ''),
      lastModified: str(r.get('last_modified')), createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  team_members: function (app, r) {
    return {
      id: r.id, name: r.get('name'), roleTitle: str(r.get('role_title')), email: str(r.get('email')),
      discordId: str(r.get('discord_id')), focus: str(r.get('focus')), status: str(r.get('status')) || 'active',
      page: str(r.get('page')), avatar: str(r.get('avatar')),
      discordMsgCount7d: num(r.get('discord_msg_count_7d')), discordLastSeen: str(r.get('discord_last_seen')),
      discordDaily28d: jget(r, 'discord_daily_28d', []), createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  candidates: function (app, r) {
    return {
      id: r.id, name: r.get('name'), role: str(r.get('role')), stage: str(r.get('stage')) || 'applied',
      nextAction: str(r.get('next_action')), notes: str(r.get('notes')), source: str(r.get('source')),
      email: str(r.get('email')), link: str(r.get('link')), salaryExpectation: str(r.get('salary_expectation')),
      rating: num(r.get('rating')), interviewDate: str(r.get('interview_date')), rejectionReason: str(r.get('rejection_reason')),
      attachments: jget(r, 'attachments', []), stageChangedAt: iso(r.get('stage_changed_at')),
      createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  products: function (app, r) {
    return {
      id: r.id, name: r.get('name'), description: str(r.get('description')), githubRepo: str(r.get('github_repo')),
      roadmapDividers: jget(r, 'roadmap_dividers', []), createdAt: iso(r.get('created')),
    };
  },
  sprint_items: function (app, r) {
    return {
      id: r.id, productId: str(r.get('product_id')) || null, title: r.get('title'), description: str(r.get('description')),
      status: str(r.get('status')) || 'backlog', owner: str(r.get('owner')), sprint: str(r.get('sprint')),
      estimate: num(r.get('estimate')), orderIdx: num(r.get('order_idx')), attachments: jget(r, 'attachments', []),
      createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  ops_tasks: function (app, r) {
    return {
      id: r.id, title: r.get('title'), description: str(r.get('description')),
      status: str(r.get('status')) || 'todo', owner: str(r.get('owner')),
      priority: str(r.get('priority')) || 'medium', dueDate: str(r.get('due_date')),
      orderIdx: num(r.get('order_idx')), attachments: jget(r, 'attachments', []),
      createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  experiments: function (app, r) {
    return {
      id: r.id, productId: str(r.get('product_id')) || null, name: r.get('name'), hypothesis: str(r.get('hypothesis')),
      status: str(r.get('status')) || 'planned', metric: str(r.get('metric')), result: str(r.get('result')),
      decidedAt: str(r.get('decided_at')), owner: str(r.get('owner')), attachments: jget(r, 'attachments', []),
      createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  content_items: function (app, r) {
    return {
      id: r.id, title: r.get('title'), channel: str(r.get('channel')) || 'blog', status: str(r.get('status')) || 'idea',
      publishDate: str(r.get('publish_date')), owner: str(r.get('owner')), url: str(r.get('url')), summary: str(r.get('summary')),
      body: str(r.get('body')), parentId: str(r.get('parent_id')) || null, source: str(r.get('source')),
      performance: jget(r, 'performance', null), createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  accounts: function (app, r) {
    return {
      id: r.id, periodMonth: r.get('period_month'), cashBalance: num(r.get('cash_balance')), monthlyBurn: num(r.get('monthly_burn')),
      runwayMonths: num(r.get('runway_months')), notes: str(r.get('notes')), createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  revenues: function (app, r) {
    return {
      id: r.id, periodMonth: r.get('period_month'), mrr: num(r.get('mrr')), arr: num(r.get('arr')), newRevenue: num(r.get('new_revenue')),
      churn: num(r.get('churn')), expansion: num(r.get('expansion')), customerCount: num(r.get('customer_count')), syncedAt: iso(r.get('synced_at')),
    };
  },
  llm_cost_entries: function (app, r) {
    return {
      id: r.id, periodMonth: r.get('period_month'), vendor: str(r.get('vendor')), model: str(r.get('model')),
      cost: num(r.get('cost')), tokens: num(r.get('tokens')), notes: str(r.get('notes')), createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  invoices: function (app, r) {
    return {
      id: r.id, counterparty: r.get('counterparty'), amount: num(r.get('amount')), dueDate: str(r.get('due_date')),
      status: str(r.get('status')) || 'open', invoiceNumber: str(r.get('invoice_number')), notes: str(r.get('notes')),
      createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  cash_flow_entries: function (app, r) {
    return {
      id: r.id, occurredAt: str(r.get('occurred_at')), kind: str(r.get('kind')) || 'expense', amount: num(r.get('amount')),
      amountJpy: num(r.get('amount_jpy')), currency: str(r.get('currency')) || 'USD', fxRate: num(r.get('fx_rate')),
      category: str(r.get('category')) || 'other', description: str(r.get('description')), createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  investor_updates: function (app, r) {
    return {
      id: r.id, periodMonth: r.get('period_month'), title: str(r.get('title')), draftMd: str(r.get('draft_md')),
      highlights: str(r.get('highlights')), asks: str(r.get('asks')), status: str(r.get('status')) || 'draft', sentAt: str(r.get('sent_at')),
      createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  compliance_items: function (app, r) {
    return {
      id: r.id, name: r.get('name'), category: str(r.get('category')) || 'general', status: str(r.get('status')) || 'todo',
      dueDate: str(r.get('due_date')), owner: str(r.get('owner')), notes: str(r.get('notes')), createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  gdrive_data_room_items: function (app, r) {
    return {
      id: r.id, fileId: r.get('file_id'), name: str(r.get('name')), mimeType: str(r.get('mime_type')), webViewLink: str(r.get('web_view_link')),
      modifiedAt: str(r.get('modified_at')), sizeBytes: num(r.get('size_bytes')), parentId: str(r.get('parent_id')), syncedAt: iso(r.get('synced_at')),
    };
  },
  knowledge_digests: function (app, r) {
    return { id: r.id, forDate: r.get('for_date'), contentMd: str(r.get('content_md')), sources: jget(r, 'sources_json', []), createdAt: iso(r.get('created')) };
  },
  knowledge_qa: function (app, r) {
    return { id: r.id, question: r.get('question'), answerMd: str(r.get('answer_md')), citations: jget(r, 'citations_json', []), askedBy: str(r.get('asked_by')), askedAt: iso(r.get('asked_at')) };
  },
  activity_log: function (app, r) {
    return {
      id: r.id, actor: str(r.get('actor')) || 'system', kind: r.get('kind'), target: str(r.get('target')),
      summary: str(r.get('summary')), payload: jget(r, 'payload', {}), status: str(r.get('status')) || 'info', createdAt: iso(r.get('created')),
    };
  },
  workflows: function (app, r) {
    const se = str(r.get('side_effects'));
    return {
      id: r.id, key: r.get('key'), name: r.get('name'), description: str(r.get('description')), category: str(r.get('category')) || 'general',
      sideEffects: se ? se.split(',').filter((x) => x) : [], inline: bool(r.get('inline')), enabled: bool(r.get('enabled')),
      isBuiltin: bool(r.get('is_builtin')), createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  workflow_runs: function (app, r) {
    return {
      id: r.id, workflowId: str(r.get('workflow_id')) || null, workflowKey: str(r.get('workflow_key')), triggeredBy: str(r.get('triggered_by')),
      status: str(r.get('status')) || 'pending', inputPayload: jget(r, 'input_payload', {}), outputPayload: jget(r, 'output_payload', {}),
      resultMd: str(r.get('result_md')), error: str(r.get('error')), startedAt: iso(r.get('started_at')), finishedAt: iso(r.get('finished_at')),
    };
  },
  app_settings: function (app, r) {
    return { id: r.id, key: r.get('key'), value: str(r.get('value')), description: str(r.get('description')), updatedAt: iso(r.get('updated')) };
  },
  sync_jobs: function (app, r) {
    return {
      id: r.id, name: r.get('name'), intervalMin: num(r.get('interval_min')) || 60, enabled: bool(r.get('enabled')),
      lastRunAt: iso(r.get('last_run_at')), lastStatus: str(r.get('last_status')) || 'idle', lastError: str(r.get('last_error')), updatedAt: iso(r.get('updated')),
    };
  },
  integration_status_cache: function (app, r) {
    return { id: r.id, integrationId: r.get('integration_id'), connected: bool(r.get('connected')), lastChecked: iso(r.get('last_checked')) };
  },
  announcements: function (app, r) {
    return { id: r.id, forDate: r.get('for_date'), content: str(r.get('content')), author: str(r.get('author')), createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')) };
  },
  repo_star_snapshots: function (app, r) {
    return { id: r.id, repo: r.get('repo'), stars: num(r.get('stars')), recordedAt: iso(r.get('recorded_at')) };
  },
  priorities: function (app, r) {
    return {
      id: r.id, title: r.get('title'), note: str(r.get('note')), completed: bool(r.get('completed')), orderIdx: num(r.get('order_idx')),
      owner: str(r.get('owner')), createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  research_topics: function (app, r) {
    return {
      id: r.id, name: r.get('name'), keywords: str(r.get('keywords')), notes: str(r.get('notes')), lastRunAt: iso(r.get('last_run_at')),
      createdAt: iso(r.get('created')), updatedAt: iso(r.get('updated')),
    };
  },
  research_runs: function (app, r) {
    const src = jget(r, 'sources', {}) || {};
    return {
      id: r.id, topicId: str(r.get('topic_id')) || null, status: str(r.get('status')) || 'running', stage: str(r.get('stage')) || 'planning',
      summary: str(r.get('summary')), reportMd: str(r.get('report_md')), counts: src.counts || {}, items: src.items || {},
      metrics: jget(r, 'metrics', null), error: str(r.get('error')), createdAt: iso(r.get('created')), finishedAt: iso(r.get('finished_at')),
    };
  },
  crm_records: function (app, r) {
    return {
      id: r.id, track: str(r.get('track')), recordId: str(r.get('record_id')), name: str(r.get('name')),
      organization: str(r.get('organization')), role: str(r.get('role')), market: str(r.get('market')),
      priority: str(r.get('priority')), status: str(r.get('status')), contactPath: str(r.get('contact_path')),
      sourceUrl: str(r.get('source_url')), secondaryUrl: str(r.get('secondary_url')),
      qualScore: num(r.get('qual_score')), evidenceScore: num(r.get('evidence_score')), reachScore: num(r.get('reach_score')),
      outreachChannel: str(r.get('outreach_channel')), warmPath: str(r.get('warm_path')), whyFit: str(r.get('why_fit')),
      owner: str(r.get('owner')), verifiedDate: str(r.get('verified_date')), nextReviewDate: str(r.get('next_review_date')),
      lastContact: str(r.get('last_contact')), outcome: str(r.get('outcome')),
      nextAction: str(r.get('next_action')), nextActionDate: str(r.get('next_action_date')), email: str(r.get('email')),
      doNotContact: str(r.get('do_not_contact')), notes: str(r.get('notes')), extra: jget(r, 'extra', {}),
      sourceFile: str(r.get('source_file')), importedAt: str(r.get('imported_at')),
    };
  },
  support_cases: function (app, r) {
    return {
      id: r.id, caseId: str(r.get('case_id')), accountId: str(r.get('account_id')), product: str(r.get('product')),
      reportedDate: str(r.get('reported_date')), problem: str(r.get('problem')), priority: str(r.get('priority')),
      owner: str(r.get('owner')), status: str(r.get('status')) || 'open', nextAction: str(r.get('next_action')),
      dueDate: str(r.get('due_date')), resolution: str(r.get('resolution')), source: str(r.get('source')),
      evidenceDate: str(r.get('evidence_date')), importedAt: str(r.get('imported_at')),
    };
  },
  cap_table_entries: function (app, r) {
    return {
      id: r.id, kind: str(r.get('kind')) || 'holder', holder: str(r.get('holder')), entityType: str(r.get('entity_type')),
      category: str(r.get('category')), common: num(r.get('common')), seedPref: num(r.get('seed_pref')),
      optionsFd: num(r.get('options_fd')), warrantsFd: num(r.get('warrants_fd')), totalBasic: num(r.get('total_basic')),
      pctBasic: num(r.get('pct_basic')), totalFd: num(r.get('total_fd')), pctFd: num(r.get('pct_fd')),
      notes: str(r.get('notes')), label: str(r.get('label')), valueText: str(r.get('value_text')),
      valueNum: num(r.get('value_num')), importedAt: str(r.get('imported_at')),
    };
  },
  payroll_entries: function (app, r) {
    return {
      id: r.id, period: str(r.get('period')), employee: str(r.get('employee')), payDate: str(r.get('pay_date')),
      baseSalary: num(r.get('base_salary')), allowance: num(r.get('allowance')), totalEarnings: num(r.get('total_earnings')),
      incomeTax: num(r.get('income_tax')), residentTax: num(r.get('resident_tax')), socialInsurance: num(r.get('social_insurance')),
      totalDeductions: num(r.get('total_deductions')), netPay: num(r.get('net_pay')), currency: str(r.get('currency')) || 'JPY',
      notes: str(r.get('notes')), file: str(r.get('file')), importedAt: str(r.get('imported_at')),
    };
  },
  reimbursement_entries: function (app, r) {
    return {
      id: r.id, claimKey: str(r.get('claim_key')), employee: str(r.get('employee')), department: str(r.get('department')),
      submitted: str(r.get('submitted')), period: str(r.get('period')), purpose: str(r.get('purpose')),
      total: num(r.get('total')), currency: str(r.get('currency')) || 'JPY', status: str(r.get('status')) || 'submitted',
      items: jget(r, 'items', []), file: str(r.get('file')), importedAt: str(r.get('imported_at')),
      origin: str(r.get('origin')) || 'repo', receipts: jget(r, 'receipts', []), notes: str(r.get('notes')),
      approvedBy: str(r.get('approved_by')), decidedAt: str(r.get('decided_at')),
      decisionNote: str(r.get('decision_note')), cashFlowId: str(r.get('cash_flow_id')),
    };
  },
  financial_plan: function (app, r) {
    return {
      id: r.id, kind: str(r.get('kind')) || 'month', month: str(r.get('month')),
      mrrUsd: num(r.get('mrr_usd')), revenueJpy: num(r.get('revenue_jpy')), costOfSales: num(r.get('cost_of_sales')),
      grossProfit: num(r.get('gross_profit')), personnel: num(r.get('personnel')), statutory: num(r.get('statutory')),
      professional: num(r.get('professional')), businessOperating: num(r.get('business_operating')),
      totalOpex: num(r.get('total_opex')), opProfit: num(r.get('op_profit')), vcFunding: num(r.get('vc_funding')),
      interest: num(r.get('interest')), netCashFlow: num(r.get('net_cash_flow')), openingCash: num(r.get('opening_cash')),
      name: str(r.get('name')), value: str(r.get('value')), unit: str(r.get('unit')), source: str(r.get('source')),
      status: str(r.get('status')), importedAt: str(r.get('imported_at')),
    };
  },
  dev_cycles: function (app, r) {
    return {
      id: r.id, productId: str(r.get('product_id')) || null, version: str(r.get('version')),
      status: str(r.get('status')) || 'active', dueDate: str(r.get('due_date')), owner: str(r.get('owner')),
      notes: str(r.get('notes')), releaseChecklist: jget(r, 'release_checklist', []),
      attachments: jget(r, 'attachments', []),
      startedAt: str(r.get('started_at')), releasedAt: str(r.get('released_at')),
      createdAt: iso(r.get('created')),
    };
  },
  cycle_items: function (app, r) {
    return {
      id: r.id, cycleId: str(r.get('cycle_id')), productId: str(r.get('product_id')) || null,
      title: str(r.get('title')), kind: str(r.get('kind')) || 'feature',
      priority: str(r.get('priority')) || 'medium', status: str(r.get('status')) || 'todo',
      assignee: str(r.get('assignee')), notes: str(r.get('notes')), attachments: jget(r, 'attachments', []),
      orderIdx: num(r.get('order_idx')), createdAt: iso(r.get('created')),
    };
  },
  loops: function (app, r) {
    return {
      id: r.id, loopKey: str(r.get('loop_key')), number: num(r.get('number')), name: str(r.get('name')),
      agent: str(r.get('agent')), activation: str(r.get('activation')) || 'active',
      activationCondition: str(r.get('activation_condition')),
      cadence: jget(r, 'cadence', []), stateRefs: jget(r, 'state_refs', []), steps: jget(r, 'steps', []),
      layout: jget(r, 'layout', {}), instruction: str(r.get('instruction')), bodyMd: str(r.get('body_md')),
      sourceFile: str(r.get('source_file')), nextDueAt: str(r.get('next_due_at')),
      importedAt: str(r.get('imported_at')), updatedAt: iso(r.get('updated')),
    };
  },
  loop_runs: function (app, r) {
    return {
      id: r.id, loopId: str(r.get('loop_id')), loopKey: str(r.get('loop_key')), loopName: str(r.get('loop_name')),
      scope: str(r.get('scope')) || 'full', status: str(r.get('status')) || 'pending',
      currentStep: str(r.get('current_step')), stepIndex: num(r.get('step_index')),
      stepStates: jget(r, 'step_states', []), approvals: jget(r, 'approvals', []),
      resultMd: str(r.get('result_md')), error: str(r.get('error')), triggeredBy: str(r.get('triggered_by')),
      startedAt: str(r.get('started_at')), finishedAt: str(r.get('finished_at')), advancedAt: str(r.get('advanced_at')),
      createdAt: iso(r.get('created')),
    };
  },
};

function serialize(app, coll, r) {
  const fn = S[coll];
  return fn ? fn(app, r) : Object.assign(base(app, r), {});
}

// ---- CRUD engine ----------------------------------------------------------
function list(app, coll, filter, sort, params) {
  const rows = app.findRecordsByFilter(coll, filter || '', sort || '-created', 0, 0, params || {}).filter(Boolean);
  return rows.map((r) => serialize(app, coll, r));
}
function getById(app, coll, id) {
  const r = app.findRecordById(coll, id);
  return serialize(app, coll, r);
}
function create(app, coll, bodyCamel, preset) {
  const c = app.findCollectionByNameOrId(coll);
  const rec = new Record(c);
  const data = Object.assign(normalizeBody(bodyCamel), preset || {});
  setFields(rec, coll, data);
  app.save(rec);
  return serialize(app, coll, rec);
}
function update(app, coll, id, bodyCamel, preset) {
  const rec = app.findRecordById(coll, id);
  const data = Object.assign(normalizeBody(bodyCamel), preset || {});
  setFields(rec, coll, data);
  app.save(rec);
  return serialize(app, coll, rec);
}
function remove(app, coll, id) {
  const rec = app.findRecordById(coll, id);
  app.delete(rec);
}

// ---- misc helpers ---------------------------------------------------------
function safeBody(e) { try { return e.requestInfo().body || {}; } catch { return {}; } }

function activity(app, o) {
  try {
    const c = app.findCollectionByNameOrId('activity_log');
    const r = new Record(c);
    r.set('actor', str(o.actor) || 'system');
    r.set('kind', str(o.kind));
    r.set('target', str(o.target));
    r.set('summary', str(o.summary));
    r.set('payload', o.payload || {});
    r.set('status', str(o.status) || 'info');
    app.save(r);
  } catch (err) { console.log('[activity] ' + err); }
}

function getSetting(app, key, dflt) {
  try { return str(app.findFirstRecordByFilter('app_settings', 'key = {:k}', { k: key }).get('value')) || dflt; }
  catch { return dflt; }
}
function setSetting(app, key, value, description) {
  let r;
  try { r = app.findFirstRecordByFilter('app_settings', 'key = {:k}', { k: key }); }
  catch { r = new Record(app.findCollectionByNameOrId('app_settings')); r.set('key', key); }
  r.set('value', str(value));
  if (description !== undefined) r.set('description', str(description));
  app.save(r);
  return r;
}

// find-first-or-null (PB throws on no rows)
function firstOrNull(app, coll, filter, params) {
  try { return app.findFirstRecordByFilter(coll, filter, params || {}); } catch { return null; }
}

// Get the single row of a singleton collection, creating an empty one if absent.
function singleton(app, coll) {
  let r = firstOrNull(app, coll, "id != ''", {});
  if (!r) { r = new Record(app.findCollectionByNameOrId(coll)); app.save(r); }
  return r;
}

module.exports = {
  camelToSnake, normalizeBody, num, str, bool, iso, nowIso, todayStr, jget, setFields,
  serialize, list, getById, create, update, remove, safeBody, activity, getSetting, setSetting,
  firstOrNull, singleton, SPEC, S,
};
