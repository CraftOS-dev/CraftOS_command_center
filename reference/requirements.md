# Requirements: craftos-command-center-v2_9a07529e

PART A — REQUIREMENTS (SRS). User-approved before build; frozen after; changes via ## Changes.

## Introduction

### Purpose
<REPLACE: one paragraph — kind of app, its one job, who it is for, agent operates same data via A2App>

### Scope
**Goals**
1. <REPLACE: 2–5 numbered falsifiable outcomes>

**Core functionalities:** <REPLACE: capability nouns separated by ·>

### Approval
Approved by the user: 2026-11-17 — carried over from the published marketplace app `craftos-command-center-v2_9a07529e` 1.0.0, whose requirements were approved when it was built; this document restates them in the framework's form without changing any feature.

## Product Description

### Product Perspective
<REPLACE: authMode and why; integrations or none; what this app deliberately is not built on>

### User Characteristics
<REPLACE: who, which devices, how often>

### Constraints
- C-1: <REPLACE: binding business rules>

### Assumptions
- A-1: Volume ceiling: <REPLACE: a number>

## Features

<REPLACE: one ### Module: <name> block per area with F-<MOD>-n items restating the Original requirements below; plus ### Agent (via A2App) with F-AGT-n>

## Non-Functional Requirements
- N-1: <REPLACE: app-specific measurable bars>

