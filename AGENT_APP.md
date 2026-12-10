# CraftOS Command Center

Legacy project context and ownership map: see LIVING_UI.md. Binding specification: reference/requirements.md.

## Plan

craftos-command-center-v2_9a07529e.

## Modules

Every operation and every collection an agent can reach belongs to one module. `a2app <app>` lists them; `a2app <app> <module>` lists a module's operations.

| Module | Operations | Collections |
| --- | --- | --- |
| `mission` | 2 | — |
| `priorities` | 5 | `priorities` |
| `announcements` | 3 | `announcements` |
| `calendar` | 4 | `calendar_events` |
| `objectives` | 5 | `objectives` |
| `key-results` | 5 | — |
| `roadmap` | 5 | `roadmap_items` |
| `diagrams` | 5 | — |
| `team` | 5 | `team_members` |
| `candidates` | 5 | `candidates` |
| `products` | 5 | `products` |
| `sprint` | 5 | `sprint_items` |
| `experiments` | 5 | `experiments` |
| `cycles` | 6 | — |
| `cycle-items` | 5 | — |
| `github` | 4 | `github_cache` |
| `content` | 6 | `content_items` |
| `research` | 8 | `research_topics`, `research_runs` |
| `sns` | 3 | `sns_accounts`, `sns_snapshots` |
| `todo` | 5 | — |
| `compliance` | 5 | `compliance_items` |
| `support` | 5 | `support_cases` |
| `dataroom` | 2 | — |
| `metrics` | 3 | — |
| `meetings` | 5 | — |
| `cashflow` | 6 | — |
| `revenue` | 2 | `revenues` |
| `accounts` | 5 | `accounts` |
| `llm-costs` | 5 | — |
| `invoices` | 5 | `invoices` |
| `investor-updates` | 5 | — |
| `reimbursements` | 4 | — |
| `captable` | 1 | — |
| `payroll` | 1 | `payroll_entries` |
| `plan` | 1 | — |
| `crm` | 6 | `crm_records` |
| `notes` | 5 | — |
| `sops` | 5 | — |
| `repo` | 2 | `repo_star_snapshots` |
| `digests` | 4 | — |
| `qa` | 4 | — |
| `company-os` | 2 | — |
| `activity` | 4 | `activity_log` |
| `settings` | 3 | — |
| `sync-jobs` | 2 | — |
| `github-stars` | 1 | — |
| `integrations` | 1 | — |
| `uploads` | 1 | `uploads` |
| `attachments` | 2 | — |
| `access` | 5 | — |
| `records` | 0 | `app_state`, `ui_snapshot`, `ui_screenshot`, `key_results`, `diagram_refs`, `llm_cost_entries`, `cash_flow_entries`, `investor_updates`, `gdrive_data_room_items`, `knowledge_digests`, `knowledge_qa`, `app_settings`, `sync_jobs`, `integration_status_cache`, `memberships`, `invites`, `meta`, `cap_table_entries`, `reimbursement_entries`, `financial_plan`, `dev_cycles`, `cycle_items`, `ops_tasks`, `metric_points` |

## Entities

See `reference/requirements.md` § Data Requirements.

## Operations

Call an operation with `a2app <app> <module> <operation> --param value` (`<app>` is the app directory, its id or its name). A destructive one first answers `approval_required` with an approval key: ask the person, then repeat the call with `--approve <key>`. `a2app <app> --find <word>` locates an operation by name. Every operation below runs on the server in the app's own code: the handler its screens use where they call one, otherwise a server copy of exactly what the screens do.

### mission

- `mission.overview` *(read-only)* — Mission Control summary: cash, burn, runway, MRR/ARR, 12-month series, GitHub stars, today's announcement.
- `mission.visitors` *(read-only)* — Website visitor locations (PostHog, last 30 days) shown on the Mission globe.

### priorities

- `priorities.list` *(read-only)* — List Mission priorities. Params: `limit` (number).
- `priorities.get` *(read-only)* — Get one priority by id. Params: `id` (string, required).
- `priorities.create` — Create a priority. Params: `title` (string, required), `note` (string), `owner` (string), `completed` (boolean), `order_idx` (number).
- `priorities.update` — Update a priority; only the params you pass change. Params: `id` (string, required), `title` (string), `note` (string), `owner` (string), `completed` (boolean), `order_idx` (number).
- `priorities.delete` *(destructive)* — Delete a priority. Params: `id` (string, required).

### announcements

