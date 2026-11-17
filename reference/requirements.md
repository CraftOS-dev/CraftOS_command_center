# Requirements: CraftOS Command Center

PART A — REQUIREMENTS (SRS). User-approved before build; frozen after; changes via ## Changes.

## Introduction

### Purpose
CraftOS Command Center is the owner's own command center for running the CraftOS startup, used in the browser on the owner's machine, standalone or inside CraftBot. Its one job is to show where the company stands and keep its operating records in one place: Mission Control for the day, then Strategy, People, Product, Growth, Relationships, Money, Operations, Knowledge, Activity, Workflows and Settings. Much of its data lives in the company_os git repository cloned at data/company_os: meetings, notes, SOPs and operating loops are Markdown files there, and the CRM, customer support, cap table, payroll, reimbursement and financial-plan workbooks are mirrored from it, with CRM and support edits written back into the workbooks. Live figures come from the cash-flow ledger, Stripe, GitHub, PostHog, the social accounts and the CRM, kept current by background sync jobs. The company's AI agent works on the same data through A2App with the 212 operations declared in operations.json, which run the same handlers the screens use.

### Scope
**Goals**
1. Mission Control shows runway, MRR, GitHub stars, today's announcement, the visitor globe, a calendar of roadmap, compliance and custom dates, the Operations todo snapshot and a roadmap summary on one page that re-reads itself every 30 seconds.
2. Cash, average burn and runway are computed in one place (`lib_cashflow.js`) from the `cash_flow_entries` ledger, so Mission Control, Money and Metrics / KPIs always show the same figures.
3. The company_os repository stays the source of truth: a CRM or support edit made in the app is written into its Excel workbook before the mirror changes, a meeting, note, SOP or loop edit is written to its Markdown file, and workbook edits made outside the app reach the app within one 2-minute importer cycle.
4. Metrics / KPIs keeps one value per metric per day (GitHub stars, social followers, CRM stages, website visitors) from the hourly snapshot job, and every source shows when it last synced.
5. With presentation mode on, the Money place and every sensitive figure listed in F-SHL-9 are not rendered at all.

**Core functionalities:** Mission Control dashboard · OKRs, company roadmap and go-to-market canvas · team profiles and hiring funnel · products with GitHub dashboard, roadmap, GitHub board, development cycles, sprint and ideas · content pipeline, content calendar, research pipelines and social accounts · relationships over six CRM workbooks · cash flow, Stripe revenue, cap table, payroll, reimbursements, financial plan and investor updates · operations todo list, compliance, data room, metrics dashboards, customer support and meetings · command-center documents, notes, SOPs, repository browser, daily digests and Q&A · activity log · workflows and operating loops · app settings, sync jobs, integrations and users · presentation mode · company_os repository sync

### Approval
Approved by the owner as built (first version 2026-08-11, evolved since); carried over unchanged when the app moved to the Agent App Framework on 2026-11-17. This document restates those requirements in the framework's form without changing any feature.

## Product Description

### Product Perspective
`authMode: none`: the framework does no sign-in, and under this mode the app does none either. `GET /xapi/config` answers `none`, the View enters as a guest with the admin role, and every backend route (`lib_auth.auth`) treats the caller as an administrator; a caller presenting the app's `.agent-token` (as `X-A2App-Token`) acts as an administrator agent named after the calling agent (`X-A2App-Agent`), so Activity and authored documents credit it. The app keeps its own sign-in for any other mode: the built-in `users` auth collection extended with username, role and active flag, a 24-hour HS256 token signed with a secret kept in `meta`, a role ladder (pending, viewer, editor, operator, admin), registration where the first account becomes admin and later ones wait for approval, and Settings, Users & roles. Integrations come through the host: `pb/pb_hooks/_craftbot_bridge.js` gives `callLLM` (answered by CraftBot or by the framework bridge) and `callAction` / `callIntegration` (CraftBot only); other sources are read directly from public APIs (see ## External Interfaces). The company's documents and workbooks are deliberately not stored in the app's own database: they stay in the company_os git repository, read from disk at request time or mirrored by `scripts/import_company_data.py`, and local `git` and Python run the repository sync, the importer and the workbook write-back.

### User Characteristics
The owner (founder) of CraftOS, working with the team's shared records: teammates have profiles and pages, candidates and CRM rows have owners, and tasks and cycle items have assignees picked from the app's user names. It is used in a desktop browser with the full sidebar (expanded from 1280 px, a collapsed rail from 768 px) and on phones with a bottom bar below 768 px, standalone or embedded in CraftBot, whose theme it follows. The work follows the company's routines: Mission Control and the day's announcement daily, daily digests, operating loops on their cadences, monthly money snapshots and investor updates, and release cycles per product version.

### Constraints
- C-1: Cash, average monthly burn and runway come only from the `cash_flow_entries` ledger (`lib_cashflow.summary`): cash is the running sum of income minus expenses, average burn is the mean expense of the most recent three closed months (the current month excluded), and runway is cash divided by average burn. Mission Control, Money and Metrics / KPIs all read this summary; the `accounts` snapshots are not used for these figures.
- C-2: Money is stored as decimal numbers. A cash-flow entry keeps a USD `amount`, a yen `amount_jpy` and its `fx_rate`: an entry typed in JPY keeps its yen and is converted to USD, a USD entry gets its yen equivalent, both at the yen rate from the `fx_rates_usd` setting (150 JPY per USD when unset). Stripe MRR is converted to USD per subscription currency with the same setting (1/149 USD per JPY when unset), and an unknown currency is reported, never counted as USD.
- C-3: The company_os workbooks are the source of truth for relationships (six CRM tracks), customer support cases, the cap table, payroll, repository reimbursement claims and the financial plan. Only CRM rows and support cases are written from the app, into the workbook first; the cap table, payroll, financial plan and repository claims are read-only mirrors.
- C-4: Meetings (`operations/meetings/`), notes (`note/`), SOPs (`operations/sops/`) and operating loops (`operations/operating-loops/`) are Markdown files in the company_os repository and the files are the source of truth; the `loops` collection mirrors loop frontmatter and owns only the card layout.
- C-5: The company_os repository is never synced on a timer: a full sync (commit local changes, rebase onto the remote, push) runs only when a person clicks the Company OS badge or "Sync repo", or an agent calls `company-os.sync` at the user's request. A pull conflict aborts the rebase and leaves the working tree as it was.
- C-6: Where sign-in applies, a viewer sees Mission Control only; an editor also works in Strategy, People, Product, Growth, Relationships, Knowledge and Workflows; an operator also runs the language-model actions (research runs, repurposing, digests, Q&A, workflow runs, loop runs, workbook re-import); an admin also has Money, Operations, Activity, Settings and user management. A teammate's profile and page are editable by an admin or by the user whose email matches the teammate's, and only an admin changes the teammate's email.
- C-7: Deletions are guarded: a product with sprint items or experiments cannot be deleted, built-in workflows cannot be deleted, deleting an objective deletes its key results, the Development Cycle screen deletes a cycle's items before the cycle, and the last active admin cannot be demoted or deactivated.
- C-8: There is one announcement per day: posting for a day replaces that day's announcement (unique `for_date`).
- C-9: A reimbursement claim needs a purpose and a positive amount in JPY or USD and takes at most 5 receipts uploaded through the app. Only an undecided claim (a pending app claim, or a submitted repository claim) can be decided, only by an admin; approving records an expense in the cash-flow ledger (category reimbursement) linked to the claim, a zero-amount row cannot be approved, and deleting an app claim also deletes its cash-flow entry.
- C-10: Uploads accept .png, .jpg, .jpeg, .gif, .webp, .svg, .pdf, .txt, .md, .csv, .json, .doc, .docx, .xls, .xlsx, .ppt, .pptx and .zip files up to 10 MB each, stored on the `uploads` collection and served from the app's own origin.
- C-11: An operating loop has at most one active run (running, waiting for approval or pending). A gate step parks the run until the founder decides, the write step applies only approved proposals, and a loop sends nothing outside the app.
- C-12: Agent operations take days as YYYY-MM-DD, months as YYYY-MM and roadmap quarters and objective periods as YYYY-Qn; relative words such as "tomorrow" are refused.
- C-13: Presentation mode removes sensitive data from the page instead of masking it, so each layout closes up as if the data were not there.

### Assumptions
- A-1: Volume ceiling: one company and its owner's team. Screens load whole collections in one request; the exceptions are Activity (the latest 500 entries), workflow runs (the latest 120) and loop runs (the latest 80, 25 per loop page). External reads are capped per call: 100 active Stripe subscriptions, 200 files in the data-room folder, 100 repositories per GitHub owner, 100 messages per Discord channel, 200 visitor locations and 6 documents read in full per research run.
- A-2: The app runs on the owner's machine with the company_os repository cloned at data/company_os (with a remote for sync), `git` on the PATH, and Python with openpyxl as the `python_exe` setting (`python` when unset). The importer reaches the app at 127.0.0.1 on the manifest's port (3110 when none is set) with the app's `.agent-token`.
- A-3: Stripe, Discord, Google Drive, YouTube, X, the authenticated GitHub integration and PostHog are reached only when CraftBot hosts the app and has them connected; a language model answers when CraftBot or the framework bridge is present.
- A-4: Figures show in USD by default and the cash-flow screens can switch to JPY; the exchange rate is kept by hand in the `fx_rates_usd` setting and never fetched.

## Features

