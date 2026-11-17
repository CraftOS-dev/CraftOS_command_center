/// <reference path="../pb_data/types.d.ts" />
/**
 * CraftOS Command Center — full schema (port of the V1 FastAPI/SQLAlchemy
 * models to PocketBase collections). Auth mode "none": open collection rules
 * are acceptable because the app binds loopback and enforces its OWN 5-tier
 * JWT auth inside the /xapi/* hook routes. Relations between the app's own
 * records are stored as plain text ids (the handlers own cascade / integrity),
 * matching the V1 integer-FK model without PB relation coupling.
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
    const B = (name) => ({ name: name, type: 'bool' });

    function make(name, fields, indexes) {
      const c = new Collection(
        Object.assign({ type: 'base', name: name, fields: fields.concat(TS) }, OPEN),
      );
      if (indexes && indexes.length) c.indexes = indexes;
      app.save(c);
    }

    // --- Template / agent-observation singletons ------------------------
    make('app_state', [J('data')]);
    make('ui_snapshot', [
      T('html_structure'), J('visible_text'), J('input_values'), J('component_state'),
      T('current_view', 255), J('viewport'), T('timestamp', 40),
    ]);
    make('ui_screenshot', [T('image_data'), N('width'), N('height'), T('timestamp', 40)]);

    // --- Strategy --------------------------------------------------------
    make('objectives', [T('title', 255), T('description'), T('owner', 120), T('period', 20), T('status', 20)]);
    make('key_results', [
      T('objective_id', 30), T('title', 255), T('metric', 120),
      N('start_value'), N('current_value'), N('target_value'), T('owner', 120),
    ]);
    make('roadmap_items', [
      T('title', 255), T('description'), T('quarter', 20), T('status', 20), T('owner', 120),
      T('target_date', 10), N('pos_x'), N('pos_y'), J('prerequisite_ids'), T('product_id', 30), T('github_ref', 60),
    ]);
    make('diagram_refs', [T('name', 255), T('gdrive_file_id', 255), T('url', 500), T('description'), T('last_modified', 40)]);

    // --- People ----------------------------------------------------------
    make('team_members', [
      T('name', 120), T('role_title', 120), T('email', 255), T('discord_id', 120), T('focus'), T('status', 20),
      N('discord_msg_count_7d'), T('discord_last_seen', 40), J('discord_daily_28d'),
    ]);
    make('candidates', [
      T('name', 120), T('role', 120), T('stage', 20), T('next_action'), T('notes'), T('source', 120),
      T('email', 255), T('link', 500), T('salary_expectation', 120), N('rating'), T('interview_date', 10),
      T('rejection_reason'), J('attachments'), T('stage_changed_at', 40),
    ]);

    // --- Product ---------------------------------------------------------
    make('products', [T('name', 120), T('description'), T('github_repo', 255), J('roadmap_dividers')]);
    make('sprint_items', [
      T('product_id', 30), T('title', 255), T('description'), T('status', 20), T('owner', 120),
      T('sprint', 40), N('estimate'), N('order_idx'), J('attachments'),
    ]);
    make('experiments', [
      T('product_id', 30), T('name', 255), T('hypothesis'), T('status', 20), T('metric', 120),
      T('result'), T('decided_at', 10), T('owner', 120), J('attachments'),
    ]);

    // --- Growth ----------------------------------------------------------
    make('content_items', [
      T('title', 255), T('channel', 60), T('status', 20), T('publish_date', 10), T('owner', 120),
      T('url', 500), T('summary'), T('body'), T('parent_id', 30), T('source', 255), J('performance'),
    ]);

    // --- Money -----------------------------------------------------------
    make('accounts', [T('period_month', 7), N('cash_balance'), N('monthly_burn'), N('runway_months'), T('notes')]);
    make('revenues', [
      T('period_month', 7), N('mrr'), N('arr'), N('new_revenue'), N('churn'), N('expansion'),
      N('customer_count'), T('synced_at', 40),
    ]);
    make('llm_cost_entries', [T('period_month', 7), T('vendor', 120), T('model', 120), N('cost'), N('tokens'), T('notes')]);
    make('invoices', [T('counterparty', 255), N('amount'), T('due_date', 10), T('status', 20), T('invoice_number', 60), T('notes')]);
    make('cash_flow_entries', [T('occurred_at', 10), T('kind', 10), N('amount'), T('category', 40), T('description', 255)]);
    make('investor_updates', [
      T('period_month', 7), T('title', 255), T('draft_md'), T('highlights'), T('asks'), T('status', 20), T('sent_at', 40),
    ]);

    // --- Operations ------------------------------------------------------
    make('compliance_items', [T('name', 255), T('category', 120), T('status', 20), T('due_date', 10), T('owner', 120), T('notes')]);
    make('gdrive_data_room_items', [
      T('file_id', 255), T('name', 500), T('mime_type', 120), T('web_view_link', 500),
      T('modified_at', 40), N('size_bytes'), T('parent_id', 255), T('synced_at', 40),
    ]);

    // --- Knowledge -------------------------------------------------------
    make('knowledge_digests', [T('for_date', 10), T('content_md'), J('sources_json')]);
    make('knowledge_qa', [T('question'), T('answer_md'), J('citations_json'), T('asked_by', 120), T('asked_at', 40)]);

    // --- Activity --------------------------------------------------------
    make('activity_log', [T('actor', 120), T('kind', 60), T('target', 255), T('summary', 500), J('payload'), T('status', 20)]);

    // --- Workflows -------------------------------------------------------
    make(
      'workflows',
      [T('key', 120), T('name', 255), T('description'), T('category', 60), T('side_effects', 255), B('inline'), B('enabled'), B('is_builtin')],
      ['CREATE UNIQUE INDEX idx_workflows_key ON workflows (key)'],
    );
    make('workflow_runs', [
      T('workflow_id', 30), T('workflow_key', 120), T('triggered_by', 120), T('status', 20),
      J('input_payload'), J('output_payload'), T('result_md'), T('error'), T('started_at', 40), T('finished_at', 40),
    ]);

    // --- Settings / infra ------------------------------------------------
    make('app_settings', [T('key', 120), T('value'), T('description')], ['CREATE UNIQUE INDEX idx_app_settings_key ON app_settings (key)']);
    make(
      'sync_jobs',
      [T('name', 120), N('interval_min'), B('enabled'), T('last_run_at', 40), T('last_status', 20), T('last_error')],
      ['CREATE UNIQUE INDEX idx_sync_jobs_name ON sync_jobs (name)'],
    );
    make(
      'integration_status_cache',
      [T('integration_id', 120), B('connected'), T('last_checked', 40)],
      ['CREATE UNIQUE INDEX idx_integration_cache_id ON integration_status_cache (integration_id)'],
    );

    // --- Mission ---------------------------------------------------------
    make('announcements', [T('for_date', 10), T('content'), T('author', 120)], ['CREATE UNIQUE INDEX idx_announcements_date ON announcements (for_date)']);
    make('repo_star_snapshots', [T('repo', 255), N('stars'), T('recorded_at', 40)]);
    make('priorities', [T('title', 255), T('note'), B('completed'), N('order_idx'), T('owner', 120)]);

    // --- Research --------------------------------------------------------
    make('research_topics', [T('name', 255), T('keywords', 500), T('notes'), T('last_run_at', 40)]);
    make('research_runs', [
      T('topic_id', 30), T('status', 20), T('stage', 20), T('summary'), T('report_md'),
      J('sources', 2000000), J('metrics', 2000000), T('error', 500), T('finished_at', 40),
    ]);

    // --- IAM: memberships + invites (users collection extended below) ----
    make('memberships', [T('user_id', 30), T('resource_type', 60), T('resource_id', 60), T('role', 20), T('invite_code', 60)]);
    make(
      'invites',
      [T('code', 80), T('resource_type', 60), T('resource_id', 60), T('default_role', 20), T('created_by', 30), B('is_active'), N('max_uses'), N('use_count')],
      ['CREATE UNIQUE INDEX idx_invites_code ON invites (code)'],
    );

    // --- Internal key/value (JWT signing secret, etc.) -------------------
    make('meta', [T('key', 120), T('value')], ['CREATE UNIQUE INDEX idx_meta_key ON meta (key)']);

    // --- Uploads (card attachments): a file field; served at
    //     /api/files/uploads/<recordId>/<filename> (public, same-origin) ----
    make('uploads', [{ name: 'file', type: 'file', maxSelect: 1, maxSize: 10485760 }, T('orig_name', 500), T('kind', 20)]);

    // --- Extend the built-in users auth collection -----------------------
    const users = app.findCollectionByNameOrId('users');
    users.fields.add(new TextField({ name: 'username', max: 120 }));
    users.fields.add(new TextField({ name: 'role', max: 20 }));
    users.fields.add(new BoolField({ name: 'is_active' }));
    app.save(users);
  },
  (app) => {
    const names = [
      'app_state', 'ui_snapshot', 'ui_screenshot', 'objectives', 'key_results', 'roadmap_items', 'diagram_refs',
      'team_members', 'candidates', 'products', 'sprint_items', 'experiments', 'content_items', 'accounts',
      'revenues', 'llm_cost_entries', 'invoices', 'cash_flow_entries', 'investor_updates', 'compliance_items',
      'gdrive_data_room_items', 'knowledge_digests', 'knowledge_qa', 'activity_log', 'workflows', 'workflow_runs',
      'app_settings', 'sync_jobs', 'integration_status_cache', 'announcements', 'repo_star_snapshots', 'priorities',
      'research_topics', 'research_runs', 'memberships', 'invites', 'meta', 'uploads',
    ];
    for (const n of names) {
      try { app.delete(app.findCollectionByNameOrId(n)); } catch (e) { /* already gone */ }
    }
  },
);
