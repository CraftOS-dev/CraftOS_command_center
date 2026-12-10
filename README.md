# CraftOS Command Center

An Agent App for CraftBot (PocketBase backend + React frontend).

## Install on another CraftBot instance

1. Import this repository as an Agent App (git URL) from the Agent App import panel, or clone it and run `agent-app install --from <path-or-git-url>`.
   The instance fetches PocketBase (`node pb-fetch.mjs`) and builds the View (`node pb-build.mjs`).
2. **Before the first `serve`** (or with the app stopped), restore the bundled data:

   ```
   node seed/restore-seed.mjs
   ```

   If the app already started once and created an empty database, stop it and run
   `node seed/restore-seed.mjs --force` (the empty database is moved aside, not deleted).
3. Start the app: `agent-app <app dir> serve`.

## What the repo contains

- The app code (React frontend, PocketBase hooks and migrations), `manifest.json`, `operations.json`, `AGENT_APP.md`, scripts.
- `seed/pb_data.tar.gz`: a snapshot of the live database (user accounts, tickets, roadmap, milestones, all records, settings) plus uploaded attachments. Taken 2026-12-10 with the app stopped.
  `seed/pb_data.tar.gz.sha256` is its checksum; `seed/workbook_import_state.json` is the import state kept beside the database.
- The snapshot contains account password hashes and business data, so keep this repository **private**.

## Not included

- `data/company_os` and `data/company_os-pr-2-resolution` (about 12 GB of runtime clones). Re-create or clone them separately on the new machine.
- Credentials: `.agent-token`, `.superuser`. The new instance mints its own superuser on first serve; the app accounts inside the database keep working.
- `node_modules`, `pocketbase` binary, built UI, logs.