### Module: App shell and navigation
- F-SHL-1: The person sees a sidebar headed "CraftOS" and "Command Center" with the places Mission, Strategy, People, Product, Growth, Relationships, Money, Operations, Knowledge, Activity, Workflows and Settings, each with a line icon, and the current place highlighted.
- F-SHL-2: WHEN the manifest's authMode is `none` THE SYSTEM SHALL open the app without sign-in: `GET /xapi/config` answers `none`, the View enters as a guest with the admin role, and every backend route treats the caller as an administrator.
- F-SHL-3: WHEN sign-in applies (any other authMode) THE SYSTEM SHALL show Sign In (email, password) and Create Account (email, username, password twice); the first account becomes admin and later accounts wait on an "Almost in." screen with "Log out" until an admin approves them.
- F-SHL-4: WHEN sign-in applies THE SYSTEM SHALL show only the places the person's role allows (C-6) and return a person who opens any other place to Mission.
- F-SHL-5: The person can collapse the desktop sidebar from 232 px to a 64 px icon rail; it starts collapsed from 768 to 1279 px and expanded from 1280 px, and below 768 px the places move to a bottom bar that scrolls sideways.
- F-SHL-6: The Product entry expands into the list of products; picking one opens Product for it (remembered in this browser), and its "+" opens "New product" (name, optional GitHub repo) for editors.
- F-SHL-7: The current place is kept in the address as `#/<place>`, so a reload or a link returns to it.
- F-SHL-8: The sidebar foot shows the CraftBot bridge status and the connection of Google / Gdrive, Notion, Discord, GitHub and Stripe (re-read every 60 seconds), and the user menu with name, email, role badge and "Sign out".
- F-SHL-9: The person can turn presentation mode on with the eye button on Mission Control; it stops rendering the Money place, the Runway and MRR tiles, the MRR, customers and runway tiles, the "Revenue and cash" section and the Stripe and cash-ledger sources on Metrics / KPIs, the Data room tab, the candidate salary expectation and financial Activity entries, and it is remembered in this browser and kept in step across open tabs.
- F-SHL-10: The app follows the host's light or dark mode and style pack (Default, Modern, Glass, Classic, Velvet, Ink, Acid, Blueprint, Brutalist, Drafting, Clay, Atelier) through the kit's theme bridge, and the system color scheme when standalone.
- F-SHL-11: Saves, moves and failures are acknowledged by toasts at the top right that close after 3 seconds, and deletions ask in the app's own confirmation dialog (exceptions in ### Conventions and overrides).

### Module: Mission Control (mission, announcements, calendar, github-stars)
- F-MSN-1: The person sees "Mission Control" with the update time and today's date, and the page re-reads its data every 30 seconds.
- F-MSN-2: The Runway tile shows months of runway, a 12-month runway chart with a 6-month floor line (warning color under 6 months) and the cash and monthly burn from the cash-flow ledger.
- F-MSN-3: The MRR tile shows the latest Stripe MRR, a 12-month sparkline, the change against last month when last month had MRR, the customer count and ARR.
- F-MSN-4: The GitHub stars tile shows the star count of the `github_stars_repo` repository with a 30-day sparkline once two days are recorded and the last sync time; without the setting it says to set it in Settings.
- F-MSN-5: An editor posts or edits today's announcement inline (one per day, posting again replaces it); with none the card says "Nothing announced today."
- F-MSN-6: The visitor globe plots craftbot.live visitor locations of the last 30 days from PostHog, sized by unique visitors, with a caption of totals and update time and the top 5 locations, refreshed every 5 minutes.
- F-MSN-7: The calendar shows a month grid with today and past days marked and dots for roadmap target dates, compliance due dates and custom events, with previous and next month.
- F-MSN-8: Clicking a date opens a modal listing that day's events by type (Roadmap, Compliance, Custom) with "Add Event", and a custom event can be deleted from the list.
- F-MSN-9: "Add Event" opens "Add Calendar Event" (title, date, description), and the event is stored in `calendar_events` and stays after a reload.
- F-MSN-10: Admins see the Operations todo snapshot above the roadmap: the same board as Operations > Todo list with at most 3 cards per status, open, done and total counts, "+n more in <status>" and "See more" to the full list, and edits and drags persist to the same tasks.
- F-MSN-11: The roadmap card shows the company roadmap's counts for Planned, In Progress, Done and Cut, the in-progress items with quarter and owner, up to 5 planned items and a pointer to Strategy > Roadmap; it is read-only and shows an empty state when there are no items.
- F-MSN-12: The Company OS badge in the header shows the sync state of data/company_os (Synced, n behind, n ahead, Diverged, Uncommitted n, No upstream, Not connected, Unavailable) with branch, commit and remote in its tooltip; clicking it runs the full sync of the repository and reports what was committed, pulled and pushed.

### Module: Company OS repository (company-os, repo)
- F-COS-1: The company_os git repository cloned at data/company_os holds the meetings, notes, SOPs, operating loops, control-center documents and company workbooks the app reads and writes.
- F-COS-2: The status read reports presence, branch, last commit, uncommitted changes, commits ahead and behind, upstream and remote from local git state without a network call.
- F-COS-3: An admin's full sync commits local changes, fetches, rebases onto the remote when behind, pushes when ahead, logs the outcome to Activity and then runs the workbook importer in changed-only mode; a pull conflict aborts the rebase and is reported.
- F-COS-4: The workbook importer mirrors the six CRM workbooks, the cap table, payroll, reimbursements, the financial plan, support cases and the operating-loop frontmatter into their collections, upserting by natural key and deleting rows that disappeared (never in a section where a file failed to parse, never an app-submitted claim), and in changed-only mode it skips sections whose files did not change.
- F-COS-5: The workbook write-back writes CRM and support-case edits into the source workbook first (only cells that differ, new rows with generated IDs, support rows deleted); a workbook locked by Excel refuses the change, fields the workbook lacks are reported as skipped, and the mirror takes only the fields that were written.

### Module: Strategy (objectives, key-results, roadmap)
- F-STR-1: The OKRs tab shows the objectives with a "Quarter pace" bar comparing the share of the quarter elapsed with the average objective completion, labelled "On pace" or "Behind".
- F-STR-2: An editor adds an objective by typing an outcome in the composer ("Add objective"), and it is created for the current quarter (YYYY-Qn) with status active.
- F-STR-3: Each objective card shows period, owner, overall progress, status and one bar segment per key result, and an editor deletes the objective with its key results after confirmation.
- F-STR-4: An editor adds a key result (title, metric unit, start, target) and edits a key result's title, metric and current value; progress is (current - start) / (target - start) as a whole percentage from 0 to 100, and an objective's progress is the mean of its key results.
- F-STR-5: An editor drags a key result's slider to set its current value, saved on release, and the objective's bar follows.
- F-STR-6: The Roadmap tab shows the company roadmap on a canvas: cards with status color, quarter or target date, owner and a linked GitHub number, filtered by All, Planned, In progress, Done or Cut.
- F-STR-7: On a roadmap canvas an editor drags cards (positions saved), drags a card's port onto another card to make it a prerequisite (a cycle is refused), removes a link with its hover handle, renames a card by double-clicking its title, adds a card by double-clicking empty canvas, changes status on the card and deletes the selected card (button, Delete or Backspace) after confirmation.
- F-STR-8: The canvas offers zoom in, zoom out, wheel zoom, panning, Fit and Reset view, and the company roadmap also offers Auto-layout (columns by prerequisite depth).
- F-STR-9: The pencil on a card opens its details (title, description, quarter, target date, status, owner, prerequisites with Remove) with Save and Delete.
- F-STR-10: The Go-to-market tab shows the GTM rollout (12 motions seeded across three phases) on the same canvas, split into work-week columns (WW 14, WW 36 and WW 49 by default) that an editor drags, renames and adds to with "Add work week", saved in app settings.

### Module: People (team, candidates)
- F-PPL-1: The Team tab shows a card per teammate with photo or initials, name, role title, status, current focus and a 28-day Discord activity heatmap with the last-7-days message count.
- F-PPL-2: An admin adds a teammate with "Invite teammate" (name, role title, email, Discord user id, current focus, status Active, On leave or Departed).
- F-PPL-3: Clicking a teammate opens their profile page with "All team", the profile card (photo, name, status, role title, email, Discord id, focus, heatmap) and their free-form page.
- F-PPL-4: An admin, or the user whose account email matches the teammate's, edits the profile (name, role title, Discord id, focus, status, and the email by an admin only) and the free-form page (markdown with pasted or dropped images and files, "Save page"); everyone else reads the page.
- F-PPL-5: The same people upload or remove the teammate's photo (image files only).
- F-PPL-6: An admin removes a teammate after a confirmation naming them.
- F-PPL-7: The Hiring funnel tab shows candidates on a board with Applied, Screen, Interview and Offer columns (stalest first) and Hired and Rejected drop zones beneath; dragging changes the stage, records when it changed and logs hired or rejected moves to Activity.
- F-PPL-8: A funnel strip shows the count per stage and the hired count, and a search box filters candidates by name, role and source.
- F-PPL-9: A candidate card shows initials, name, role, rating stars, the interview date (marked when past), attachments and days in stage (amber from 7, red from 14).
- F-PPL-10: An editor adds or edits a candidate (name, role, email, link, stage, interview date, next action, salary expectation, source, notes, rejection reason when rejected, a 1 to 5 star rating, attachments) and deletes one after confirmation.
- F-PPL-11: The Hired and Rejected lists show the closed candidates, each with a control that moves it back into the pipeline at Screen.

