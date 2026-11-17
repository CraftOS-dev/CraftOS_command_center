/// <reference path="../pb_data/types.d.ts" />
/**
 * Relationships + Operations/Money expansion collections.
 *
 * These are read-only MIRRORS of company_os repo workbooks (the Excel files
 * remain the source of truth per crm/INDEX.md). scripts/import_company_data.py
 * parses the workbooks and upserts here by natural key; the app only reads.
 *
 *   crm_records            — People & Organizations rows across the 6 CRM tracks
 *                            (single-workbook model 2026-09-23: the row owns
 *                            identity, research, AND live relationship state)
 *   support_cases          — operations/customer-support/cases.xlsx
 *   cap_table_entries      — money/corporate/cap-table.xlsx (holders + financing model)
 *   payroll_entries        — money/payroll/** payslips (xlsx parsed; PDFs as file rows)
 *   reimbursement_entries  — money/reimbursements/** claims + receipt files
 *   financial_plan         — financial-planning forecast months + assumptions
 */
migrate(
  (app) => {
    const OPEN = { listRule: '', viewRule: '', createRule: '', updateRule: '', deleteRule: '' };
    const TS = [
      { name: 'created', type: 'autodate', onCreate: true },
      { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
    ];
    const J = (name, maxSize) => ({ name: name, type: 'json', maxSize: maxSize || 250000 });
    const T = (name, max) => ({ name: name, type: 'text', max: max || 0 });
    const N = (name) => ({ name: name, type: 'number' });

    function make(name, fields, indexes) {
      const c = new Collection(
        Object.assign({ type: 'base', name: name, fields: fields.concat(TS) }, OPEN),
      );
      if (indexes && indexes.length) c.indexes = indexes;
      app.save(c);
    }

    // --- Relationships (CRM mirror, one row per relationship) -------------
    make('crm_records', [
      T('track', 40), T('record_id', 60), T('name', 255), T('organization', 255),
      T('role', 255), T('market', 120), T('priority', 20), T('status', 40),
      T('contact_path', 500), T('source_url', 500), T('secondary_url', 500),
      N('qual_score'), N('evidence_score'), N('reach_score'),
      T('outreach_channel', 255), T('warm_path', 500), T('why_fit'),
      T('owner', 120), T('verified_date', 20), T('next_review_date', 20),
      T('last_contact', 20), T('outcome', 500),
      T('next_action', 500), T('next_action_date', 20), T('email', 255),
      T('do_not_contact', 20), T('notes'), J('extra'), T('source_file', 500), T('imported_at', 40),
    ], ['CREATE UNIQUE INDEX idx_crm_rec ON crm_records (track, record_id)']);

    // --- Operations -------------------------------------------------------
    make('support_cases', [
      T('case_id', 60), T('account_id', 60), T('product', 120), T('reported_date', 20),
      T('problem'), T('priority', 20), T('owner', 120), T('status', 40),
      T('next_action', 500), T('due_date', 20), T('resolution'), T('source', 500),
      T('evidence_date', 20), T('imported_at', 40),
    ], ['CREATE UNIQUE INDEX idx_support_case ON support_cases (case_id)']);

    // --- Money ------------------------------------------------------------
    make('cap_table_entries', [
      T('kind', 30), T('holder', 255), T('entity_type', 60), T('category', 60),
      N('common'), N('seed_pref'), N('options_fd'), N('warrants_fd'),
      N('total_basic'), N('pct_basic'), N('total_fd'), N('pct_fd'),
      T('notes', 500), T('label', 255), T('value_text', 255), N('value_num'), T('imported_at', 40),
    ]);

    make('payroll_entries', [
      T('period', 20), T('employee', 120), T('pay_date', 20),
      N('base_salary'), N('allowance'), N('total_earnings'),
      N('income_tax'), N('resident_tax'), N('social_insurance'), N('total_deductions'),
      N('net_pay'), T('currency', 10), T('notes', 500), T('file', 500), T('imported_at', 40),
    ], ['CREATE UNIQUE INDEX idx_payroll ON payroll_entries (file)']);

    make('reimbursement_entries', [
      T('claim_key', 500), T('employee', 120), T('department', 120), T('submitted', 20),
      T('period', 60), T('purpose', 255), N('total'), T('currency', 10), T('status', 20),
      J('items'), T('file', 500), T('imported_at', 40),
    ], ['CREATE UNIQUE INDEX idx_reimb ON reimbursement_entries (claim_key)']);

    make('financial_plan', [
      T('kind', 20), T('month', 20),
      N('mrr_usd'), N('revenue_jpy'), N('cost_of_sales'), N('gross_profit'),
      N('personnel'), N('statutory'), N('professional'), N('business_operating'),
      N('total_opex'), N('op_profit'), N('vc_funding'), N('interest'),
      N('net_cash_flow'), N('opening_cash'),
      T('name', 255), T('value', 500), T('unit', 60), T('source', 255), T('status', 60),
      T('imported_at', 40),
    ]);
  },
  (app) => {
    for (const n of [
      'crm_records', 'support_cases', 'cap_table_entries',
      'payroll_entries', 'reimbursement_entries', 'financial_plan',
    ]) {
      try { app.delete(app.findCollectionByNameOrId(n)); } catch (err) { /* absent */ }
    }
  },
);