- `announcements.list` *(read-only)* — List daily announcements, newest first. Params: `limit` (number).
- `announcements.set` — Set the announcement for a day (replaces that day's announcement). Params: `content` (string, required), `for_date` (string), `author` (string).
- `announcements.delete` *(destructive)* — Delete an announcement. Params: `id` (string, required).

### calendar

- `calendar.list` *(read-only)* — List Mission calendar events (the custom events people add). Params: `from` (string), `to` (string), `limit` (number).
- `calendar.create` — Add an event to the Mission calendar. Params: `title` (string, required), `event_date` (string, required), `description` (string), `owner` (string).
- `calendar.update` — Update a calendar event; only the params you pass change. Params: `id` (string, required), `title` (string), `event_date` (string), `description` (string), `owner` (string).
- `calendar.delete` *(destructive)* — Delete a calendar event. Params: `id` (string, required).

### objectives

- `objectives.list` *(read-only)* — List objectives (OKRs, each with its key results). Params: `limit` (number).
- `objectives.get` *(read-only)* — Get one objective by id. Params: `id` (string, required).
- `objectives.create` — Create an objective. Params: `title` (string, required), `description` (string), `owner` (string), `period` (string), `status` (active|paused|done|dropped).
- `objectives.update` — Update an objective; only the params you pass change. Params: `id` (string, required), `title` (string), `description` (string), `owner` (string), `period` (string), `status` (active|paused|done|dropped).
- `objectives.delete` *(destructive)* — Delete an objective. Also deletes its key results. Params: `id` (string, required).

### key-results

- `key-results.list` *(read-only)* — List key results. Params: `objective_id` (string), `limit` (number).
- `key-results.get` *(read-only)* — Get one key result by id. Params: `id` (string, required).
- `key-results.create` — Create a key result. Params: `objective_id` (string, required), `title` (string, required), `metric` (string), `start_value` (number), `current_value` (number), `target_value` (number), `owner` (string).
- `key-results.update` — Update a key result; only the params you pass change. Params: `id` (string, required), `objective_id` (string), `title` (string), `metric` (string), `start_value` (number), `current_value` (number), `target_value` (number), `owner` (string).
- `key-results.delete` *(destructive)* — Delete a key result. Params: `id` (string, required).

### roadmap

- `roadmap.list` *(read-only)* — List roadmap items. Without product_id: the company roadmap. Params: `product_id` (string), `limit` (number).
- `roadmap.get` *(read-only)* — Get one roadmap item by id. Params: `id` (string, required).
- `roadmap.create` — Create a roadmap item. Params: `title` (string, required), `description` (string), `quarter` (string), `status` (planned|in_progress|done|cut), `owner` (string), `target_date` (string), `product_id` (string), `github_ref` (string), `prerequisite_ids` (string).
- `roadmap.update` — Update a roadmap item; only the params you pass change. Params: `id` (string, required), `title` (string), `description` (string), `quarter` (string), `status` (planned|in_progress|done|cut), `owner` (string), `target_date` (string), `product_id` (string), `github_ref` (string), `prerequisite_ids` (string).
- `roadmap.delete` *(destructive)* — Delete a roadmap item. Params: `id` (string, required).

### diagrams

- `diagrams.list` *(read-only)* — List diagram references (Strategy > Diagrams). Params: `limit` (number).
- `diagrams.get` *(read-only)* — Get one diagram reference by id. Params: `id` (string, required).
- `diagrams.create` — Create a diagram reference. Params: `name` (string, required), `url` (string), `gdrive_file_id` (string), `description` (string), `last_modified` (string).
- `diagrams.update` — Update a diagram reference; only the params you pass change. Params: `id` (string, required), `name` (string), `url` (string), `gdrive_file_id` (string), `description` (string), `last_modified` (string).
- `diagrams.delete` *(destructive)* — Delete a diagram reference. Params: `id` (string, required).

### team

- `team.list` *(read-only)* — List team members with their profile, Discord activity and page. Params: `limit` (number).
- `team.get` *(read-only)* — Get one team member, including their free-form page (markdown). Params: `id` (string, required).
- `team.create` — Add a team member (admin). Params: `name` (string, required), `role_title` (string), `email` (string), `discord_id` (string), `focus` (string), `status` (active|on_leave|departed).
- `team.update` — Update a team member's profile or page; only the params you pass change. Params: `id` (string, required), `name` (string), `role_title` (string), `email` (string), `discord_id` (string), `focus` (string), `status` (active|on_leave|departed), `page` (string), `page_file` (string), `avatar_path` (string), `avatar` (string).
- `team.delete` *(destructive)* — Remove a team member (admin). Params: `id` (string, required).

### candidates

- `candidates.list` *(read-only)* — List hiring candidates. Params: `limit` (number).
- `candidates.get` *(read-only)* — Get one candidate by id. Params: `id` (string, required).
- `candidates.create` — Create a candidate. Params: `name` (string, required), `role` (string), `stage` (applied|screen|interview|offer|hired|rejected), `next_action` (string), `notes` (string), `source` (string), `email` (string), `link` (string), `salary_expectation` (string), `rating` (number), `interview_date` (string), `rejection_reason` (string).
- `candidates.update` — Update a candidate; only the params you pass change. Changing stage records the stage-change time; hired/rejected is logged. Params: `id` (string, required), `name` (string), `role` (string), `stage` (applied|screen|interview|offer|hired|rejected), `next_action` (string), `notes` (string), `source` (string), `email` (string), `link` (string), `salary_expectation` (string), `rating` (number), `interview_date` (string), `rejection_reason` (string).
- `candidates.delete` *(destructive)* — Delete a candidate. Params: `id` (string, required).

### products

- `products.list` *(read-only)* — List products. Params: `limit` (number).
- `products.get` *(read-only)* — Get one product by id. Params: `id` (string, required).
- `products.create` — Create a product. Params: `name` (string, required), `description` (string), `github_repo` (string).
- `products.update` — Update a product; only the params you pass change. Params: `id` (string, required), `name` (string), `description` (string), `github_repo` (string).
- `products.delete` *(destructive)* — Delete a product. Refused while the product still has sprint items or experiments. Params: `id` (string, required).

### sprint

- `sprint.list` *(read-only)* — List sprint board items. Params: `product_id` (string), `limit` (number).
- `sprint.get` *(read-only)* — Get one sprint item by id. Params: `id` (string, required).
- `sprint.create` — Create a sprint item. Params: `product_id` (string, required), `title` (string, required), `description` (string), `status` (backlog|doing|review|done), `owner` (string), `sprint` (string), `estimate` (number), `order_idx` (number).
- `sprint.update` — Update a sprint item; only the params you pass change. Params: `id` (string, required), `product_id` (string), `title` (string), `description` (string), `status` (backlog|doing|review|done), `owner` (string), `sprint` (string), `estimate` (number), `order_idx` (number).
- `sprint.delete` *(destructive)* — Delete a sprint item. Params: `id` (string, required).

### experiments

- `experiments.list` *(read-only)* — List product ideas / experiments. Params: `product_id` (string), `limit` (number).
- `experiments.get` *(read-only)* — Get one experiment by id. Params: `id` (string, required).
- `experiments.create` — Create an experiment. Params: `product_id` (string), `name` (string, required), `hypothesis` (string), `status` (planned|running|shipped|killed), `metric` (string), `result` (string), `decided_at` (string), `owner` (string).
- `experiments.update` — Update an experiment; only the params you pass change. Params: `id` (string, required), `product_id` (string), `name` (string), `hypothesis` (string), `status` (planned|running|shipped|killed), `metric` (string), `result` (string), `decided_at` (string), `owner` (string).
- `experiments.delete` *(destructive)* — Delete an experiment. Params: `id` (string, required).

### cycles

- `cycles.list` *(read-only)* — List development cycles (releases). Params: `product_id` (string), `limit` (number).
- `cycles.get` *(read-only)* — Get one development cycle by id. Params: `id` (string, required).
- `cycles.create` — Create a development cycle. Seeds the standard release checklist. Params: `product_id` (string), `version` (string, required), `status` (active|released), `due_date` (string), `owner` (string), `notes` (string).
- `cycles.update` — Update a development cycle; only the params you pass change. Params: `id` (string, required), `product_id` (string), `version` (string), `status` (active|released), `due_date` (string), `owner` (string), `notes` (string).
- `cycles.delete` *(destructive)* — Delete a development cycle. Params: `id` (string, required).
- `cycles.check` — Tick or untick one release-checklist step of a development cycle. Params: `id` (string, required), `step` (string, required), `done` (boolean, required).

### cycle-items

- `cycle-items.list` *(read-only)* — List development cycle items (features, tickets, bugs). Params: `cycle_id` (string), `assignee` (string), `limit` (number).
- `cycle-items.get` *(read-only)* — Get one cycle item by id. Params: `id` (string, required).
- `cycle-items.create` — Create a cycle item. Params: `cycle_id` (string, required), `product_id` (string), `title` (string, required), `kind` (feature|ticket|bug), `priority` (high|medium|low|hold), `status` (todo|in_progress|review|done), `assignee` (string), `notes` (string), `order_idx` (number).
- `cycle-items.update` — Update a cycle item; only the params you pass change. Params: `id` (string, required), `cycle_id` (string), `product_id` (string), `title` (string), `kind` (feature|ticket|bug), `priority` (high|medium|low|hold), `status` (todo|in_progress|review|done), `assignee` (string), `notes` (string), `order_idx` (number).
- `cycle-items.delete` *(destructive)* — Delete a cycle item. Params: `id` (string, required).

### github

- `github.overview` *(read-only)* — A product's GitHub repo: description, stars, forks, open issues, README. Params: `product_id` (string, required).
- `github.issues` *(read-only)* — A product's open and recently closed GitHub issues. Params: `product_id` (string, required).
- `github.pulls` *(read-only)* — A product's open and recently closed GitHub pull requests. Params: `product_id` (string, required).
- `github.issue-state` — Close or reopen a GitHub issue of a product's repo. Params: `product_id` (string, required), `number` (number, required), `state` (open|closed, required).

### content

- `content.list` *(read-only)* — List content items (Growth pipeline). Params: `limit` (number).
- `content.get` *(read-only)* — Get one content item by id. Params: `id` (string, required).
- `content.create` — Create a content item. Params: `title` (string, required), `channel` (blog|x|linkedin|youtube|newsletter|other), `status` (idea|brief|draft|review|scheduled|published), `publish_date` (string), `owner` (string), `url` (string), `summary` (string), `body` (string), `body_file` (string), `parent_id` (string), `source` (string).
- `content.update` — Update a content item; only the params you pass change. Params: `id` (string, required), `title` (string), `channel` (blog|x|linkedin|youtube|newsletter|other), `status` (idea|brief|draft|review|scheduled|published), `publish_date` (string), `owner` (string), `url` (string), `summary` (string), `body` (string), `body_file` (string), `parent_id` (string), `source` (string).
- `content.delete` *(destructive)* — Delete a content item. Params: `id` (string, required).
- `content.repurpose` — Draft channel versions of a content item with the AI (one new draft per channel). Params: `id` (string, required), `channels` (string, required).

### research

- `research.list` *(read-only)* — List research pipelines (topics) with their latest run.
- `research.create` — Create a research pipeline. Params: `name` (string, required), `keywords` (string), `notes` (string).
- `research.update` — Update a research pipeline; only the params you pass change. Params: `id` (string, required), `name` (string), `keywords` (string), `notes` (string).
- `research.delete` *(destructive)* — Delete a research pipeline and all its reports. Params: `id` (string, required).
- `research.run` — Run a research pipeline now (collects sources, writes a report; takes a while). Params: `id` (string, required).
- `research.runs` *(read-only)* — List a research pipeline's runs (newest first). Params: `id` (string, required).
- `research.report` *(read-only)* — Get one research run with its full report. Params: `run_id` (string, required).
- `research.promote` — Turn a finished research report into a content idea. Params: `run_id` (string, required), `title` (string), `channel` (blog|x|linkedin|youtube|newsletter|other).

### sns

- `sns.list` *(read-only)* — Social accounts (Facebook, LinkedIn, YouTube, X, Discord, TikTok) with metrics and 90-day follower history.
- `sns.update` — Edit a social account's profile or hand-entered metrics; only the params you pass change. Metrics a sync fills automatically are ignored. Params: `platform` (facebook|linkedin|youtube|x|discord|tiktok, required), `handle` (string), `url` (string), `notes` (string), `followers` (number), `posts` (number), `views` (number), `last_post_at` (string), `last_post_title` (string), `last_post_url` (string).
- `sns.sync` — Refresh the social metrics that sync automatically (YouTube, Discord, LinkedIn).

### todo

- `todo.list` *(read-only)* — List operations todo list tasks. Params: `status` (todo|doing|review|done), `limit` (number).
- `todo.get` *(read-only)* — Get one task by id. Params: `id` (string, required).
- `todo.create` — Create a task. Params: `title` (string, required), `description` (string), `status` (todo|doing|review|done), `owner` (string), `priority` (high|medium|low), `due_date` (string), `order_idx` (number).
- `todo.update` — Update a task; only the params you pass change. Params: `id` (string, required), `title` (string), `description` (string), `status` (todo|doing|review|done), `owner` (string), `priority` (high|medium|low), `due_date` (string), `order_idx` (number).
- `todo.delete` *(destructive)* — Delete a task. Params: `id` (string, required).

### compliance

- `compliance.list` *(read-only)* — List compliance items. Params: `limit` (number).
- `compliance.get` *(read-only)* — Get one compliance item by id. Params: `id` (string, required).
- `compliance.create` — Create a compliance item. Params: `name` (string, required), `category` (string), `status` (todo|in_progress|done|blocked|na), `due_date` (string), `owner` (string), `notes` (string).
- `compliance.update` — Update a compliance item; only the params you pass change. Params: `id` (string, required), `name` (string), `category` (string), `status` (todo|in_progress|done|blocked|na), `due_date` (string), `owner` (string), `notes` (string).
- `compliance.delete` *(destructive)* — Delete a compliance item. Params: `id` (string, required).

### support

- `support.list` *(read-only)* — List support tickets. Params: `limit` (number).
- `support.get` *(read-only)* — Get one support ticket by id. Params: `id` (string, required).
- `support.create` — Open a support ticket. Written to the support workbook first, then the app. Params: `problem` (string, required), `account_id` (string), `product` (string), `reported_date` (string), `priority` (P1|P2|P3), `owner` (string), `status` (open|in_progress|waiting|closed), `next_action` (string), `due_date` (string), `resolution` (string), `source` (string).
- `support.update` — Update a support ticket; only the params you pass change. Written to the workbook first. Params: `id` (string, required), `problem` (string), `account_id` (string), `product` (string), `reported_date` (string), `priority` (P1|P2|P3), `owner` (string), `status` (open|in_progress|waiting|closed), `next_action` (string), `due_date` (string), `resolution` (string), `source` (string), `evidence_date` (string).
- `support.delete` *(destructive)* — Delete a support ticket (also from the workbook). Params: `id` (string, required).

### dataroom

- `dataroom.list` *(read-only)* — List the Google Drive data room files (last synced copy).
- `dataroom.sync` — Re-read the Google Drive data room folder now.

### metrics

- `metrics.dashboard` *(read-only)* — Company KPIs (Operations > Metrics / KPIs), live: Stripe MRR and customers by month, cash and runway, GitHub stars per product repo, social followers, craftbot.live visitors (PostHog) with top events and countries, CRM stage mix per track and weekly outreach, plus when each source last synced. Params: `days` (number).
- `metrics.refresh` — Re-sync the metric sources now (Stripe revenue, social accounts, GitHub stars, the metrics snapshot with PostHog) and return the fresh dashboard with each job's result. Takes up to a minute. Params: `days` (number).
- `metrics.investor-view` *(read-only)*: the Investor dashboard's data (the page investor accounts see; sidebar Investor view for the team): latest investor update marked Sent (highlights, asks); MRR, ARR and paying customers by month; cash on hand, average monthly burn, runway, projected cash-out month and money in/out per month; full daily series of website visitors, new visitors, pageviews, signups, instances created, waitlist joins, GitHub stars (main repo) and total followers; the 30-day funnel (visited, waitlist, signed up, created an instance); top visitor countries; roadmap by product for this quarter; this quarter's goals with key results; team; and when each source last synced. Same numbers as Money, Mission and Metrics.

### meetings

- `meetings.list` *(read-only)* — List meeting notes (Operations > Meetings), newest meeting date first: name, title, date, participants, purpose and a body excerpt. Params: `search` (string), `limit` (number).
- `meetings.get` *(read-only)* — Read one meeting note: title, date, timezone, participants, purpose, source and the markdown body (its sections). Params: `name` (string, required).
- `meetings.create` — Create a meeting note in the company repo (operations/meetings/<date>-<title>.md, the repo's meeting record format). The body holds the sections: ## Discussion and evidence, ## Decisions, ## Actions, ## Open questions and follow-up. Params: `title` (string, required), `date` (string, required), `timezone` (string), `participants` (string), `purpose` (string), `source` (string), `content` (string), `content_file` (string).
- `meetings.update` — Edit a meeting note; only the params you pass change. Changing the title or date renames the file; the answer gives the new name. Params: `name` (string, required), `title` (string), `date` (string), `timezone` (string), `participants` (string), `purpose` (string), `source` (string), `content` (string), `content_file` (string), `append` (boolean).
- `meetings.delete` *(destructive)* — Delete a meeting note from the company repo. Params: `name` (string, required).

### cashflow

- `cashflow.list` *(read-only)* — List cash-flow ledger entries, newest first. Params: `kind` (income|expense), `limit` (number).
- `cashflow.get` *(read-only)* — Get one cash-flow entry by id. Params: `id` (string, required).
- `cashflow.summary` *(read-only)* — 12-month cash-flow rollup: cash now, average burn, runway, per-month series. Params: `currency` (usd|jpy).
- `cashflow.create` — Record a cash-flow entry (keeps USD and JPY amounts in sync). Params: `occurred_at` (string, required), `kind` (income|expense, required), `amount` (number, required), `currency` (USD|JPY), `category` (revenue|investment|refund|salary|llm|saas|marketing|infra|contractor|office|taxes|reimbursement|other), `description` (string).
- `cashflow.update` — Update a cash-flow entry; only the params you pass change. amount is in USD when editing. Params: `id` (string, required), `occurred_at` (string), `kind` (income|expense), `amount` (number), `currency` (USD|JPY), `category` (revenue|investment|refund|salary|llm|saas|marketing|infra|contractor|office|taxes|reimbursement|other), `description` (string).
- `cashflow.delete` *(destructive)* — Delete a cash-flow entry. Params: `id` (string, required).

### revenue

- `revenue.list` *(read-only)* — Monthly revenue snapshots (MRR, ARR, customers) from Stripe. Params: `limit` (number).
- `revenue.sync` — Recompute this month's MRR/ARR from Stripe now.

### accounts

- `accounts.list` *(read-only)* — List monthly account snapshots (cash balance, burn). Params: `limit` (number).
- `accounts.get` *(read-only)* — Get one account snapshot by id. Params: `id` (string, required).
- `accounts.create` — Create an account snapshot. Runway is computed. Params: `period_month` (string, required), `cash_balance` (number), `monthly_burn` (number), `notes` (string).
- `accounts.update` — Update an account snapshot; only the params you pass change. Params: `id` (string, required), `period_month` (string), `cash_balance` (number), `monthly_burn` (number), `notes` (string).
- `accounts.delete` *(destructive)* — Delete an account snapshot. Params: `id` (string, required).

### llm-costs

- `llm-costs.list` *(read-only)* — List LLM cost entries. Params: `limit` (number).
- `llm-costs.get` *(read-only)* — Get one LLM cost entry by id. Params: `id` (string, required).
- `llm-costs.create` — Create a LLM cost entry. Params: `period_month` (string, required), `vendor` (string), `model` (string), `cost` (number), `tokens` (number), `notes` (string).
- `llm-costs.update` — Update a LLM cost entry; only the params you pass change. Params: `id` (string, required), `period_month` (string), `vendor` (string), `model` (string), `cost` (number), `tokens` (number), `notes` (string).
- `llm-costs.delete` *(destructive)* — Delete a LLM cost entry. Params: `id` (string, required).

### invoices

- `invoices.list` *(read-only)* — List invoices. Params: `limit` (number).
- `invoices.get` *(read-only)* — Get one invoice by id. Params: `id` (string, required).
- `invoices.create` — Create an invoice. Params: `counterparty` (string, required), `amount` (number), `due_date` (string), `status` (open|sent|paid|overdue|void), `invoice_number` (string), `notes` (string).
- `invoices.update` — Update an invoice; only the params you pass change. Params: `id` (string, required), `counterparty` (string), `amount` (number), `due_date` (string), `status` (open|sent|paid|overdue|void), `invoice_number` (string), `notes` (string).
- `invoices.delete` *(destructive)* — Delete an invoice. Params: `id` (string, required).

### investor-updates

- `investor-updates.list` *(read-only)* — List investor updates. Params: `limit` (number).
- `investor-updates.get` *(read-only)* — Get one investor update by id. Params: `id` (string, required).
- `investor-updates.create` — Create an investor update. Params: `period_month` (string, required), `title` (string, required), `draft_md` (string), `highlights` (string), `asks` (string), `status` (draft|sent), `sent_at` (string).
- `investor-updates.update` — Update an investor update; only the params you pass change. Params: `id` (string, required), `period_month` (string), `title` (string), `draft_md` (string), `highlights` (string), `asks` (string), `status` (draft|sent), `sent_at` (string).
- `investor-updates.delete` *(destructive)* — Delete an investor update. Params: `id` (string, required).

### reimbursements

- `reimbursements.list` *(read-only)* — List reimbursement claims (app-submitted and from the company repo). Params: `status` (pending|submitted|approved|rejected|paid), `limit` (number).
- `reimbursements.submit` — Submit a reimbursement claim. Params: `purpose` (string, required), `total` (number, required), `currency` (USD|JPY), `employee` (string), `department` (string), `submitted` (string), `period` (string), `notes` (string), `receipt_paths` (string).
- `reimbursements.decide` — Approve or reject a reimbursement claim (admin). Approval records the expense in cash flow. Params: `id` (string, required), `decision` (approved|rejected, required), `note` (string).
- `reimbursements.delete` *(destructive)* — Delete an app-submitted claim (and its cash-flow entry). Params: `id` (string, required).

### captable

- `captable.list` *(read-only)* — Cap table entries (read-only mirror of the company repo).

### payroll

- `payroll.list` *(read-only)* — Payroll entries (read-only mirror of the company repo). Params: `limit` (number).

### plan

- `plan.list` *(read-only)* — Financial plan months and assumptions (read-only mirror of the company repo).

### crm

- `crm.list` *(read-only)* — List relationship (CRM) records. Params: `track` (01-investors-seed-us|02-leads-craftbot-live|03-developers-oss|04-creators-commission|05-collaborators-reach|06-enterprise-direct), `limit` (number).
- `crm.get` *(read-only)* — Get one relationship record. Params: `id` (string, required).
- `crm.create` — Add a relationship to a CRM track. Written to that track's Excel workbook first, then the app; refused if it duplicates an existing record unless allow_duplicate. Params: `track` (01-investors-seed-us|02-leads-craftbot-live|03-developers-oss|04-creators-commission|05-collaborators-reach|06-enterprise-direct, required), `name` (string, required), `organization` (string), `role` (string), `market` (string), `source_url` (string), `why_fit` (string), `status` (Researching|Verified|Contacted|Replied|Qualified|Accepted|Declined), `priority` (P1|P2|P3), `owner` (string), `contact_path` (string), `notes` (string), `last_contact` (string), `outcome` (string), `next_action` (string), `next_action_date` (string), `email` (string), `do_not_contact` (string), `allow_duplicate` (boolean).
- `crm.update` — Update a relationship record; only the params you pass change. Written to the Excel workbook first (fails if the workbook is open in Excel). Params: `id` (string, required), `status` (Researching|Verified|Contacted|Replied|Qualified|Accepted|Declined), `priority` (P1|P2|P3), `owner` (string), `contact_path` (string), `notes` (string), `last_contact` (string), `outcome` (string), `next_action` (string), `next_action_date` (string), `email` (string), `do_not_contact` (string).
- `crm.pipeline` *(read-only)* — Per-track funnel and pipeline summary.
- `crm.import` — Re-import every CRM/finance workbook from the company repo into the app.

### notes

- `notes.list` *(read-only)* — List notes/articles (Knowledge > Notes) with an excerpt each. Params: `limit` (number).
- `notes.get` *(read-only)* — Read a note in full (markdown). Params: `name` (string, required).
- `notes.create` — Create a note/article (stored in the company repo under note/). To include an image, upload it with uploads.add and put the returned markdown in the content. Params: `title` (string, required), `content` (string), `content_file` (string).
- `notes.update` — Edit a note; only the params you pass change. Params: `name` (string, required), `title` (string), `content` (string), `content_file` (string), `append` (boolean).
- `notes.delete` *(destructive)* — Delete a note. Params: `name` (string, required).

### sops

- `sops.list` *(read-only)* — List SOPs (Knowledge > SOPs) with their category, owner, status and review dates. Params: `category` (string), `status` (active|draft|archived), `limit` (number).
- `sops.get` *(read-only)* — Read an SOP in full (markdown). Params: `name` (string, required).
- `sops.create` — Create an SOP (stored in the company repo under operations/sops/). Params: `title` (string, required), `content` (string), `content_file` (string), `category` (string), `owner` (string), `status` (active|draft|archived), `last_reviewed` (string), `review_cadence_days` (number).
- `sops.update` — Edit an SOP; only the params you pass change. Params: `name` (string, required), `title` (string), `content` (string), `content_file` (string), `append` (boolean), `category` (string), `owner` (string), `status` (active|draft|archived), `last_reviewed` (string), `review_cadence_days` (number).
- `sops.delete` *(destructive)* — Delete an SOP. Params: `name` (string, required).

### repo

- `repo.list` *(read-only)* — List a folder of the company repo (Knowledge > Repo). Entries carry localPath for reading binaries directly. Params: `dir` (string).
- `repo.read` *(read-only)* — Read a text file from the company repo. Params: `path` (string, required).

### digests

- `digests.list` *(read-only)* — List daily digests. Params: `limit` (number).
- `digests.get` *(read-only)* — Get one digest by id. Params: `id` (string, required).
- `digests.delete` *(destructive)* — Delete a digest. Params: `id` (string, required).
- `digests.generate` — Generate the daily digest from the last 24h of activity (AI when available). Params: `for_date` (string).

### qa

- `qa.list` *(read-only)* — List past Knowledge Q&A answers. Params: `limit` (number).
- `qa.get` *(read-only)* — Get one Q&A entry by id. Params: `id` (string, required).
- `qa.ask` — Ask the Knowledge Q&A a question (answered from recent activity; saved to the Q&A list). Params: `question` (string, required).
- `qa.delete` *(destructive)* — Delete a Q&A entry. Params: `id` (string, required).

### company-os

- `company-os.status` *(read-only)* — Git status of the company repo copy (branch, ahead/behind, last commit, local changes).
- `company-os.sync` *(destructive)* — Two-way sync of the company repo: commits local changes, pulls, and PUSHES to GitHub. Only when the user asks.

### activity

- `activity.list` *(read-only)*: activity log, newest first. Filters combine. Params: `kind` (string), `actor` (string), `status` (info|success|warning|error), `source` (people|agent|scheduler), `issues` (boolean), `q` (string), `since` (string), `before` (string), `limit` (number, max 200).
- `activity.daily` *(read-only)*: activity per day for the last N days, split by source (people, AI agent, scheduler), with warnings and errors counted. Params: `days` (number), `tz` (number).
- `activity.log` — Write an entry to the activity log. Params: `summary` (string, required), `kind` (string), `target` (string), `status` (info|success|warning|error).
- `activity.delete` *(destructive)* — Delete an activity log entry. Params: `id` (string, required).

### settings

- `settings.list` *(read-only)* — App settings (key/value).
- `settings.set` — Create or update an app setting by key. Params: `key` (string, required), `value` (string, required), `description` (string).
- `settings.delete` *(destructive)* — Delete an app setting. Params: `id` (string, required).

### sync-jobs

- `sync-jobs.list` *(read-only)* — Background sync jobs with their interval, last run and last error.
- `sync-jobs.update` — Enable/disable a sync job or change its interval. Params: `id` (string, required), `enabled` (boolean), `interval_min` (number).

### github-stars

- `github-stars.sync` — Refresh the GitHub star count shown on Mission Control now.

### integrations

- `integrations.status` *(read-only)* — Which CraftBot integrations the app can reach right now.

### uploads

- `uploads.add` — Upload a local file (image, PDF, doc, sheet, zip; max 10 MB) to the app. Returns its url and a ready markdown snippet for notes/SOPs. Params: `path` (string, required).

### attachments

- `attachments.add` — Attach a local file or a link to a board card (todo, sprint, candidate, experiment, cycle, cycle item). Params: `type` (todo|sprint|candidates|experiments|cycles|cycle-items, required), `id` (string, required), `path` (string), `url` (string), `name` (string).
- `attachments.remove` — Remove an attachment from a board card. Params: `type` (todo|sprint|candidates|experiments|cycles|cycle-items, required), `id` (string, required), `url` (string, required).

### access

- `access.list` *(read-only)*: every account that can sign in: email, name, role (investor, viewer, editor, operator, admin, pending), whether it is active, its last visit, and when an unused setup link expires.
- `access.invite`: create an account (Investor by default) and a one-time setup link, valid 7 days, where the person sets their own password. Returns `link.url` for this computer; for someone elsewhere, append the link's fragment (`#/setup/...`) to the app's public share link from CraftBot. Params: `email` (string, required), `name` (string), `role` (investor|viewer|editor|operator|admin).
- `access.setup-link`: a new one-time setup link for an existing account (invite again, or reset a forgotten password). Older unused links for that account stop working. Params: `email` (string, required).
- `access.set-role`: change an account's role; the last admin cannot be demoted. Params: `email` (string, required), `role` (investor|viewer|editor|operator|admin, required).
- `access.deactivate` *(destructive)*: stop an account from signing in (the record stays; an admin can approve it again). Params: `email` (string, required).

## Conventions

### 2026-12-05: accounts, investor access and the Investor dashboard

Every person signs in. `manifest.authMode` stays `none` for the framework, so CraftBot and the agent keep acting as the owner through the agent token (`X-A2App-Token`, an admin in `lib_auth.auth`), but the app never treats an anonymous request as anyone: a CraftBot share-link visitor reaches PocketBase as the app's own View.

- **Roles** (`lib_auth.js`, mirrored for display in `frontend/src/app/access.ts`): the team ladder viewer < editor < operator < admin, plus `investor` outside the ladder. An investor passes only routes that opt in with `A.auth(e, role, { investor: true })` (Mission, Strategy and Investor dashboard reads) and never a write. A route that adds data an investor page needs must opt in explicitly; everything else stays closed by default. In `crud_cfg.js`, `investor: true` opens list/get of a collection, and an action with no role is admin-only.
- **Side doors closed**: migration `1700000420_accounts_and_locked_rules.js` made every app collection superuser-only (the UI goes through `/xapi`; the agent token acts as the superuser) and turned off PocketBase's own password sign-in on `users`. A new collection must keep `null` rules. `access_guard.pb.js` closes `/api/_a2app/tasks|events` to non-admins. `/api/ops/*` needs the agent token or a signed-in admin.
- **Joining**: Settings > Users & roles > Invite creates the account and a one-time link (`account_links` stores only its SHA-256). The link opens `#/setup/<token>` (SetupPage). Self sign-up still lands in Pending for approval. Sessions last 30 days; an HttpOnly `ccc_files` cookie (a narrower token) lets `<img>` and download links reach the company-os file routes (`{ cookie: true }`).
- **Investor shell** (`InvestorShell.tsx`): a top bar with Mission, Strategy and the Investor dashboard. Mission hides the repo sync badge and the presentation toggle for investors; the calendar's add and delete are for editors; compliance deadlines are admin-only in `/xapi/calendar/feed`.
- **Investor dashboard** (`InvestorView.tsx`, data `lib_investor.overview`): one period switch drives grouped KPI tiles (revenue, cash, users, community); a tile opens in the explorer (chart or table, CSV download, plain summary); then the 30-day funnel, top countries, roadmap, goals, team and source freshness. Signups, instances created and waitlist joins are `product.*` metric points written by the hourly `metrics_snapshot` job from PostHog. The CRM fundraising pipeline and the cap table are deliberately not shown.

### Ownership map

### 2026-10-18 — Mission Control operations snapshot

Add a bounded, interactive view of existing ops_tasks immediately before Mission Control's Roadmap. The full Operations Todo list remains. OpsTasksTab supports compact snapshot mode and reuses the task editor and existing listOpsTasks/updateOpsTask APIs. OpsTaskBoard (in viz/OpsSnapshotBoard.tsx) is the shared renderer for BOTH Operations and Mission: whole-card pointer/keyboard dragging, one floating overlay, target feedback and the same click-to-edit callback. Only limitPerColumn differs: three for Mission and unlimited for Operations. Both use the same reorder persistence handler, card styling and editor. Total/hidden counts and See more remain on Mission; full-board filters remain on Operations. MainView supplies navigation to the full Operations Todo list. Preserve existing Operations role access.

No new entities, migrations or operations are required: todo.list/get/update already expose the same ops_tasks records and order_idx field. No snapshot data is stored separately. All task edits continue through the existing /xapi task handlers, matching the agent operations.

Editable areas remain frontend/src/app/, new pb/pb_migrations only, pb/pb_hooks/ops.pb.js/helper modules, operations.json, reference/requirements.md and this file. Never modify kit/system files or live task data for testing.

### Ownership map

- **System-owned (hash-locked, from the `blueprint-pocketbase-kit` toolkit — never edit):** `manifest.json`, `pb-serve.mjs`, `pb-fetch.mjs`, `pb-check.mjs`, `pb-build.mjs`, `pb/pb_hooks/_a2app.pb.js`, `pb/pb_hooks/_a2app_impl.js`, `pb/pb_hooks/_a2app_rules.js`, `pb/pb_hooks/_compat_lib.js`, `pb/pb_hooks/_compat_rules.js`, `pb/pb_hooks/_compat_system.js`, `pb/pb_hooks/_system.pb.js`, `pb/pb_hooks/_triggers.pb.js`, `pb/pb_hooks/_triggers_lib.js`, `pb/pb_hooks/_craftbot_bridge.js`.
- **Agent-owned:** `operations.json`, `events.json`, `AGENT_APP.md`, `reference/`, `pb/pb_hooks/a2app_routes.pb.js` (regenerate with `tools/agent-app-migrate` rather than hand-edit), every other file under `pb/pb_hooks/` and `pb/pb_migrations/`, and `frontend/`.

## Checklist

Build and verification tasks live in `reference/tasks.md`.