### Module: Product (products, roadmap, github, cycles, cycle-items, sprint, experiments, attachments)
- F-PRD-1: The Product page is titled "Product · <name>" for the product picked in the sidebar, with the tabs Dashboard, Roadmap, GitHub board, Development Cycle, Sprint and Ideas, all scoped to that product.
- F-PRD-2: With a bound repository the Dashboard shows tiles for Stars, Forks, Open issues and Open PRs (each opens GitHub), up to 8 open pull requests and 8 open issues with "View all", and the README with repository-relative images and links.
- F-PRD-3: An editor binds a GitHub repository (owner/repo or a full URL) when none is bound, and "Edit product" renames the product, edits its description, rebinds or unbinds the repository and deletes the product (refused while it has sprint items or experiments).
- F-PRD-4: WHEN GitHub cannot be read THE SYSTEM SHALL say why on the Dashboard and GitHub board (the GitHub integration is unavailable, the repository returned 404, or another GitHub error) and keep any data already shown.
- F-PRD-5: The Roadmap tab shows the product's features on the roadmap canvas with work-week dividers saved on the product and "Add work week", and a feature can be tied to an open GitHub issue or pull request, shown as #n on its card.
- F-PRD-6: The GitHub board mirrors the repository: unassigned open issues in Backlog, assigned ones in In progress, open pull requests in In review and up to 12 closed issues and 8 closed pull requests in Done; dragging an issue into Done closes it on GitHub and out of Done reopens it, pull requests do not move, and cards open GitHub.
- F-PRD-7: The Development Cycle tab lists active and released cycles with version, status, person in charge, due date (overdue marked) and release-checklist progress, and "Start development cycle" takes the version (suggested from the last cycle), due date, person in charge and notes and creates the fixed 15-step release checklist.
- F-PRD-8: A cycle page shows the person in charge, due, start and release dates, item and checklist progress, and the items in High, Medium, Low and On hold sections, each with a quick add (title, kind feature, ticket or bug).
- F-PRD-9: An editor drags an item by its grip, with the pointer or the keyboard, to reorder it within its priority or move it to another priority, and the order and priority are saved.
- F-PRD-10: An item's status button cycles To do, In progress, Review and Done (Review is its own status, listed first among the status choices), and its assignee is picked inline from the members.
- F-PRD-11: Clicking an item opens a full cycle item page with "Back to cycle": title, status, kind, priority, assignee and a large notes editor that grows with its content (images and files pasted inline), with Save and Delete after confirmation.
- F-PRD-12: The release checklist's 15 steps are ticked one by one; "Mark released" (confirming when steps remain) records the release time, "Start next cycle" follows, and the cycle is edited or deleted with its items after confirmation.
- F-PRD-13: The Sprint tab shows a board Backlog, Doing (limit 5), Review (limit 3) and Done with over-limit warnings, sprint progress in points and items, a velocity sparkline of done points for the last 6 sprint labels, search, an owner filter, and add, edit and delete (title, description, status, owner, sprint label, estimate in points, attachments).
- F-PRD-14: The Ideas tab shows ideas on a board Idea, Exploring, Validated and Dropped, with add, edit and delete (name, pitch, success metric, status, owner, outcome, decided at, attachments).

### Module: Growth (content, research, sns)
- F-GRW-1: The Pipeline tab shows content on a board Idea, Brief, Draft, Review, Scheduled and Published; dragging moves a piece, and moving one to Scheduled without a publish date opens its editor asking for the date.
- F-GRW-2: A content card shows its channel, owner, publish date, "refresh due" for pieces published 90 or more days ago, a marker for agent-captured pieces, its derivative count and its X engagement (impressions, likes, replies, reposts).
- F-GRW-3: "Top performers" lists up to 3 published pieces ranked by engagement, each with a Repurpose shortcut.
- F-GRW-4: An editor adds or edits a piece (title, channel Blog, X / Twitter, LinkedIn, YouTube, Newsletter or Other, stage, publish date, owner, draft body, summary, URL) and deletes it after confirmation.
- F-GRW-5: An operator repurposes a piece into chosen channels (X, LinkedIn, Newsletter, Blog, YouTube, other than its own), creating one draft per channel written by the language model from the body and linked to the source piece.
- F-GRW-6: The Calendar tab shows content on a month grid (solid pill with a publish date, dashed pill on the creation day when undated) colored by channel with a channel filter; a day opens its pieces with "Add on this day", and a pill opens the piece.
- F-GRW-7: The Research tab shows a card per research topic with its latest run's status, the running stage, summary, week-over-week momentum and source counts, with "Add topic" (name, search keywords, what to look for) and, for an operator with more than one topic, "Run all" for the idle ones.
- F-GRW-8: An operator runs a topic: the pipeline plans queries for the topic's domain, sweeps public sources over 28 days, reads up to 6 top documents, compares this week with the three weeks before and with the previous run, and writes a report and a two-sentence summary (a structured digest and its first line without a model); one run at a time per topic, and creating a topic starts its first run for an operator.
- F-GRW-9: A topic's detail shows its runs and the full report, "Send to content pipeline" turns a finished report into an Idea card carrying the report as its draft (title, channel), and a topic is edited or deleted with its reports after confirmation.
- F-GRW-10: The SNS tab shows total audience, accounts tracked and the last auto-sync, and a card per account (Facebook, LinkedIn, YouTube, X, Discord, TikTok) with logo, handle, profile link, followers with the change this week and a trend, posts or videos, YouTube total views, Discord online now, the latest post, the metric source and any sync error.
- F-GRW-11: "Sync now" refreshes the metrics that sync automatically (Discord members and online count, YouTube subscribers, videos, views and latest upload, LinkedIn followers), as the scheduler does every 6 hours, and warns which platforms failed.
- F-GRW-12: An editor edits an account's handle, profile link, notes and the hand-entered metrics (followers, posts, last post date, title and link) for fields that do not sync, saved with the time they were entered.

### Module: Relationships (crm)
- F-CRM-1: The Relationships page opens with the "Relationship engine" panel for the CRM follow-up operating loop: Relationships, Live conversations, Overdue actions and Due in 7 days, a funnel card per track (Investors, Product leads, Developers, Creators, Strategic, Services) with its stage mix, and "View loop" for the loop document.
- F-CRM-2: "Sync repo" runs the company_os full sync, and "Re-import workbooks" re-runs the importer and reports the counts per section.
- F-CRM-3: Each track tab (also opened from its funnel card) shows a table with ID, Name, Organization, Market, Priority, Status, Next action, Due, Outcome and Owner, status filter pills with counts, a search by name, organization and next action, and the source workbook.
- F-CRM-4: A row opens the relationship: why it fits, the research fields (role, qualification, evidence and reach scores, outreach channel, warm path, source links, verified and next review dates, extra workbook columns) and the editable live state (status, priority, do not contact, next action and date, last contact, outcome, owner, email for Creators or contact path, notes) with "Save to workbook".
- F-CRM-5: "Add relationship" appends a row to the track's workbook with a generated ID and the source stamped as added via the app (name, organization, role, market, status, priority, owner, contact path, email for Creators, source URL, why it fits, next action and date, notes); a duplicate of an existing record is refused unless "Add anyway" is ticked.
- F-CRM-6: WHEN a relationship is saved or added THE SYSTEM SHALL write the workbook first and refuse the change while the workbook is open in Excel, report fields the workbook lacks as skipped, and say "No changes to save" when nothing differed.

### Module: Money (cashflow, revenue, captable, payroll, reimbursements, plan, investor-updates)
- F-MNY-1: The Overview tab shows tiles for Cash, Avg burn / mo, Runway (warning under 6 and error under 3 months), MRR with customers and ARR, a runway projection extending the cash line at average burn (up to 24 months) and an MRR chart.
- F-MNY-2: The Cash flow tab shows Cash on hand, Income MTD, Expense MTD, Net MTD and Runway, a 12-month income and expense chart with the cash line and this month's expense mix, and a USD / JPY toggle that switches every figure.
- F-MNY-3: An editor logs income or an expense from the quick-add row (amount, description, category, date) in the selected currency.
- F-MNY-4: The ledger lists entries by day with an All, Income or Expense filter and counts, and an entry opens for editing (kind, amount in USD, date, description, category) or deletion after confirmation.
- F-MNY-5: The Revenue (Stripe) tab shows MRR with month-over-month change, ARR and customers, an MRR chart over the stored months and a customer-count trend, read-only and filled by the Stripe sync.
- F-MNY-6: The Stripe sync computes MRR from active subscriptions only, per currency (zero- and three-decimal currencies handled), net of permanent coupons, converted to USD (C-2), with ARR as 12 times MRR, into the current month's snapshot.
- F-MNY-7: The Cap table tab shows the holders (holder, category, common, total fully diluted, % fully diluted) with totals, a donut of fully diluted shares and the financing model inputs and outputs, read-only from money/corporate/cap-table.xlsx.
- F-MNY-8: The Payroll tab shows the parsed payslips (period, employee, base, gross, deductions, net pay, file) with the net paid across periods, read-only from money/payroll.
- F-MNY-9: The Reimbursements tab lets a person submit a claim (purpose, amount, JPY or USD, expense date, department, notes, up to 5 receipts, confirming when there is none), numbered APP-RB-0001 onward.
- F-MNY-10: An admin approves or rejects an undecided claim from "Awaiting decision" or the claim panel with an optional note, and approval records the expense in Cash flow (C-9).
- F-MNY-11: The claims table shows ID, submitted, employee, purpose, total, receipts, status, cash flow link and source; a claim panel shows its line items and receipts, and an admin deletes an app claim with its cash-flow entry after confirmation.
- F-MNY-12: The Financial planning tab shows the target-case forecast (JPY) as charts, the monthly table (MRR in USD, revenue, OpEx, operating P/L, VC in, net cash flow, end cash) and the assumptions, read-only.
- F-MNY-13: The Investor updates tab shows monthly updates on a timeline with new, edit and delete (period YYYY-MM, title, status Draft or Sent, draft markdown, highlights, asks).

### Module: Operations (todo, compliance, dataroom, support)
- F-OPS-1: The Todo list tab shows company-operations tasks on a board Todo, Doing, Review and Done with a progress strip, search, an owner filter and "Add task".
- F-OPS-2: A task card shows title, priority, owner initials, due date (overdue marked) and attachments; clicking or Enter opens it, and dragging anywhere on the card (or Space and arrow keys) moves it between statuses or reorders it, with the order saved.
- F-OPS-3: The task editor holds title, description, status, priority (High, Medium, Low), owner, due date and attachments, and deletes the task after confirmation.
- F-OPS-4: WHEN loading the tasks fails THE SYSTEM SHALL show the error with Retry, and WHEN a move fails it SHALL reload the board from the stored tasks and say why ("Move failed. Please retry." when the server gives no reason).
- F-OPS-5: The Compliance tab shows an overall completion ring and one ring per category, items by category toggled done or todo by clicking their circle, a quick add (item, category, due) and an editor (name, category, status Todo, In progress, Done, Blocked or N/A, owner, due date, notes) with delete after confirmation.
- F-OPS-6: The Data room (Gdrive) tab lists the files of the configured Google Drive folder (name, type, modified date, size), each opening in Drive, and says to set `gdrive_data_room_folder_id` when empty.
- F-OPS-7: The Customer support tab shows tickets from operations/customer-support/cases.xlsx (ID, Product, Reported, Problem, Priority, Status, Owner, Next action, Due) with status filter pills and counts.
- F-OPS-8: "New ticket" and ticket edits (problem, product, account ID, priority P1, P2 or P3, status, owner, next action, due date, resolution) are written into cases.xlsx first, and deleting a ticket removes its row after confirmation.