## Data Requirements
- **app_state** (module: records): data (json), created (datetime, server-set), updated (datetime, server-set).
- **ui_snapshot** (module: records): html_structure (string), visible_text (json), input_values (json), component_state (json), current_view (string, max 255), viewport (json), timestamp (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **ui_screenshot** (module: records): image_data (string), width (number), height (number), timestamp (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **objectives** (module: objectives): title (string, max 255), description (string), owner (string, max 120), period (string, max 20), status (string, max 20), created (datetime, server-set), updated (datetime, server-set).
- **key_results** (module: records): objective_id (string, max 30), title (string, max 255), metric (string, max 120), start_value (number), current_value (number), target_value (number), owner (string, max 120), created (datetime, server-set), updated (datetime, server-set).
- **roadmap_items** (module: roadmap): title (string, max 255), description (string), quarter (string, max 20), status (string, max 20), owner (string, max 120), target_date (string, max 10), pos_x (number), pos_y (number), prerequisite_ids (json), product_id (string, max 30), github_ref (string, max 60), created (datetime, server-set), updated (datetime, server-set).
- **diagram_refs** (module: records): name (string, max 255), gdrive_file_id (string, max 255), url (string, max 500), description (string), last_modified (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **team_members** (module: team): name (string, max 120), role_title (string, max 120), email (string, max 255), discord_id (string, max 120), focus (string), status (string, max 20), discord_msg_count_7d (number), discord_last_seen (string, max 40), discord_daily_28d (json), created (datetime, server-set), updated (datetime, server-set), page (string, max 200000), avatar (string, max 500).
- **candidates** (module: candidates): name (string, max 120), role (string, max 120), stage (string, max 20), next_action (string), notes (string), source (string, max 120), email (string, max 255), link (string, max 500), salary_expectation (string, max 120), rating (number), interview_date (string, max 10), rejection_reason (string), attachments (json), stage_changed_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **products** (module: products): name (string, max 120), description (string), github_repo (string, max 255), roadmap_dividers (json), created (datetime, server-set), updated (datetime, server-set).
- **sprint_items** (module: sprint): product_id (string, max 30), title (string, max 255), description (string), status (string, max 20), owner (string, max 120), sprint (string, max 40), estimate (number), order_idx (number), attachments (json), created (datetime, server-set), updated (datetime, server-set).
- **experiments** (module: experiments): product_id (string, max 30), name (string, max 255), hypothesis (string), status (string, max 20), metric (string, max 120), result (string), decided_at (string, max 10), owner (string, max 120), attachments (json), created (datetime, server-set), updated (datetime, server-set).
- **content_items** (module: content): title (string, max 255), channel (string, max 60), status (string, max 20), publish_date (string, max 10), owner (string, max 120), url (string, max 500), summary (string), body (string), parent_id (string, max 30), source (string, max 255), performance (json), created (datetime, server-set), updated (datetime, server-set).
- **accounts** (module: accounts): period_month (string, max 7), cash_balance (number), monthly_burn (number), runway_months (number), notes (string), created (datetime, server-set), updated (datetime, server-set).
- **revenues** (module: revenue): period_month (string, max 7), mrr (number), arr (number), new_revenue (number), churn (number), expansion (number), customer_count (number), synced_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **llm_cost_entries** (module: records): period_month (string, max 7), vendor (string, max 120), model (string, max 120), cost (number), tokens (number), notes (string), created (datetime, server-set), updated (datetime, server-set).
- **invoices** (module: invoices): counterparty (string, max 255), amount (number), due_date (string, max 10), status (string, max 20), invoice_number (string, max 60), notes (string), created (datetime, server-set), updated (datetime, server-set).
- **cash_flow_entries** (module: records): occurred_at (string, max 10), kind (string, max 10), amount (number), category (string, max 40), description (string, max 255), created (datetime, server-set), updated (datetime, server-set), currency (string, max 10), amount_jpy (number), fx_rate (number).
- **investor_updates** (module: records): period_month (string, max 7), title (string, max 255), draft_md (string), highlights (string), asks (string), status (string, max 20), sent_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **compliance_items** (module: compliance): name (string, max 255), category (string, max 120), status (string, max 20), due_date (string, max 10), owner (string, max 120), notes (string), created (datetime, server-set), updated (datetime, server-set).
- **gdrive_data_room_items** (module: records): file_id (string, max 255), name (string, max 500), mime_type (string, max 120), web_view_link (string, max 500), modified_at (string, max 40), size_bytes (number), parent_id (string, max 255), synced_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **knowledge_digests** (module: records): for_date (string, max 10), content_md (string), sources_json (json), created (datetime, server-set), updated (datetime, server-set).
- **knowledge_qa** (module: records): question (string), answer_md (string), citations_json (json), asked_by (string, max 120), asked_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **activity_log** (module: activity): actor (string, max 120), kind (string, max 60), target (string, max 255), summary (string, max 500), payload (json), status (string, max 20), created (datetime, server-set), updated (datetime, server-set).
- **workflows** (module: workflows): key (string, max 120), name (string, max 255), description (string), category (string, max 60), side_effects (string, max 255), inline (boolean), enabled (boolean), is_builtin (boolean), created (datetime, server-set), updated (datetime, server-set).
- **workflow_runs** (module: records): workflow_id (string, max 30), workflow_key (string, max 120), triggered_by (string, max 120), status (string, max 20), input_payload (json), output_payload (json), result_md (string), error (string), started_at (string, max 40), finished_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **app_settings** (module: records): key (string, max 120), value (string), description (string), created (datetime, server-set), updated (datetime, server-set).
- **sync_jobs** (module: records): name (string, max 120), interval_min (number), enabled (boolean), last_run_at (string, max 40), last_status (string, max 20), last_error (string), created (datetime, server-set), updated (datetime, server-set).
- **integration_status_cache** (module: records): integration_id (string, max 120), connected (boolean), last_checked (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **announcements** (module: announcements): for_date (string, max 10), content (string), author (string, max 120), created (datetime, server-set), updated (datetime, server-set).
- **repo_star_snapshots** (module: repo): repo (string, max 255), stars (number), recorded_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **priorities** (module: priorities): title (string, max 255), note (string), completed (boolean), order_idx (number), owner (string, max 120), created (datetime, server-set), updated (datetime, server-set).
- **research_topics** (module: research): name (string, max 255), keywords (string, max 500), notes (string), last_run_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **research_runs** (module: research): topic_id (string, max 30), status (string, max 20), stage (string, max 20), summary (string), report_md (string), sources (json), metrics (json), error (string, max 500), finished_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **memberships** (module: records): user_id (string, max 30), resource_type (string, max 60), resource_id (string, max 60), role (string, max 20), invite_code (string, max 60), created (datetime, server-set), updated (datetime, server-set).
- **invites** (module: records): code (string, max 80), resource_type (string, max 60), resource_id (string, max 60), default_role (string, max 20), created_by (string, max 30), is_active (boolean), max_uses (number), use_count (number), created (datetime, server-set), updated (datetime, server-set).
- **meta** (module: records): key (string, max 120), value (string), created (datetime, server-set), updated (datetime, server-set).
- **uploads** (module: uploads): file (binary), orig_name (string, max 500), kind (string, max 20), created (datetime, server-set), updated (datetime, server-set).
- **calendar_events** (module: calendar): title (string, required, max 255), event_date (string, required, max 10), description (string, max 2000), event_type (string, max 40), owner (string, max 120), source_id (string, max 30), created (datetime, server-set), updated (datetime, server-set).
- **crm_records** (module: crm): track (string, max 40), record_id (string, max 60), name (string, max 255), organization (string, max 255), role (string, max 255), market (string, max 120), priority (string, max 20), status (string, max 40), contact_path (string), source_url (string, max 500), secondary_url (string), qual_score (number), evidence_score (number), reach_score (number), outreach_channel (string, max 255), warm_path (string), why_fit (string), owner (string, max 120), verified_date (string, max 20), next_review_date (string, max 20), last_contact (string, max 20), outcome (string), next_action (string), next_action_date (string, max 20), email (string, max 255), do_not_contact (string, max 20), notes (string), extra (json), source_file (string, max 500), imported_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **support_cases** (module: support): case_id (string, max 60), account_id (string, max 60), product (string, max 120), reported_date (string, max 20), problem (string), priority (string, max 20), owner (string, max 120), status (string, max 40), next_action (string, max 500), due_date (string, max 20), resolution (string), source (string, max 500), evidence_date (string, max 20), imported_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **cap_table_entries** (module: records): kind (string, max 30), holder (string, max 255), entity_type (string, max 60), category (string, max 60), common (number), seed_pref (number), options_fd (number), warrants_fd (number), total_basic (number), pct_basic (number), total_fd (number), pct_fd (number), notes (string, max 500), label (string, max 255), value_text (string, max 255), value_num (number), imported_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **payroll_entries** (module: payroll): period (string, max 20), employee (string, max 120), pay_date (string, max 20), base_salary (number), allowance (number), total_earnings (number), income_tax (number), resident_tax (number), social_insurance (number), total_deductions (number), net_pay (number), currency (string, max 10), notes (string, max 500), file (string, max 500), imported_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **reimbursement_entries** (module: records): claim_key (string, max 500), employee (string, max 120), department (string, max 120), submitted (string, max 20), period (string, max 60), purpose (string, max 255), total (number), currency (string, max 10), status (string, max 20), items (json), file (string, max 500), imported_at (string, max 40), created (datetime, server-set), updated (datetime, server-set), origin (string, max 10), receipts (json), notes (string, max 2000), approved_by (string, max 120), decided_at (string, max 40), decision_note (string, max 500), cash_flow_id (string, max 30).
- **financial_plan** (module: records): kind (string, max 20), month (string, max 20), mrr_usd (number), revenue_jpy (number), cost_of_sales (number), gross_profit (number), personnel (number), statutory (number), professional (number), business_operating (number), total_opex (number), op_profit (number), vc_funding (number), interest (number), net_cash_flow (number), opening_cash (number), name (string, max 255), value (string, max 500), unit (string, max 60), source (string, max 255), status (string, max 60), imported_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **loops** (module: loops): loop_key (string, max 120), number (number), name (string, max 255), agent (string, max 60), activation (string, max 20), activation_condition (string, max 255), cadence (json), state_refs (json), steps (json), layout (json), instruction (string), body_md (string, max 200000), source_file (string, max 500), next_due_at (string, max 40), imported_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **loop_runs** (module: records): loop_id (string, max 30), loop_key (string, max 120), loop_name (string, max 255), scope (string, max 40), status (string, max 30), current_step (string, max 60), step_index (number), step_states (json), approvals (json), result_md (string), error (string, max 2000), triggered_by (string, max 120), started_at (string, max 40), finished_at (string, max 40), advanced_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **dev_cycles** (module: records): product_id (string, max 30), version (string, max 40), status (string, max 20), due_date (string, max 20), owner (string, max 120), notes (string, max 20000), release_checklist (json), attachments (json), started_at (string, max 40), released_at (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **cycle_items** (module: records): cycle_id (string, max 30), product_id (string, max 30), title (string, max 500), kind (string, max 20), priority (string, max 20), status (string, max 20), notes (string, max 20000), attachments (json), order_idx (number), created (datetime, server-set), updated (datetime, server-set), assignee (string, max 120).
- **ops_tasks** (module: records): title (string, max 500), description (string), status (string, max 20), owner (string, max 120), priority (string, max 20), due_date (string, max 20), order_idx (number), attachments (json), created (datetime, server-set), updated (datetime, server-set).
- **sns_accounts** (module: sns): platform (string, max 20), handle (string, max 120), url (string, max 500), source (string, max 10), followers (number), posts (number), views (number), online (number), last_post_at (string, max 40), last_post_title (string, max 300), last_post_url (string, max 500), metrics_at (string, max 40), synced_at (string, max 40), sync_error (string, max 500), notes (string, max 2000), order_idx (number), created (datetime, server-set), updated (datetime, server-set), manual_at (string, max 40).
- **sns_snapshots** (module: sns): platform (string, max 20), day (string, max 10), followers (number), posts (number), created (datetime, server-set), updated (datetime, server-set).
- **metric_points** (module: records): metric (string, required, max 160), day (string, required, max 10), value (number), source (string, max 40), created (datetime, server-set), updated (datetime, server-set).
- **github_cache** (module: github): url (string, required, max 500), data (json), fetched_at (number), created (datetime, server-set), updated (datetime, server-set).

## External Interfaces
- **Human (browser):** <REPLACE: each surface>
- **Agent (A2App):** the modules and collections in AGENT_APP.md § Modules; operations exactly as declared in ## Operations Design. No other machine interface is offered to agents; the app's own screens call their own routes.
- **Third-party services (backend only):** `api.github.com`, `api.stripe.com`, `api.twitter.com`, `discord.com`, `drive.google.com`, `en.wikipedia.org`, `export.arxiv.org`, `github.com`, `hn.algolia.com`, `huggingface.co`, `news.google.com`, `news.ycombinator.com`, `raw.githubusercontent.com`, `wikimedia.org`, `www.googleapis.com`, `www.reddit.com`, `www.youtube.com`.

## Out of Scope
- <REPLACE: exhaustive list>

## Quality of Life
- <REPLACE: non-binding niceties, or None.>

PART B — TECHNICAL SPECIFICATION.

## System Overview
PocketBase 0.39 (JS hooks, migrations) + React 19 / Vite / Tailwind 4 View in `frontend/` built into `pb/pb_public/`, on the `blueprint-pocketbase-kit` toolkit. <REPLACE: modules → navigation map>

## UI Design
- **Design system:** <REPLACE: token source + extensions>
- **Layout:** <REPLACE: structure>
- **Screen — <REPLACE: name>:** <REPLACE: one entry per screen>
- **Formatting:** <REPLACE: dates, money, identifiers, empty values>

## Quality Conformance

- **Q1 Completeness & IA:** <REPLACE: this app's decision>
- **Q2 Design system:** <REPLACE: this app's decision>
- **Q3 Layout & composition:** <REPLACE: this app's decision>
- **Q4 Interaction:** <REPLACE: this app's decision>
- **Q5 State & feedback:** <REPLACE: this app's decision>
- **Q6 Motion:** <REPLACE: this app's decision>
- **Q7 Content:** <REPLACE: this app's decision>
- **Q8 Accessibility:** <REPLACE: this app's decision>
- **Q9 Responsiveness:** <REPLACE: this app's decision>
- **Q10 Performance:** <REPLACE: this app's decision>
- **Q11 Caching & freshness:** <REPLACE: this app's decision>
- **Q12 Data integrity:** <REPLACE: this app's decision>
- **Q13 API:** <REPLACE: this app's decision>
- **Q14 Architecture:** <REPLACE: this app's decision>
- **Q15 Resilience:** <REPLACE: this app's decision>
- **Q16 Security & privacy:** <REPLACE: this app's decision>
- **Q17 Observability:** <REPLACE: this app's decision>
- **Q18 Version control:** <REPLACE: this app's decision>

### Conventions and overrides
<REPLACE: overrides, or None.>

## Process Flows
<REPLACE: mermaid where a lifecycle exists, or None — reason>

## Operations Design
| Operation | Module | Entity | appliesWhen | Params | Flags |
| --- | --- | --- | --- | --- | --- |
| mission.overview | mission | — | — | — | readOnly |
| mission.visitors | mission | — | — | — | readOnly |
| priorities.list | priorities | — | — | limit: number | readOnly |
| priorities.get | priorities | — | — | id: string! | readOnly |
| priorities.create | priorities | — | — | title: string!, note: string, owner: string, completed: boolean, order_idx: number | — |
| priorities.update | priorities | — | — | id: string!, title: string, note: string, owner: string, completed: boolean, order_idx: number | — |
| priorities.delete | priorities | — | — | id: string! | destructive |
| announcements.list | announcements | — | — | limit: number | readOnly |
| announcements.set | announcements | — | — | content: string!, for_date: string, author: string | — |
| announcements.delete | announcements | — | — | id: string! | destructive |
| calendar.list | calendar | — | — | from: string, to: string, limit: number | readOnly |
| calendar.create | calendar | — | — | title: string!, event_date: string!, description: string, owner: string | — |
| calendar.update | calendar | — | — | id: string!, title: string, event_date: string, description: string, owner: string | — |
| calendar.delete | calendar | — | — | id: string! | destructive |
| objectives.list | objectives | — | — | limit: number | readOnly |
| objectives.get | objectives | — | — | id: string! | readOnly |
| objectives.create | objectives | — | — | title: string!, description: string, owner: string, period: string, status: enum | — |
| objectives.update | objectives | — | — | id: string!, title: string, description: string, owner: string, period: string, status: enum | — |
| objectives.delete | objectives | — | — | id: string! | destructive |
| key-results.list | key-results | — | — | objective_id: string, limit: number | readOnly |
| key-results.get | key-results | — | — | id: string! | readOnly |
| key-results.create | key-results | — | — | objective_id: string!, title: string!, metric: string, start_value: number, current_value: number, target_value: number, owner: string | — |
| key-results.update | key-results | — | — | id: string!, objective_id: string, title: string, metric: string, start_value: number, current_value: number, target_value: number, owner: string | — |
| key-results.delete | key-results | — | — | id: string! | destructive |
| roadmap.list | roadmap | — | — | product_id: string, limit: number | readOnly |
| roadmap.get | roadmap | — | — | id: string! | readOnly |
| roadmap.create | roadmap | — | — | title: string!, description: string, quarter: string, status: enum, owner: string, target_date: string, product_id: string, github_ref: string, prerequisite_ids: string | — |
| roadmap.update | roadmap | — | — | id: string!, title: string, description: string, quarter: string, status: enum, owner: string, target_date: string, product_id: string, github_ref: string, prerequisite_ids: string | — |
| roadmap.delete | roadmap | — | — | id: string! | destructive |
| diagrams.list | diagrams | — | — | limit: number | readOnly |
| diagrams.get | diagrams | — | — | id: string! | readOnly |
| diagrams.create | diagrams | — | — | name: string!, url: string, gdrive_file_id: string, description: string, last_modified: string | — |
| diagrams.update | diagrams | — | — | id: string!, name: string, url: string, gdrive_file_id: string, description: string, last_modified: string | — |
| diagrams.delete | diagrams | — | — | id: string! | destructive |
| team.list | team | — | — | limit: number | readOnly |
| team.get | team | — | — | id: string! | readOnly |
| team.create | team | — | — | name: string!, role_title: string, email: string, discord_id: string, focus: string, status: enum | — |
| team.update | team | — | — | id: string!, name: string, role_title: string, email: string, discord_id: string, focus: string, status: enum, page: string, page_file: string, avatar_path: string, avatar: string | — |
| team.delete | team | — | — | id: string! | destructive |
| candidates.list | candidates | — | — | limit: number | readOnly |
| candidates.get | candidates | — | — | id: string! | readOnly |
| candidates.create | candidates | — | — | name: string!, role: string, stage: enum, next_action: string, notes: string, source: string, email: string, link: string, salary_expectation: string, rating: number, interview_date: string, rejection_reason: string | — |
| candidates.update | candidates | — | — | id: string!, name: string, role: string, stage: enum, next_action: string, notes: string, source: string, email: string, link: string, salary_expectation: string, rating: number, interview_date: string, rejection_reason: string | — |
| candidates.delete | candidates | — | — | id: string! | destructive |
| products.list | products | — | — | limit: number | readOnly |
| products.get | products | — | — | id: string! | readOnly |
| products.create | products | — | — | name: string!, description: string, github_repo: string | — |
| products.update | products | — | — | id: string!, name: string, description: string, github_repo: string | — |
| products.delete | products | — | — | id: string! | destructive |
| sprint.list | sprint | — | — | product_id: string, limit: number | readOnly |
| sprint.get | sprint | — | — | id: string! | readOnly |
| sprint.create | sprint | — | — | product_id: string!, title: string!, description: string, status: enum, owner: string, sprint: string, estimate: number, order_idx: number | — |
| sprint.update | sprint | — | — | id: string!, product_id: string, title: string, description: string, status: enum, owner: string, sprint: string, estimate: number, order_idx: number | — |
| sprint.delete | sprint | — | — | id: string! | destructive |
| experiments.list | experiments | — | — | product_id: string, limit: number | readOnly |
| experiments.get | experiments | — | — | id: string! | readOnly |
| experiments.create | experiments | — | — | product_id: string, name: string!, hypothesis: string, status: enum, metric: string, result: string, decided_at: string, owner: string | — |
| experiments.update | experiments | — | — | id: string!, product_id: string, name: string, hypothesis: string, status: enum, metric: string, result: string, decided_at: string, owner: string | — |
| experiments.delete | experiments | — | — | id: string! | destructive |
| cycles.list | cycles | — | — | product_id: string, limit: number | readOnly |
| cycles.get | cycles | — | — | id: string! | readOnly |
| cycles.create | cycles | — | — | product_id: string, version: string!, status: enum, due_date: string, owner: string, notes: string | — |
| cycles.update | cycles | — | — | id: string!, product_id: string, version: string, status: enum, due_date: string, owner: string, notes: string | — |
| cycles.delete | cycles | — | — | id: string! | destructive |
| cycles.check | cycles | — | — | id: string!, step: string!, done: boolean! | — |
| cycle-items.list | cycle-items | — | — | cycle_id: string, assignee: string, limit: number | readOnly |
| cycle-items.get | cycle-items | — | — | id: string! | readOnly |
| cycle-items.create | cycle-items | — | — | cycle_id: string!, product_id: string, title: string!, kind: enum, priority: enum, status: enum, assignee: string, notes: string, order_idx: number | — |
| cycle-items.update | cycle-items | — | — | id: string!, cycle_id: string, product_id: string, title: string, kind: enum, priority: enum, status: enum, assignee: string, notes: string, order_idx: number | — |
| cycle-items.delete | cycle-items | — | — | id: string! | destructive |
| github.overview | github | — | — | product_id: string! | readOnly |
| github.issues | github | — | — | product_id: string! | readOnly |
| github.pulls | github | — | — | product_id: string! | readOnly |
| github.issue-state | github | — | — | product_id: string!, number: number!, state: enum! | — |
| content.list | content | — | — | limit: number | readOnly |
| content.get | content | — | — | id: string! | readOnly |
| content.create | content | — | — | title: string!, channel: enum, status: enum, publish_date: string, owner: string, url: string, summary: string, body: string, body_file: string, parent_id: string, source: string | — |
| content.update | content | — | — | id: string!, title: string, channel: enum, status: enum, publish_date: string, owner: string, url: string, summary: string, body: string, body_file: string, parent_id: string, source: string | — |
| content.delete | content | — | — | id: string! | destructive |
| content.repurpose | content | — | — | id: string!, channels: string! | — |
| research.list | research | — | — | — | readOnly |
| research.create | research | — | — | name: string!, keywords: string, notes: string | — |
| research.update | research | — | — | id: string!, name: string, keywords: string, notes: string | — |
| research.delete | research | — | — | id: string! | destructive |
| research.run | research | — | — | id: string! | — |
| research.runs | research | — | — | id: string! | readOnly |
| research.report | research | — | — | run_id: string! | readOnly |
| research.promote | research | — | — | run_id: string!, title: string, channel: enum | — |
| sns.list | sns | — | — | — | readOnly |
| sns.update | sns | — | — | platform: enum!, handle: string, url: string, notes: string, followers: number, posts: number, views: number, last_post_at: string, last_post_title: string, last_post_url: string | — |
| sns.sync | sns | — | — | — | — |
| todo.list | todo | — | — | status: enum, limit: number | readOnly |
| todo.get | todo | — | — | id: string! | readOnly |
| todo.create | todo | — | — | title: string!, description: string, status: enum, owner: string, priority: enum, due_date: string, order_idx: number | — |
| todo.update | todo | — | — | id: string!, title: string, description: string, status: enum, owner: string, priority: enum, due_date: string, order_idx: number | — |
| todo.delete | todo | — | — | id: string! | destructive |
| compliance.list | compliance | — | — | limit: number | readOnly |
| compliance.get | compliance | — | — | id: string! | readOnly |
| compliance.create | compliance | — | — | name: string!, category: string, status: enum, due_date: string, owner: string, notes: string | — |
| compliance.update | compliance | — | — | id: string!, name: string, category: string, status: enum, due_date: string, owner: string, notes: string | — |
| compliance.delete | compliance | — | — | id: string! | destructive |
| support.list | support | — | — | limit: number | readOnly |
| support.get | support | — | — | id: string! | readOnly |
| support.create | support | — | — | problem: string!, account_id: string, product: string, reported_date: string, priority: enum, owner: string, status: enum, next_action: string, due_date: string, resolution: string, source: string | — |
| support.update | support | — | — | id: string!, problem: string, account_id: string, product: string, reported_date: string, priority: enum, owner: string, status: enum, next_action: string, due_date: string, resolution: string, source: string, evidence_date: string | — |
| support.delete | support | — | — | id: string! | destructive |
| dataroom.list | dataroom | — | — | — | readOnly |
| dataroom.sync | dataroom | — | — | — | — |
| metrics.dashboard | metrics | — | — | days: number | readOnly |
| metrics.refresh | metrics | — | — | days: number | — |
| meetings.list | meetings | — | — | search: string, limit: number | readOnly |
| meetings.get | meetings | — | — | name: string! | readOnly |
| meetings.create | meetings | — | — | title: string!, date: string!, timezone: string, participants: string, purpose: string, source: string, content: string, content_file: string | — |
| meetings.update | meetings | — | — | name: string!, title: string, date: string, timezone: string, participants: string, purpose: string, source: string, content: string, content_file: string, append: boolean | — |
| meetings.delete | meetings | — | — | name: string! | destructive |
| cashflow.list | cashflow | — | — | kind: enum, limit: number | readOnly |
| cashflow.get | cashflow | — | — | id: string! | readOnly |
| cashflow.summary | cashflow | — | — | currency: enum | readOnly |
| cashflow.create | cashflow | — | — | occurred_at: string!, kind: enum!, amount: number!, currency: enum, category: enum, description: string | — |
| cashflow.update | cashflow | — | — | id: string!, occurred_at: string, kind: enum, amount: number, currency: enum, category: enum, description: string | — |
| cashflow.delete | cashflow | — | — | id: string! | destructive |
| revenue.list | revenue | — | — | limit: number | readOnly |
| revenue.sync | revenue | — | — | — | — |
| accounts.list | accounts | — | — | limit: number | readOnly |
| accounts.get | accounts | — | — | id: string! | readOnly |
| accounts.create | accounts | — | — | period_month: string!, cash_balance: number, monthly_burn: number, notes: string | — |
| accounts.update | accounts | — | — | id: string!, period_month: string, cash_balance: number, monthly_burn: number, notes: string | — |
| accounts.delete | accounts | — | — | id: string! | destructive |
| llm-costs.list | llm-costs | — | — | limit: number | readOnly |
| llm-costs.get | llm-costs | — | — | id: string! | readOnly |
| llm-costs.create | llm-costs | — | — | period_month: string!, vendor: string, model: string, cost: number, tokens: number, notes: string | — |
| llm-costs.update | llm-costs | — | — | id: string!, period_month: string, vendor: string, model: string, cost: number, tokens: number, notes: string | — |
| llm-costs.delete | llm-costs | — | — | id: string! | destructive |
| invoices.list | invoices | — | — | limit: number | readOnly |
| invoices.get | invoices | — | — | id: string! | readOnly |
| invoices.create | invoices | — | — | counterparty: string!, amount: number, due_date: string, status: enum, invoice_number: string, notes: string | — |
| invoices.update | invoices | — | — | id: string!, counterparty: string, amount: number, due_date: string, status: enum, invoice_number: string, notes: string | — |
| invoices.delete | invoices | — | — | id: string! | destructive |
| investor-updates.list | investor-updates | — | — | limit: number | readOnly |
| investor-updates.get | investor-updates | — | — | id: string! | readOnly |
| investor-updates.create | investor-updates | — | — | period_month: string!, title: string!, draft_md: string, highlights: string, asks: string, status: enum, sent_at: string | — |
| investor-updates.update | investor-updates | — | — | id: string!, period_month: string, title: string, draft_md: string, highlights: string, asks: string, status: enum, sent_at: string | — |
| investor-updates.delete | investor-updates | — | — | id: string! | destructive |
| reimbursements.list | reimbursements | — | — | status: enum, limit: number | readOnly |
| reimbursements.submit | reimbursements | — | — | purpose: string!, total: number!, currency: enum, employee: string, department: string, submitted: string, period: string, notes: string, receipt_paths: string | — |
| reimbursements.decide | reimbursements | — | — | id: string!, decision: enum!, note: string | — |
| reimbursements.delete | reimbursements | — | — | id: string! | destructive |
| captable.list | captable | — | — | — | readOnly |
| payroll.list | payroll | — | — | limit: number | readOnly |
| plan.list | plan | — | — | — | readOnly |
| crm.list | crm | — | — | track: enum, limit: number | readOnly |
| crm.get | crm | — | — | id: string! | readOnly |
| crm.create | crm | — | — | track: enum!, name: string!, organization: string, role: string, market: string, source_url: string, why_fit: string, status: enum, priority: enum, owner: string, contact_path: string, notes: string, last_contact: string, outcome: string, next_action: string, next_action_date: string, email: string, do_not_contact: string, allow_duplicate: boolean | — |
| crm.update | crm | — | — | id: string!, status: enum, priority: enum, owner: string, contact_path: string, notes: string, last_contact: string, outcome: string, next_action: string, next_action_date: string, email: string, do_not_contact: string | — |
| crm.pipeline | crm | — | — | — | readOnly |
| crm.import | crm | — | — | — | — |
| notes.list | notes | — | — | limit: number | readOnly |
| notes.get | notes | — | — | name: string! | readOnly |
| notes.create | notes | — | — | title: string!, content: string, content_file: string | — |
| notes.update | notes | — | — | name: string!, title: string, content: string, content_file: string, append: boolean | — |
| notes.delete | notes | — | — | name: string! | destructive |
| sops.list | sops | — | — | category: string, status: enum, limit: number | readOnly |
| sops.get | sops | — | — | name: string! | readOnly |
| sops.create | sops | — | — | title: string!, content: string, content_file: string, category: string, owner: string, status: enum, last_reviewed: string, review_cadence_days: number | — |
| sops.update | sops | — | — | name: string!, title: string, content: string, content_file: string, append: boolean, category: string, owner: string, status: enum, last_reviewed: string, review_cadence_days: number | — |
| sops.delete | sops | — | — | name: string! | destructive |
| repo.list | repo | — | — | dir: string | readOnly |
| repo.read | repo | — | — | path: string! | readOnly |
| digests.list | digests | — | — | limit: number | readOnly |
| digests.get | digests | — | — | id: string! | readOnly |
| digests.delete | digests | — | — | id: string! | destructive |
| digests.generate | digests | — | — | for_date: string | — |
| qa.list | qa | — | — | limit: number | readOnly |
| qa.get | qa | — | — | id: string! | readOnly |
| qa.ask | qa | — | — | question: string! | — |
| qa.delete | qa | — | — | id: string! | destructive |
| company-os.status | company-os | — | — | — | readOnly |
| company-os.sync | company-os | — | — | — | destructive |
| workflows.list | workflows | — | — | limit: number | readOnly |
| workflows.get | workflows | — | — | id: string! | readOnly |
| workflows.create | workflows | — | — | key: string!, name: string!, description: string, category: enum, side_effects: string, inline: boolean, enabled: boolean | — |
| workflows.update | workflows | — | — | id: string!, key: string, name: string, description: string, category: enum, side_effects: string, inline: boolean, enabled: boolean | — |
| workflows.delete | workflows | — | — | id: string! | destructive |
| workflows.trigger | workflows | — | — | key: string, id: string, input_json: string, input_file: string | — |
| workflow-runs.list | workflow-runs | — | — | status: enum, workflow_key: string, limit: number | readOnly |
| workflow-runs.get | workflow-runs | — | — | id: string! | readOnly |
| workflow-runs.update | workflow-runs | — | — | id: string!, status: enum, result_md: string, error: string, output_json: string, output_file: string | — |
| workflow-runs.delete | workflow-runs | — | — | id: string! | destructive |
| loops.list | loops | — | — | — | readOnly |
| loops.get | loops | — | — | key: string! | readOnly |
| loops.start | loops | — | — | key: string!, scope: string | — |
| loops.create | loops | — | — | spec_json: string, spec_file: string | — |
| loops.edit | loops | — | — | key: string!, spec_json: string, spec_file: string | — |
| loop-runs.list | loop-runs | — | — | status: string, loop_key: string, limit: number | readOnly |
| loop-runs.get | loop-runs | — | — | id: string! | readOnly |
| loop-runs.advance | loop-runs | — | — | id: string! | — |
| loop-runs.approve | loop-runs | — | — | id: string!, approve: string, reject: string, all: enum | — |
| loop-runs.cancel | loop-runs | — | — | id: string! | destructive |
| loop-runs.delete | loop-runs | — | — | id: string! | destructive |
| activity.list | activity | — | — | kind: string, actor: string, status: enum, limit: number | readOnly |
| activity.log | activity | — | — | summary: string!, kind: string, target: string, status: enum | — |
| activity.delete | activity | — | — | id: string! | destructive |
| settings.list | settings | — | — | — | readOnly |
| settings.set | settings | — | — | key: string!, value: string!, description: string | — |
| settings.delete | settings | — | — | id: string! | destructive |
| sync-jobs.list | sync-jobs | — | — | — | readOnly |
| sync-jobs.update | sync-jobs | — | — | id: string!, enabled: boolean, interval_min: number | — |
| github-stars.sync | github-stars | — | — | — | — |
| integrations.status | integrations | — | — | — | readOnly |
| uploads.add | uploads | — | — | path: string! | — |
| attachments.add | attachments | — | — | type: enum!, id: string!, path: string, url: string, name: string | — |
| attachments.remove | attachments | — | — | type: enum!, id: string!, url: string! | — |

## Original requirements

The requirements as published for CraftBot, kept verbatim as the source the sections above restate.

#### CraftOS Command Center — Requirements

This file records the delivered contract and all subsequent change requests.

##### Changes

- 2026-08-13: The Mission Control page product roadmap card must display live roadmap data fetched from `roadmap_items` (via `api.listRoadmap()`). The card must show: (1) a status summary row with counts for planned, in_progress, done, and cut items; (2) a list of in-progress items with their quarter and owner; (3) a list of upcoming planned items (up to 5); (4) a note linking to Strategy → Roadmap for the full view. When there are no roadmap items, show an empty-state message. The card must not be interactive (read-only overview).
- 2026-08-19: The Mission Control page calendar must be enhanced to display events from roadmap_items (target_date field), compliance_items (due_date field), and user-created custom events stored in a new calendar_events PocketBase collection. The calendar must show colored dot indicators on dates that have events. Clicking a date must show a panel listing events for that day. Users must be able to add custom calendar events (title, date, optional description/type) via a modal. Custom events must persist in PocketBase and survive page refresh. The calendar remains on the Mission page (not a separate page).
- 2026-08-19: The app must be accessible without login when authMode is 'none' (manifest.json). A GET /xapi/config endpoint returns the authMode; the frontend AuthProvider fetches it on mount and if authMode is 'none', sets the user as an authenticated guest (role: admin) so the app renders without requiring login.
- 2026-08-19: The MissionCalendar '+Add' button in the date header (beside the weekday name) must be removed. Clicking a calendar date must open a modal overlay (not an inline panel below the calendar) that shows all events for that day and includes an 'Add event' button to create a new custom calendar event.

- 2026-10-14: In Product → Development cycle task list, add a new cycle item status "Review" (value: review) and display it as a separate status grouping above To do / In progress / Done.
- 2026-10-15: In Product → Development cycle task list, clicking a cycle item must open a dedicated full-page view (not a modal) showing the cycle item fields (including Notes). The Notes editor must be significantly larger for comfortable editing. The cycle item page must include a clear Back control that returns to the Development Cycle view for that version.
- ~~2026-10-15: On the Cycle Item page (Product → Development Cycle), the Notes editor must expand vertically to use most of the available page height (up to just below the Product tabs), so a substantial amount of notes is visible without scrolling inside a small Notes pane.~~
- 2026-10-15: On the Cycle Item page (Product → Development Cycle), the Notes section must not have its own nested scroll area. Notes must keep expanding with its content, and scrolling should happen at the page level instead.

- ~~2026-10-18: Mission Control must display an interactive Operations Todo list snapshot immediately above its Roadmap section, while retaining Operations → Todo list as the full board. Use the same ops_tasks records and existing task APIs; show Todo, Doing, Review and Done counts with at most three ordered cards per status and a See more control that navigates directly to the full Todo list. Users with Operations access can edit task title, description, status, priority, owner, due date and attachments from the snapshot, drag cards between statuses, and reorder cards within a status with persisted order. Include keyboard-accessible editing/status controls and drag handles; make the snapshot usable on a 390px viewport. Preserve existing role restrictions, task records and other Mission Control sections. Provide loading, empty, retryable error and save-failure feedback. Test only in the disposable development environment before promotion.~~

- 2026-10-18: Superseding the previous Mission Control snapshot interaction request: Mission Control and Operations → Todo list must use the same task-board renderer and drag-and-drop logic. Match the original whole-card grab interaction: click a card to edit; drag anywhere on its non-interactive body to move between statuses or reorder within a status. Both views must show the same floating drag preview, target feedback, card styling and keyboard controls (Enter to edit; Space/arrows to drag). Do not require snapshot-only drag handles. Preserve the snapshot immediately above Roadmap, at most three ordered tasks per status with total/hidden counts and See more navigation, while the full board retains all tasks, search, owner filtering and add/edit controls. Both views must persist to the same existing ops_tasks records/APIs; editing includes title, description, status, priority, owner, due date and attachments. Preserve Operations access restrictions, loading/empty/retryable-error/save-failure feedback, 390px usability, other Mission sections and all live task data. Test only in the disposable development environment before promotion.
