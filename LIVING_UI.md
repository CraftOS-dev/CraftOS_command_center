# CraftOS Command Center

> Per-project plan / context / index. The building agent keeps this current
> (spec A3). Only agent-owned areas are listed under "Editable".

## What this app does

Production-grade startup command center for AI-agent founders. Eight domains (Mission Control, Strategy, People, Product, Growth, Ops, Money, Knowledge) with multi-user IAM, CraftBot agent-operated workflows, and live integrations to Gdrive, Notion, Discord, GitHub, and Stripe.

## Requirements

See `reference/requirements.md` (binding). Feature checklist:

- [ ] (features land here as they are planned/built)

## Entities

| Collection | Purpose | Notes |
|------------|---------|-------|
| items      | Example starter collection | Replace or extend via pb_migrations |

## Operations

Declared in `operations.json`; discoverable at `GET /api/_ops`. Agents (CraftBot)
drive the app through them with `agent-app run <project> <area>.<verb> --param value`
(`agent-app ops <project> <area>` explains the params).

- Every user-facing action has an op at `/api/ops/<area>/<verb>` (literal route
  in `pb/pb_hooks/ops.pb.js`). Each one runs `lib_agent_ops.run`, which types the
  params against `operations.json` and executes the SAME handler as the UI's
  `/xapi` route (`lib_crud.handle`, or a `lib_routes_<file>.js` function), so
  conversions, cascades, guards and workbook/markdown write-backs apply to agents
  exactly as to people.
- **A new feature is not done until its ops exist**: add the route in `ops.pb.js`,
  the declaration in `operations.json` (typed params, `enum` values,
  `destructive` where it deletes), and the implementation in `lib_agent_ops.js`.
  Route handlers live in `lib_routes_<file>.js` so both surfaces can call them.
- Ops take dates as YYYY-MM-DD; `*_file` / `*_path` params read or upload a local
  file (POST ops only, which need the agent token).

## External data

| Source | Used for | Auth | Called from |
|--------|----------|------|-------------|
| (none yet — external APIs are called from pb_hooks via `$http.send`; list each source here) | | | |

Rules: hooks only (never the frontend), always a `timeout`, non-200 → clean
error + offline/empty state. Never substitute generated data for a real
source. Scheduled syncs use `cronAdd`.

## Ownership map

- Editable: `frontend/src/app/`, `pb/pb_migrations/`, `pb/pb_hooks/ops.pb.js`,
  `operations.json` (non-system entries), this file.
- System-managed (never edit): `frontend/src/kit/`, `frontend/src/main.tsx`,
  `pb/pb_hooks/_system.pb.js`, `manifest.json`, build configs.