### Module: Metrics / KPIs (metrics)
- F-MET-1: The Metrics / KPIs tab offers the ranges 30D, 90D, 6M, 1Y and All (90D by default, remembered in this browser) and re-reads every 60 seconds while visible and on window focus.
- F-MET-2: "Refresh" re-runs the Stripe revenue, social accounts, GitHub stars and metrics snapshot jobs now and warns which sources had issues.
- F-MET-3: A source strip shows Stripe, GitHub, PostHog, Social accounts, CRM workbooks and Cash ledger with their state (Synced, Overdue, Syncing, Failed, Waiting for first sync, Last entry) and the error in the tooltip.
- F-MET-4: KPI tiles show MRR, Paying customers, Runway, CraftBot stars, Visitors a day and Social followers with their change and a sparkline.
- F-MET-5: The "Revenue and cash" section charts MRR and paying customers by month, cash at month end and a runway meter against the `runway_alert_months` setting.
- F-MET-6: The Community section charts CraftBot's GitHub stars per day, stars by product repository, social followers over time and followers by platform.
- F-MET-7: The "Website, craftbot.live" section charts visitors per day, top countries, page views per day and top events of the last 30 days.
- F-MET-8: The Pipeline section charts relationships by stage for each CRM track, responses against contacted, and outreach per week.
- F-MET-9: Every chart card can switch to a table and back ("Show as table", "Show as chart").
- F-MET-10: The hourly `metrics_snapshot` job stores one value per metric per day: stars per product repository (one public GitHub listing per owner, with history from star snapshots and the repository's metric-observations.csv), social followers (with history from SNS snapshots), CRM counts per status and in total, and craftbot.live visitors, page views and new visitors from PostHog (90 days on the first run, then the last 7), plus the 30-day top events and countries; it fails only when every part fails.

### Module: Meetings (meetings)
- F-MTG-1: The Meetings tab lists every meeting note in operations/meetings/ grouped by month, newest first, with a search, and re-reads the list every 15 seconds.
- F-MTG-2: The open meeting is its own editor: title, date, timezone (JST by default), participants, purpose, source notes link and the body in the rich editor, saved automatically 1.2 seconds after typing stops or at once with Ctrl or Cmd + S.
- F-MTG-3: An admin starts a new meeting from operations/meetings/_template.md; the file is named `<date>-<title>.md`, renamed when the date or title changes, and written in the repository's meeting record format (property lines and the Discussion and evidence, Decisions, Actions and Open questions and follow-up sections).
- F-MTG-4: An admin deletes a meeting after a confirmation naming its file, and an edit made outside the app appears on the next list read and reloads an open meeting that has no unsaved changes.

### Module: Knowledge (notes, sops, repo, digests, qa)
- F-KNW-1: The Command center tab shows the eight control-center documents (Stage gates, Priorities, Facts & metrics, Open questions, Decision log, Weekly review, Metric inventory, Agent tasks) read-only from the repository, with "Document unavailable" when one cannot be read.
- F-KNW-2: The Notes tab lists the notes in note/ with a snippet and a search, with "New note"; a note opens as a page that is its own rich editor (headings, bold, italic, code, lists, quote, divider, attach, markdown shortcuts, pasted or dropped images and files inline), saved automatically, and deleted after confirmation.
- F-KNW-3: The SOPs tab lists SOPs by category with status (Active, Draft, Archived) and review health (never reviewed, due within 14 days, overdue, reviewed date), filters All, Active, Draft, Archived and Needs review with counts, and a search; "New SOP" starts from operations/sops/_template.md.
- F-KNW-4: An SOP page has a properties bar (category, owner, status, last reviewed, review every n days, 90 by default) with "Mark reviewed today", and the same rich editor with automatic saving.
- F-KNW-5: The Repo tab shows the whole company_os repository as a tree with folders loaded on opening, previews text files (the first 300 KB), images and PDFs, and downloads any file; it never writes, and money/ paths are admin-only.
- F-KNW-6: The Daily digests tab lists digests with a day streak, and an operator generates today's digest from the last 24 hours of activity and the active objectives; a digest is deleted after confirmation.
- F-KNW-7: The Q&A tab lets an operator ask a question (Ctrl or Cmd + Enter) answered from the latest 30 activity entries with citations, and every answer is kept in the list.

### Module: Activity (activity)
- F-ACT-1: The Activity page lists the latest 500 entries newest first, grouped by consecutive actor, with time, kind, summary and status, and re-reads every 20 seconds.
- F-ACT-2: The person filters by status (All, Info, Success, Warning, Error), actor and kind, and clicking an entry's kind filters by it.
- F-ACT-3: Writes that matter record an activity entry (actor, kind, target, summary, status), among them registrations and role changes, candidate hires and rejections, profile updates, CRM additions, support tickets, GitHub issue state, repository syncs, meetings, digests, reimbursements, Stripe syncs, workflow and loop runs.

### Module: Workflows (workflows, workflow-runs)
- F-WFL-1: The Workflows tab shows the workflows grouped by category (Growth, Product, People, Money, Strategy, Knowledge, General) with description, last run and a dot strip of recent runs, a "Most used" strip of quick runs, and re-reads every 15 seconds.
- F-WFL-2: An operator runs an enabled workflow with "Run"; the seven built-in workflows (Daily digest, Standup rollup, Weekly review prep, Research sweep, Content ideas from research, Hiring digest, Repo health report) run at once in the app, and each run records pending, running, then success or error with its markdown result.
- F-WFL-3: Clicking a run opens its result rendered as markdown with who ran it and when.
- F-WFL-4: WHEN a run's input carries `post_to_discord` THE SYSTEM SHALL also post the Daily digest, Standup rollup or Hiring digest to the channel in `discord_default_channel_id`.

### Module: Operating loops (loops, loop-runs)
- F-LOP-1: The Loops tab shows a card per operating loop from operations/operating-loops/*.md with number, name, agent, activation, cadence, a step strip by kind, last run and next due, with "Start" for operators on an active loop that has no run in progress, and re-reads every 20 seconds.
- F-LOP-2: A loop page shows its steps as a graph of cards colored by kind (read, analyze, draft, gate, write, report), arranged by dragging and saved, with each step's state in the current run and the running step pulsing.
- F-LOP-3: "Start loop" starts a run; while it runs the open page advances it one step every 3.5 seconds, and the scheduler advances unattended runs every minute.
- F-LOP-4: A gate step parks the run as waiting for approval with the drafted proposals; the person approves or rejects each and the run resumes, the write step applies only approved proposals (CRM write-back, appends to the loop's declared state files), and a finished run appends a Run Log line to the loop's file.
- F-LOP-5: The loop page offers "Cancel run", the run history with each run's report, and "Source md" for the loop's body.
- F-LOP-6: An admin adds a loop or edits its spec (name, goal, agent, activation and condition, cadence rows, state files, steps with kind and owner, instruction), saved by writing the Markdown file and importing it again.
- F-LOP-7: "Sync from repo" (operators) re-runs the workbook importer, loop files included, and the scheduler starts a run for each active loop whose cadence is due, then sets its next due time.

### Module: Settings (settings, sync-jobs, integrations)
- F-SET-1: The App settings tab shows the known settings with their descriptions (discord_guild_id, discord_default_channel_id, gdrive_data_room_folder_id, github_stars_repo, research_refresh_days, llm_cost_alert_threshold_usd, runway_alert_months), each saved on its own with a saved flash, and every other stored setting editable below.
- F-SET-2: The Sync jobs tab lists each job with its description, interval, last run, last status and error, and an admin changes its interval in minutes and turns it on or off.
- F-SET-3: The Integrations tab shows the bridge status and each CraftBot integration's connection, live from the bridge or else from the cached status.
- F-SET-4: The Users & roles tab approves pending join requests with a role or rejects them, lists users with username, email, role (changeable) and active state, and deactivates a user, never the last admin.

### Module: Scheduler and sync jobs (sync-jobs, github-stars)
- F-SYN-1: A cron each minute runs every enabled sync job whose interval has passed, never two copies of one job at once, and records the last run time, status and error of each.
- F-SYN-2: The seeded jobs and intervals are integration_status 5 min, stripe_revenue 60, discord_pulse 15, gdrive_data_room 60, github_stars 60, content_performance 60, research_refresh 60, company_workbooks 2, loops_advance 1, loops_due 5, sns_sync 360 and metrics_snapshot 60.
- F-SYN-3: WHEN the app starts THE SYSTEM SHALL clear every job's last run time (and reset a job left running) so all jobs run on the next tick, and clear the cached visitor map.
- F-SYN-4: discord_pulse reads the latest 100 messages of each text and announcement channel of the configured guild and stores each teammate's 7-day message count, last seen time and 28 daily counts by Discord id.
- F-SYN-5: content_performance reads likes, replies, reposts (quotes included) and impressions for published content with an X post URL, in batches of 100.
- F-SYN-6: github_stars stores a star snapshot of the `github_stars_repo` repository (else the first product's repository) read from the public GitHub API and drops snapshots older than 90 days, and `github-stars.sync` runs it on demand.
- F-SYN-7: research_refresh re-runs up to 3 research topics whose last run is older than `research_refresh_days` (7 by default, 0 turns it off).
- F-SYN-8: gdrive_data_room replaces the data-room mirror with the folder's current listing, and integration_status caches each CraftBot integration's connection.

### Agent (via A2App)
- F-AGT-1: The agent can perform every declared operation: the 212 operations in ## Operations Design (89 read-only, 37 destructive) across the 54 modules of manifest.json.
- F-AGT-2: WHEN the agent calls a destructive operation THE SYSTEM SHALL answer `approval_required` until the person approved that call.
- F-AGT-3: WHEN the agent's parameters are wrong THE SYSTEM SHALL refuse the call naming the fix (unknown or missing parameter, not a number or boolean, not an allowed value, not YYYY-MM-DD, YYYY-MM or YYYY-Qn) with the operation's usage line.
- F-AGT-4: The agent passes long text and files by absolute local path: `content_file`, `body_file`, `page_file`, `input_file`, `output_file` and `spec_file` read a UTF-8 file of up to 2 MB, and `uploads.add --path`, `attachments.add --path`, `team.update --avatar_path` and `reimbursements.submit --receipt_paths` upload local files under the rules of C-10.
- F-AGT-5: The agent manages the records that have no screen: priorities, diagram references, account snapshots, LLM cost entries, invoices, announcements (list and delete), objective edits, workflow definitions, settings deletion and Q&A deletion.
- F-AGT-6: The agent runs syncs on demand: `revenue.sync` and `dataroom.sync` (which have no button on the screens), and `sns.sync`, `github-stars.sync`, `metrics.refresh` and `crm.import`.
- F-AGT-7: The agent completes a pending workflow run with `workflow-runs.update` (status, result markdown, error, output), and a workflow without a built-in handler stays pending for it.
- F-AGT-8: The agent reads and writes the company_os documents through operations (meetings, notes and SOPs with `append`, repository listing and file reads) and edits CRM rows and support tickets through the same workbook write-back as the screens.
- F-AGT-9: The agent runs `company-os.sync` (a push to GitHub) and decides loop gates with `loop-runs.approve` only on the user's explicit request.
- F-AGT-10: events.json declares no events, so the app asks the agent for no work through A2App tasks; the agent works only when asked.

## Non-Functional Requirements
- N-1: Background work runs from one PocketBase cron each minute (`craftosScheduler` in `crons.pb.js`) over the `sync_jobs` rows (F-SYN-1), and a weekly cron vacuums PocketBase's auxiliary log database on Saturdays at 19:30 UTC.
- N-2: Screens re-read their data on a timer: Mission Control every 30 s, the visitor globe every 5 min, the sidebar integration status every 60 s, Metrics / KPIs every 60 s while visible and on focus, Activity every 20 s, Workflows every 15 s, Loops every 20 s (a loop page every 12 s), Meetings every 15 s, Research every 4 s while a run is in flight, and the Todo list on window focus.
- N-3: GitHub reads for the Product pages are stored per URL in `github_cache` and served without a call for 10 minutes; a failed or rate-limited read serves the stored copy, and while GitHub's public budget is spent (`github_rate_reset`) no public call is made. The browser keeps a product's overview for 3 minutes and its issues and pull requests for 90 seconds.
- N-4: The visitor map is cached for 15 minutes in the `visitor_map_cache` setting, and a failed refresh serves the last good copy marked as last known.
- N-5: `metric_points` keeps one value per metric per day and is never pruned; `repo_star_snapshots` keeps 90 days.
- N-6: Request limits per client per minute, set at boot: `/api/ops/` 300, `/api/collections/` 1,200, `*:auth` 30, `/api/_console` 120 and `/api/_coverage` 600; the importer retries a refused (429) write every 5 seconds up to 12 times.
- N-7: Every outbound HTTP call from the hooks has a timeout: 20 s for GitHub, the Discord invite API, LinkedIn and README reads, 12 s for research sources, 30 s for the bridge's integration list and 120 s for bridge model, action and integration calls (300 s for the framework bridge's model).
- N-8: Every place works at phone width: below 768 px the sidebar becomes a bottom bar, dialogs become bottom sheets, grids collapse to one column and wide tables scroll inside their card.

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
- **Human (browser):** one View served by PocketBase at the app's own origin, with the places at `#/mission`, `#/strategy`, `#/people`, `#/product`, `#/growth`, `#/relationships`, `#/money`, `#/operations`, `#/knowledge`, `#/activity`, `#/workflows` and `#/settings` (a place's tabs are not in the address). The screens call the app's own `/xapi/*` routes, and the Mission calendar reads and writes through PocketBase's records API. File input: card attachments, receipts, profile photos and images or files pasted into notes, through `POST /xapi/upload`. File output: any company_os file through Knowledge > Repo "Download".
- **Agent (A2App):** the modules and collections in AGENT_APP.md § Modules; operations exactly as declared in ## Operations Design. No other machine interface is offered to agents; the app's own screens call their own routes.
- **Host bridge (`pb/pb_hooks/_craftbot_bridge.js`, wrapped by `lib_integrations.js`):** `callLLM`, answered by CraftBot or by the framework bridge, writes repurposed drafts, the research plan, analysis, report and summary, daily digests, Q&A answers, the Daily digest, Standup rollup, Weekly review prep and Content ideas workflows, and the analyze, draft and report steps of operating loops. `callAction('run_posthog_query')` reads PostHog for the Mission visitor globe (`lib_visitors.js`) and the website part of the metrics snapshot (`lib_metrics.js`). `callIntegration` reaches Stripe for the MRR sync (`lib_scheduler.js`, `lib_routes_money_ext.js`, MRR math in `lib_revenue.js`), Discord for the team activity pulse and workflow posts, Google Drive for the data room, YouTube for the SNS sync, X for content engagement, and GitHub for authenticated reads when it is connected, closing and reopening issues and the Repo health workflow. `lib_integrations.available()` asks the bridge which integrations are connected. `callAction` and `callIntegration` exist only when CraftBot hosts the app (`CRAFTBOT_BRIDGE_URL` and `CRAFTBOT_BRIDGE_TOKEN`); the research pipeline, the Content ideas and Repo health workflows and the repurpose result also check for CraftBot's bridge (`lib_integrations.isAvailable`) before relying on it.
- **When the host bridge is absent:** the Product Dashboard and GitHub board answer "unavailable" (`bridge_unavailable`) and say to connect GitHub in CraftBot; closing or reopening an issue is refused with 503 "Integration bridge unavailable"; the sidebar and Settings > Integrations show the bridge as down and "No integrations reported"; the integration_status, stripe_revenue, discord_pulse, gdrive_data_room and content_performance jobs record `skipped:bridge_unavailable`; `dataroom.sync` answers `skipped` with reason `bridge_unavailable`; `revenue.sync` returns the stored month unchanged; the YouTube account shows "CraftBot bridge unavailable" as its sync error; Metrics / KPIs marks PostHog as Failed with the error; the visitor globe shows no locations (or the last known ones, marked as such); the Content ideas and Repo health workflows say the bridge is offline and Discord posts report not posted. Language-model features fall back to fixed text: a plain digest of the activity list, the recent context as the Q&A answer, "[Draft me: adapt for <channel>]" drafts, a default query plan with a structured digest of the gathered signals for research, and no loop drafts ("never fabricated").
- **Public APIs called directly (no host needed):** the GitHub REST API without a token (`api.github.com`) for the github_stars job (`/repos/<repo>`), the metrics snapshot's listing per owner (`/users/<owner>/repos`) and the Product pages' reads when the GitHub integration is not connected (`lib_github.js`); `raw.githubusercontent.com` for README files, at most every 6 hours; the Discord invite API (`discord.com/api/v10/invites/<code>`) for member and online counts; the LinkedIn company page stored on the account for its follower count; and the research sources Hacker News (`hn.algolia.com`), Reddit (`www.reddit.com`), Google News RSS (`news.google.com`), arXiv (`export.arxiv.org`), Hugging Face (`huggingface.co`) and Wikipedia (`en.wikipedia.org` search and `wikimedia.org` page views).
- **Local programs:** `git` in data/company_os (status, fetch, add, commit, rebase, push) through `lib_company_os.js`, and Python with `scripts/import_company_data.py` and `scripts/writeback_company_data.py` through `lib_company_docs.js`, using the interpreter in the `python_exe` setting.
- **Third-party services (backend only):** `api.github.com`, `api.stripe.com` (through the bridge), `api.twitter.com` (through the bridge), `discord.com`, `www.googleapis.com` (Drive and YouTube, through the bridge), PostHog (through the bridge's `run_posthog_query` action), `raw.githubusercontent.com`, the LinkedIn company page, `hn.algolia.com`, `www.reddit.com`, `news.google.com`, `export.arxiv.org`, `huggingface.co`, `en.wikipedia.org` and `wikimedia.org`. `github.com`, `drive.google.com`, `news.ycombinator.com` and `www.youtube.com` appear only in links and embed addresses the app builds.

## Out of Scope
- Sending money or charging customers: Stripe is only read (active subscriptions).
- Editing the cap table, payroll, the financial plan or repository reimbursement claims: they are read-only mirrors of their workbooks and files, and no formula model or formatted document is ever written.
- Writing any workbook other than the six CRM workbooks and operations/customer-support/cases.xlsx.
- Syncing the company_os repository on a timer, and resolving pull conflicts in the app (they are left for manual resolution in data/company_os).
- Posting content to social platforms; the pipeline tracks content, and the only outbound posts are the optional Discord posts of three workflows.
- Automatic metrics for X, Facebook and TikTok, and posts counts for LinkedIn (entered by hand).
- Reading or writing Notion data (the sidebar only shows the Notion connection state).
- Merging or closing pull requests and assigning issues from the GitHub board (done on GitHub), and creating or editing GitHub issues.
- A screen for priorities, diagram references, account snapshots, LLM cost entries or invoices, for editing an objective's title, period, owner or status, for creating, editing or deleting workflows, or for syncing Stripe revenue or the data room on demand (agent operations and the scheduler cover them).
- Resource memberships and invite codes (`/xapi/auth/members`, `/xapi/auth/invites`): the routes exist, no screen uses them.
- Asking the AI agent for work through A2App tasks (events.json declares none).
- Pagination of lists, undo of deletions, and version history inside the app (the company_os git history holds file history).
- Email or push notifications.
- Fetching exchange rates (the rate is a setting).
- More than one company.
- Audited financial statements (the forecast is a planning model).

## Quality of Life
- The picked product, the Metrics / KPIs range and presentation mode are remembered in the browser.
- Product Dashboard, GitHub board, Sprint, Product roadmap and Development Cycle paint their last data at once from the browser while they reload.
- Ctrl or Cmd + S saves in the meeting and page editors, Enter submits quick-add fields, and Ctrl or Cmd + Enter asks in Q&A.
- A new development cycle's version is suggested from the last cycle, and a new calendar event starts on the clicked date.
- Moving content to Scheduled without a publish date opens its editor to pick one.
- The daily digests tab counts the current day streak.

PART B — TECHNICAL SPECIFICATION.

## System Overview
PocketBase 0.39 (JS hooks, migrations) + React 19 / Vite / Tailwind 4 View in `frontend/` built into `pb/pb_public/`, on the `blueprint-pocketbase-kit` toolkit. The View's own API is `/xapi/*`: generic CRUD for 37 resource bases declared in `crud_cfg.js` and run by `lib_crud.handle` (role per verb, list filters, upserts by key, delete guards, cascades), and the feature routes registered in `auth.pb.js`, `company_docs.pb.js`, `crm_write.pb.js`, `research.pb.js`, `metrics.pb.js`, `uploads.pb.js`, `observe.pb.js`, `ops.pb.js` and the `*_ext.pb.js` files, mostly one-line handlers that require a `lib_routes_*.js` function (`auth.pb.js`, `observe.pb.js`, `uploads.pb.js` and the `/xapi/config` route keep short handlers inline). The 212 declared operations have literal `/api/ops/<group>/<verb>` routes in `ops.pb.js` that run `lib_agent_ops.run`, which types the parameters against operations.json and calls the same handler the screens use; the generated `a2app_routes.pb.js` serves them to agents as `POST /api/ops/<name>` through the framework adapter. Domain logic lives in `lib_cashflow.js`, `lib_revenue.js`, `lib_metrics.js`, `lib_visitors.js`, `lib_github.js`, `lib_sns.js`, `lib_research.js`, `lib_workflows.js`, `lib_loops.js`, `lib_company_docs.js`, `lib_company_os.js`, `lib_scheduler.js`, `lib_uploads.js`, `lib_integrations.js`, `lib_auth.js` and `lib_util.js`; background jobs are in `crons.pb.js`. The schema is 23 migrations (`1700000100_init_craftos.js` to `1700000419_github_cache.js`).

Modules → navigation map:

| Modules (manifest) | Where a person meets them | Route |
| --- | --- | --- |
| `mission`, `announcements`, `calendar`, `company-os`, `github-stars` | Mission Control: tiles, today's announcement, visitor globe, calendar, Company OS badge | `#/mission` |
| `objectives`, `key-results`, `roadmap` | Strategy: OKRs, Roadmap, Go-to-market | `#/strategy` |
| `team`, `candidates` | People: Team and a teammate's page, Hiring funnel | `#/people` |
| `products`, `roadmap`, `github`, `cycles`, `cycle-items`, `sprint`, `experiments`, `attachments`, `uploads` | Product: Dashboard, Roadmap, GitHub board, Development Cycle, Sprint, Ideas; the sidebar's product list | `#/product` |
| `content`, `research`, `sns` | Growth: Pipeline, Calendar, Research, SNS | `#/growth` |
| `crm` | Relationships: engine panel and one tab per track | `#/relationships` |
| `cashflow`, `revenue`, `captable`, `payroll`, `reimbursements`, `plan`, `investor-updates` | Money: Overview, Cash flow, Revenue (Stripe), Cap table, Payroll, Reimbursements, Financial planning, Investor updates | `#/money` |
| `todo`, `compliance`, `dataroom`, `metrics`, `support`, `meetings` | Operations: Todo list (also on Mission Control), Compliance, Data room (Gdrive), Metrics / KPIs, Customer support, Meetings | `#/operations` |
| `notes`, `sops`, `repo`, `digests`, `qa` | Knowledge: Command center, Notes, SOPs, Repo, Daily digests, Q&A | `#/knowledge` |
| `activity` | Activity | `#/activity` |
| `workflows`, `workflow-runs`, `loops`, `loop-runs` | Workflows: Workflows, Loops | `#/workflows` |
| `settings`, `sync-jobs`, `integrations` | Settings: App settings, Sync jobs, Integrations, Users & roles; the sidebar's integration status | `#/settings` |
| `priorities`, `diagrams`, `accounts`, `llm-costs`, `invoices`, `records` | No screen of their own: agent operations and stored records | none |

Sidebar order: Mission, Strategy, People, Product (with the product list), Growth, Relationships, Money, Operations, Knowledge, Activity, Workflows, Settings, then the integration status and the user menu. Below 768 px the same places sit in a bottom bar.

## UI Design
- **Design system:** the app's own tokens in `frontend/src/app/styles/global.css` on `html:root` (so they out-rank the host's injected variables): primary CraftBot orange `--color-primary` #FF4F18 with hover and tints, semantic success, warning, error and info colors with light tints, a gray scale, and surfaces `--bg-primary/secondary/tertiary`, `--text-primary/secondary/muted` and `--border-primary/secondary` in a dark default set and a light set under `[data-theme="light"]`; type Inter (`--font-sans`) and JetBrains Mono (`--font-mono`) at 12, 13, 14, 16, 18 and 20 px with 22 px page titles; a 4 px spacing scale (`--space-1` to `--space-12`); radius 0 everywhere, with `--radius-full` only for dots, avatars and switches; three shadows; transitions of 120, 180 and 280 ms on two easing curves; control heights 28, 34 and 40 px; a z-index scale. `styles/themes.css` (system-managed) holds the eleven style packs, which override tokens only. The agent-app UI kit 0.6.0 is vendored in `frontend/src/kit` (shell, theme bridge, PocketBase client). The app's widgets are written once in `components/ui/index.tsx` (Button primary, secondary, danger and ghost; Input; Textarea; Select; Checkbox; Toggle; Card; Alert; Badge; Modal; Table; EmptyState; Tabs), `components/common/` (PageHeader, DomainTabs, SlidePanel, FilterPills, Tile, StatusBadge, OwnerSelect, Attachments, Markdown, RichEditor, NotesEditor, MasterDetail, confirm), `charts/` and `components/metrics/charts.tsx`, and `components/viz/` (NodeGraph, DnDBoard, OpsTaskBoard, CalendarMonth, MissionCalendar, Globe, VisitorGlobe, WorkflowLoop, VerticalTimeline). Icons are the Feather set from react-icons, with FontAwesome 6 brand marks for the six social platforms and one Material drag handle.
- **Layout:** a sidebar of three floating, square-cornered blocks (brand with the collapse button, navigation, integration status with the user menu), 232 px wide or a 64 px rail, inset 16 px from the window, beside the page; the page body is at most 1320 px wide with 20 px padding (12 px on phones, plus 80 px at the bottom for the bar). Each place opens with a 22 px title and its tab strip; each tab opens with PageHeader (title, subtitle, actions on the right, wrapping on narrow screens). Content sits in square cards; forms and record details open in SlidePanel, a centered dialog (520 px by default, at most 92% of the width and 85% of the height) that becomes a bottom sheet on phones; confirmations use a small Modal. Boards lay their columns out as an auto-fitting grid, and tables scroll sideways inside their card.
- **Loading and sign-in screens:** primary object: the person's access · primary action: none under `authMode: none` (the app opens at once after "Loading CraftOS Command Center…"); otherwise "Sign In" or "Create Account" · states: wrong credentials and server messages under the form; "Almost in." for a pending account with "Log out" · narrow: one column.
- **Mission Control screen:** primary object: the company's state today · primary action: post today's announcement · parts: Runway, MRR and GitHub stars tiles, Today's announcement, visitor globe beside the calendar, Operations todo snapshot, Roadmap · states: "Loading Mission Control…"; "Nothing announced today."; the stars tile's hint to set `github_stars_repo`; "Collecting history" before a star trend exists; the globe's caption while loading, when unavailable, with no location data, or showing last known; "No events on this day."; the roadmap card's empty message; the Company OS badge states (F-MSN-12) · narrow: tiles and the globe and calendar row collapse to one column; the day and add-event dialogs narrow to 92% and 90% of the screen.
- **Strategy > OKRs screen:** primary object: the quarter's objectives · primary action: "Add objective" · states: "Loading objectives…"; "No objectives yet" ("Add the first outcome you want to ship this quarter."); an objective with no key results says to add one · narrow: cards stack; key result rows keep their slider.
- **Strategy > Roadmap and Go-to-market screens:** primary object: the roadmap canvas · primary action: double-click empty canvas (or the canvas's add button) to add a milestone or GTM motion; "Add work week" on Go-to-market · states: "Loading roadmap…"; read-only canvas for roles that cannot edit; "That would create a cycle" · narrow: the canvas keeps its height and pans and zooms inside its frame.
- **People > Team and teammate screens:** primary object: the team roster, then one teammate · primary action: "Invite teammate" (admin), then "Edit profile" and "Save page" · states: "Loading team…"; "No team members yet"; "This page is empty."; a lock note naming who can edit · narrow: the card grid becomes one column and the profile card wraps.
- **People > Hiring funnel screen:** primary object: the candidate pipeline · primary action: "Add new candidate" · states: empty columns, the Hired and Rejected zones, days-in-stage colors · narrow: board columns wrap into fewer per row.
- **Product > Dashboard screen:** primary object: one product and its repository · primary action: bind the repository, then "Open on GitHub" and "Edit product" · states: "No product selected" (create one with "+" in the sidebar); "No repository bound"; the GitHub unavailable messages (F-PRD-4); "No open pull requests."; "No open issues." · narrow: tiles and lists collapse to one column; the README scrolls inside its card.
- **Product > Roadmap screen:** primary object: the product's features by work week · primary action: add a feature on the canvas, "Add work week" · states: as Strategy > Roadmap; "No open issues/PRs found" hint when nothing can be linked.
- **Product > GitHub board screen:** primary object: the repository's issues and pull requests · primary action: drag an issue into or out of Done · states: "No repository bound"; the GitHub unavailable messages; info toasts when a pull request or an assignment change cannot be made here · narrow: columns wrap.
- **Product > Development Cycle screen:** primary object: the product's cycles, then one cycle, then one item · primary action: "Start development cycle", then "Mark released" or "Start next cycle", then "Save" on the item page · states: "Select a product in the sidebar"; "Loading cycles…"; "No development cycles yet"; "Nothing here yet." in an empty priority, "Drop here to make it <priority> priority" while dragging; overdue and released chips · narrow: sections stay full width; quick-add rows keep title, kind and Add on one line.
- **Product > Sprint and Ideas screens:** primary object: the sprint board, the ideas board · primary action: "Add item", "Add idea" · states: velocity hint "Completes appear once items are done"; WIP counts turn to warnings over the limit · narrow: columns wrap.
- **Growth > Pipeline and Calendar screens:** primary object: content pieces by stage, then by date · primary action: "Add content", "Add on this day" · states: "Loading…"; the Top performers card only when engagement exists; the repurpose control explains that operators run it · narrow: board columns wrap; the month grid keeps seven columns.
- **Growth > Research screen:** primary object: research topics and their reports · primary action: "Add topic", run a topic, "Run all" · states: "No research pipelines yet" with what a topic is; running stages ("Planning queries…" to "Writing report…"); failed runs show their error; operator-only controls explain why they are off · narrow: cards stack.
- **Growth > SNS screen:** primary object: the six social accounts · primary action: "Sync now" · states: "Loading accounts…"; "Not recorded" for a metric never entered; the sync error per account · narrow: account cards stack.
- **Relationships screen:** primary object: the CRM tracks and their rows · primary action: "Add relationship", "Save to workbook" · states: "No CRM rows imported yet" (re-import or add the first one); "No records match."; workbook-locked and skipped-field messages · narrow: the engine panel wraps; the track tabs and the table scroll sideways inside their frame.
- **Money screen:** primary object: the company's money (Overview, Cash flow, Revenue (Stripe), Cap table, Payroll, Reimbursements, Financial planning, Investor updates) · primary action: log a cash-flow entry, "Submit claim", new investor update · states: "Loading…"; "No cash flow yet"; "No entries"; "No Stripe data yet"; "Cap table not imported yet", "No payroll entries" and "No forecast imported" (re-import the workbooks); "Awaiting decision (n)"; "No line items parsed."; "No updates yet" ("Draft this month's update.") · narrow: tiles and charts collapse to one column and tables scroll inside their card.
- **Operations > Todo list screen:** primary object: the operations tasks · primary action: "Add task" · states: "No tasks yet"; "No tasks · drop here" in an empty column; the load error with Retry; "Task moved" · narrow: columns fall to one per row.
- **Operations > Compliance, Data room and Customer support screens:** primary object: compliance items, Drive files, support tickets · primary action: "Add item", "New ticket" · states: "No compliance items"; "Nothing in the data room" (set the folder id, then wait for a sync); "No support cases" · narrow: rings wrap and the tickets table scrolls inside its card.
- **Operations > Metrics / KPIs screen:** primary object: the company KPIs · primary action: "Refresh" · states: "Loading metrics…" or the load error in its place; the page dims while it reloads or syncs; "Syncing…" on the button; per-source states (F-MET-3) · narrow: six tiles become three per row under 1280 px and two under 600 px, chart grids become one column under 1100 px.
- **Operations > Meetings screen:** primary object: the meeting notes · primary action: "New meeting" (admin) · states: "No meeting notes yet"; "No meetings match"; save errors as toasts · narrow: the list and the open meeting stack under 960 px.
- **Knowledge screen:** primary object: the company's knowledge (Command center, Notes, SOPs, Repo, Daily digests, Q&A) · primary action: "New note", "New SOP", "Generate today's digest", "Ask" · states: "Document unavailable"; "No notes yet"; "No SOPs yet"; "That folder is admin-only"; previews cut at 300 KB; "No digests yet"; "Ask a question" with sample questions · narrow: lists and pages stack, and the repository tree and preview scroll inside their frames.
- **Activity screen:** primary object: the activity log · primary action: filter · states: "No activity yet"; "No matches" ("Clear filters to see more.") · narrow: filters wrap above the list.
- **Workflows > Workflows and Loops screens:** primary object: workflows and operating loops, then one loop · primary action: "Run", "Start loop", "Approve" or "Reject" at a gate · states: "No workflows registered"; "Never run"; "No loops mirrored yet"; "Loop not found"; run statuses (pending, running, waiting for approval, success, error, cancelled) · narrow: cards stack; the loop graph pans inside its frame.
- **Settings screen:** primary object: the app's configuration (App settings, Sync jobs, Integrations, Users & roles) · primary action: "Save" per setting, the job switches and intervals, approve or reject a join request · states: a saved flash per setting; "No sync jobs"; "No integrations reported"; "No users yet" ("Just you so far.") · narrow: rows wrap.
- **Formatting:** money in USD as "$" with thousands separators ("$12,400") and compact forms ("$12.4k", "$1.2M"), yen as "¥" with separators; month-over-month changes as percentages with one decimal; days as stored (YYYY-MM-DD), months as YYYY-MM, quarters as YYYY-Qn, times in the browser's locale, and relative ages ("5m ago", "3d ago", "never"); identifiers as the source gives them (CRM record IDs, support case IDs, claim keys such as APP-RB-0001, cycle versions such as V1.4.4); an empty value shows a dash placeholder.

## Quality Conformance

- **Q1 Completeness & IA:** the sidebar (bottom bar on phones) reaches every place from anywhere, highlights the current one and keeps it in the address; every place has its tab strip, and record pages (teammate, cycle, cycle item, loop) have a back control. Every module is mapped in ## System Overview; `priorities`, `diagrams`, `accounts`, `llm-costs`, `invoices` and `records` have no screen and are served to the agent only. Names hold app-wide (Mission Control, Product, Development Cycle, Relationships, Metrics / KPIs, Loops). Working sets that grow have filters or search: Hiring funnel, Sprint, Todo list, Relationships, Customer support, SOPs, Notes, Meetings, Activity, roadmap canvases (status), Cash flow (kind), the content calendar (channel) and Metrics (range).
- **Q2 Design system:** one token set in `styles/global.css` (see ## UI Design) re-skinned by the host's style packs and light or dark mode, drawn on by the shared widgets; colors carry meaning (orange primary, green success, amber warning, red error, blue info) and statuses are also written as words. Some components set literal colors for status and category tints (for example #3B82F6, #22C55E, #EF4444) instead of tokens (see ### Conventions and overrides). Icons are the Feather set, brand marks only for the social platforms; the app title is text beside a grid icon.
- **Q3 Layout & composition:** spacing follows the 4 px scale; cards are square-cornered with one border and shadow style; grids use auto-fitting columns; Money tables right-align their figures; each tab has one PageHeader with its actions on the right. Lists render whole collections without paging (see ### Conventions and overrides).
- **Q4 Interaction:** clickable rows, cards and nav items have a pointer cursor and a hover fill; busy buttons show a spinner and are disabled. Deletes confirm in the app's own dialog naming the target (for example "Delete cycle V1.4.4 and its 12 item(s)?"), except the cases listed in ### Conventions and overrides. Keyboard: Escape closes the shared dialogs and panels, Enter submits quick-add fields, Ctrl or Cmd + S saves editors, Ctrl or Cmd + Enter asks in Q&A, Delete or Backspace removes the selected canvas card, and the Todo board and cycle items drag with Space and the arrow keys. Inputs are constrained by native date and number inputs and by selects for every enumerated field.
- **Q5 State & feedback:** each screen's states are listed in ## UI Design. Loading shows a "Loading…" card; boards and status changes move optimistically and revert on failure; success and failure show as toasts with the server's message; empty states say what belongs there and offer the first action where the person may act; degraded sources show as states (GitHub unavailable, Metrics source Failed or Overdue, the globe's last known data). Long work stays observable: research cards poll while a run is in flight and a loop page walks its run step by step.
- **Q6 Motion:** a page or tab enters with a short rise (280 ms and 240 ms), dialogs scale in (220 ms) and bottom sheets slide up (280 ms), and hovers transition in 120 to 180 ms; the running loop step pulses (1.6 s) and the sync icon spins while busy; the globe turns once in about 70 s. Under `prefers-reduced-motion: reduce` every animation and transition is cut to 0.01 ms and the globe draws one still frame.
- **Q7 Content:** English only, sentence case with labels that name the action ("Add task", "Save to workbook", "Re-import workbooks", "Start development cycle", "Mark reviewed today"). Error messages are the server's `detail` text; configuration hints name the setting keys on purpose (`github_stars_repo`, `gdrive_data_room_folder_id`). Some copy uses em dashes and arrows; see ### Conventions and overrides.
- **Q8 Accessibility:** a 2 px primary outline on `:focus-visible` everywhere; the shared dialogs and panels (Modal, SlidePanel) are `role="dialog"` with `aria-modal` and close on Escape; icon buttons carry `aria-label` or a title (sidebar collapse, presentation toggle with `aria-pressed`, the Metrics range radio group, task cards); the Todo board and cycle items are keyboard-operable; statuses are words beside their color; bottom-bar buttons are at least 56 px tall. Contrast is fixed per style pack and not checked at run time, and the hiring, sprint, ideas and content boards drag with the pointer only (see ### Conventions and overrides).
- **Q9 Responsiveness:** breakpoints at 768 and 1280 px (`hooks/useViewport.ts`): a bottom bar below 768 px, a collapsed rail from 768 to 1279 px, the full sidebar from 1280 px; master-detail views stack below 960 px; the metric grids collapse below 1100, 1280 and 600 px; dialogs become bottom sheets on phones; tab strips and tables scroll inside their container. The theme follows the host's mode and pack, or the system color scheme standalone, and reduced motion is honored.
- **Q10 Performance:** at A-1 each screen loads its collections in one or a few requests; Mission Control is one combined read (`/xapi/mission/overview`); GitHub reads are cached on the server (10 minutes) and in the browser (3 minutes and 90 seconds) with in-flight requests shared; the visitor map is cached 15 minutes; the metrics dashboard aggregates `metric_points` with SQL; Product, roadmap and development-cycle views paint their last data from the browser at once. The View build is fingerprinted and skipped when `frontend/` did not change. A research run executes inside its request (synchronous by design).
- **Q11 Caching & freshness:** static files under `/assets/` carry Vite content hashes, and the document shell is sent `Cache-Control: no-store` (`_compat_system.js`), so a new build is picked up. `/xapi` answers carry no cache headers (see ### Conventions and overrides). In the browser, `services/queryCache.ts` shares in-flight GitHub reads and holds them for their TTL, rebinding a repository invalidates them, and `useCachedState` keeps the last view data in memory and localStorage while it revalidates. Freshness comes from the polling in N-2 and from reloading a list after each write.
- **Q12 Data integrity:** 54 collections plus the extended `users` auth collection, all from migrations; fields are typed text, number, boolean and JSON; relations between the app's records are plain text ids by design (stated in `1700000100_init_craftos.js`), with integrity kept in the handlers (cascades, delete guards). Unique indexes: workflows.key, app_settings.key, sync_jobs.name, integration_status_cache.integration_id, announcements.for_date, invites.code, meta.key, crm_records (track, record_id), support_cases.case_id, payroll_entries.file, reimbursement_entries.claim_key, loops.loop_key, dev_cycles (product_id, version), sns_accounts.platform, sns_snapshots (platform, day), metric_points (metric, day), github_cache.url; plus indexes on loop_runs.loop_key, cycle_items.cycle_id and ops_tasks.status. Money is decimal numbers (C-2), days are YYYY-MM-DD text. Migrations are additive; the seed migration adds the 7 built-in workflows, 7 sync jobs, 3 settings and a "Core product", and later migrations add the other sync jobs, the 12 GTM motions and the 6 social accounts. Multi-step writes are not wrapped in transactions (see ### Conventions and overrides).
- **Q13 API:** beyond the adapter, the app's API is `/xapi/*` for the View and `/api/ops/<group>/<verb>` for operations, both running the same handlers. Errors share one shape `{ detail }` with 400, 401, 403, 404, 405, 409, 500, 502 and 503 used for their meaning; agent operations add a `usage` line to parameter errors (F-AGT-3). Inputs are checked by the handlers (required fields, enumerations, dates, file types and sizes, path whitelists). Lists return whole collections except Activity, workflow runs and loop runs (50 by default) and announcements (7 by default) (see ### Conventions and overrides).
- **Q14 Architecture:** UI in `frontend/src/app` (App.tsx, `components/MainView.tsx` and `Sidebar.tsx`, one file per place under `components/domains/`, shared parts under `common/`, `viz/` and `ui/`), the API client in `api.ts`, role rules in `access.ts`, presentation mode in `presentation.tsx`; the kit vendored in `frontend/src/kit`. Backend route files register routes with one-line handlers that call `lib_routes_*.js` or the generic CRUD engine (`auth.pb.js`, `observe.pb.js`, `uploads.pb.js` and the `/xapi/config` route keep short handlers inline), and those handlers are shared by the screens and the agent operations, so each rule has one server implementation; domain logic in the `lib_*.js` modules. The role ladder is mirrored in `access.ts` for display and enforced on the server by `lib_auth.js` and `crud_cfg.js`.
- **Q15 Resilience:** every outbound HTTP call has a timeout (N-7); GitHub reads fall back to the stored copy and respect the public rate budget; the visitor map serves its last good copy; a sync job never runs twice at once, a restart resets a job left running, and each job records its error; the metrics snapshot records each part's error; the importer never deletes from a section that failed to parse, and the write-back refuses a locked workbook without writing anything; a research run marks itself failed on any error and a run stuck over 15 minutes is set aside; failed board moves revert or reload. Local `git` and Python commands run without a timeout (see ### Conventions and overrides).
- **Q16 Security & privacy:** with `authMode: none` the framework adapter's host check, framing policy and credential checks run before any app hook, and the app treats every caller as an administrator (see ### Conventions and overrides); the agent token is compared in constant time. company_os reads are limited by a ".." ban, a folder whitelist and an extension whitelist, and money/ paths are admin-only; uploads are checked by type and size; Markdown is escaped and only whitelisted tags are rendered; agent file parameters read only absolute local paths up to 2 MB on credentialed calls. Account passwords are hashed by PocketBase and tokens expire after 24 hours. Integration credentials stay in CraftBot. `.agent-token`, `.principal` and `.superuser` are git-ignored. Presentation mode keeps sensitive figures off the screen while sharing it.
- **Q17 Observability:** server log lines are prefixed `[scheduler] <job> -> <result>` or `failed:`, `[boot-sync]`, `[log-upkeep]`, `[github]`, `[Research]`, `[activity]` and `[system]`. The `activity_log` collection is the structured trail of writes (actor, kind, target, summary, status, payload), `sync_jobs` keeps each job's last status and error, and the `metrics_snapshot_state` setting keeps each metric source's last result. The kit's console relay writes browser errors to `logs/frontend_console.log` (capped at 2 MB). Health is `/api/_a2app`, the adapter's identity document.
- **Q18 Version control:** `.gitignore` excludes the credentials, `pb/pb_data/`, the PocketBase binary, the built View `pb/pb_public/`, `frontend/node_modules/`, framework runtime state under `.a2app/` and `logs/`. The manifest pipeline (`install`, `build`, `start`) builds and starts the app; the company_os clone at data/company_os is its own git repository with its own history.

### Conventions and overrides
The app is restated here as built and approved, so these are standing decisions of the approved build, not new work. Revisit any of them when the app is next modified.
- Q16.1 and Q16.6 (least privilege, closed defaults): under `authMode: none` every caller acts as an administrator and the collections' API rules are open (`''`); the app is a single-owner tool bound to loopback, and the framework adapter's checks guard it.
- Q4.2 (confirm with target and consequence): deleting a custom calendar event uses the browser's own confirm ("Delete this event?"); deleting a key result and cancelling a loop run act without a confirmation; some confirmations are generic ("Delete item?", "Delete this entry?", "Delete this update?").
- Q2.1 (tokens only): status, priority, stage and category tints are literal colors in the components.
- Q3.5, Q10.3 and Q13.4 (pagination): lists load whole collections, at the volume of A-1.
- Q8.1 and Q8.4 (contrast, drag alternatives): contrast is fixed per style pack and not checked at run time; the hiring, sprint, ideas and content boards drag with the pointer only, and each card's stage or status is also set in its form.
- Q7.3 (one convention): some copy uses em dashes and arrows, and two glyphs stand in for icons (a quote mark in the rich editor's toolbar, a check mark in Money).
- Q4.3 and Q8.3 (dismissal, semantics): the Mission calendar's day and add-event modals have no dialog role and close by their close button or a backdrop click, not Escape.
- Q11.2 (declared data policy): `/xapi` answers carry no Cache-Control; the View keeps them as view state and refreshes by polling.
- Q12.3 (atomic multi-step writes): approving a claim writes the cash-flow entry and then the claim, and a CRM or support edit writes the workbook and then the mirror, without a transaction; the write-back reports exactly what it applied and the mirror takes only that.
- Q13.6 (no internals): some error answers carry the exception or PocketBase's validation text in `detail`.
- Q15.1 (timeouts): `git` and Python run as local commands without a timeout.
- Q18.4 (pipeline alone): the company_os clone, `git`, Python with openpyxl and the `python_exe` setting are set up by hand (A-2); `.gitignore` does not list `data/`.
- Q14.7 (one author): 84 of the app's 86 TypeScript files under `frontend/src/app` carry `// @ts-nocheck`, carried over from the first version.
- Mirrored global rules: none recorded for this app.

## Process Flows

Operating loop run (`lib_loops.js`, one step per advance):

```mermaid
stateDiagram-v2
  [*] --> running: Start loop, loops.start or a due cadence
  running --> running: advance runs the next step (page every 3.5 s, scheduler every minute)
  running --> waiting_approval: a gate step parks the run with its proposals
  waiting_approval --> running: the founder approves or rejects each proposal
  running --> success: the last step finishes, a Run Log line is appended to the loop file
  running --> error: a step fails
  running --> cancelled: Cancel run
  waiting_approval --> cancelled: Cancel run
```

Reimbursement claim (`lib_routes_reimb_ext.js`):

```mermaid
stateDiagram-v2
  [*] --> pending: Submit claim in the app (APP-RB-n)
  [*] --> submitted: imported from money/reimbursements
  pending --> approved: admin approves, expense added to Cash flow
  submitted --> approved: admin approves, expense added to Cash flow
  pending --> rejected: admin rejects
  submitted --> rejected: admin rejects
  approved --> [*]: deleting an app claim removes its cash-flow entry too
```

Workflow run (`lib_routes_workflows_ext.js`):

```mermaid
stateDiagram-v2
  [*] --> pending: Run or workflows.trigger
  pending --> running: inline workflow
  running --> success: result markdown stored
  running --> error: error stored
  pending --> success: an agent reports with workflow-runs.update
  pending --> error: an agent reports with workflow-runs.update
```

Research run (`lib_research.js`):

```mermaid
stateDiagram-v2
  [*] --> planning: Run, Run all, research_refresh or the Research sweep workflow
  planning --> sweeping
  sweeping --> reading
  reading --> analyzing
  analyzing --> writing
  writing --> done: report and summary stored
  planning --> failed: any error
  sweeping --> failed: any error
  writing --> failed: any error
```

Workbook edit (CRM row or support ticket):

```mermaid
flowchart LR
  A[Edit in the app or by the agent] --> B[writeback_company_data.py writes the workbook]
  B -->|locked or failed| C[409 and nothing changes]
  B -->|applied fields| D[PocketBase mirror updated]
  E[Workbook edited outside the app] --> F[company_workbooks job every 2 min]
  F --> G[import_company_data.py upserts the mirror]
```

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
