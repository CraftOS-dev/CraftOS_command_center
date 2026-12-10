# CraftOS Command Center

An Agent App for CraftBot (PocketBase backend + React frontend).

## Install on another CraftBot instance

Import this repository as an Agent App (git URL) from the Agent App import panel, or run `agent-app install --from <path-or-git-url>`. The instance fetches PocketBase (`node pb-fetch.mjs`), builds the View (`node pb-build.mjs`) and serves it.

## Not included

Live data (database, attachments, the `data/` runtime folder) and credentials (`.agent-token`, `.superuser`) are intentionally not in this repo. A fresh install starts with an empty database.
