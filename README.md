# More Unified Memory AI (MUM)

### Brain Branch Explorer — ONE BRAIN. MANY AI BRAINS.

> **A Version Control System for the Evolution of AI Knowledge and Memory**
>
> "One central memory, many AI versions evolving independently."

MUM (More Unified Memory AI) is a version control system for AI memory.
Unlike ordinary AI memory apps that only store a single, static shared memory
source, MUM lets every AI have **its own knowledge branch** — complete with
checkpoints, change history, comparison (diff), and merging back into the
main memory, much like Git works for code, but applied to AI knowledge and
context.

The core feature, and the product's identity, is the **Brain Branch
Explorer**: an interactive visualization of the AI memory branch tree (similar
to GitKraken / Plastic SCM for code), where users see the evolution of each
AI's "brain" visually.

> **Project status:** working, tested prototype. The engine, REST API, MCP
> server, and React web UI run today. Phases 1–8 and 10 of the
> [roadmap](#roadmap) are implemented; **Phase 9 (web UI polish) is pending**.
> The backend has no multi-user accounts: protect a shared deployment with
> `BRAIN_API_TOKEN` (see [Configuration](#configuration)).

## Table of Contents

- [Overview](#overview)
- [Six Security Invariants](#six-security-invariants)
- [Install with npm (`mum`)](#install-with-npm-mum)
- [Quick Start (Local)](#quick-start-local)
- [Run with Docker](#run-with-docker)
- [Configuration](#configuration)
- [REST API](#rest-api)
- [MCP Server](#mcp-server)
- [OpenCode Auto Memory](#opencode-auto-memory)
- [Memory Search](#memory-search)
- [Memory Edit Lock TTL](#memory-edit-lock-ttl)
- [Database Migrations](#database-migrations)
- [Testing & CI](#testing--ci)
- [Folder Structure](#folder-structure)
- [How to Use](#how-to-use)
- [Core Concepts](#core-concepts)
- [Architecture](#architecture)
- [Mapping SCM to AI Memory](#mapping-scm-to-ai-memory)
- [System Rules](#system-rules)
- [Full Example](#full-example-unity-urp-vs-hdrp)
- [Roadmap](#roadmap)
- [Further Documentation](#further-documentation)
- [License](#license)

## Overview

| Aspect | Old Concept: Unified AI Memory | MUM Concept: Brain Branch Explorer |
| --- | --- | --- |
| How it works | Multiple AIs read one shared memory statically | Each AI has its own knowledge branch that can evolve and be merged back |
| Role of the AI | Consumer/user of memory | Active contributor to memory evolution |

With this model, each specialist AI (for example Developer AI, Research AI,
Experiment AI) inherits knowledge from the **Main Brain**, works in isolation
on its branch (**AI Variant**), drafts changes in its **AI Working Context**,
saves progress as a **Memory Checkpoint**, and then proposes changes to be
merged into the Main Brain through the **Brain Diff** viewer and **Selective
Merge**.

Stack: TypeScript on Node.js (`node:sqlite` `DatabaseSync`, run with
`--experimental-strip-types`), Express 5, `@modelcontextprotocol/sdk`, zod 4,
and a React 19 + Vite 6 web UI in `web/`.

## Six Security Invariants

These rules are enforced in the engine (not only in the UI) and are
non-negotiable. Full text: [`AGENTS.md`](AGENTS.md#3-six-absolute-security-invariants-zero-tolerance).

1. **Zero Direct Write to Main Brain** — staging or committing on the Main
   Brain is rejected; the only way new knowledge enters the Main Brain is a
   human-driven **Selective Merge**.
2. **Strict Branch Isolation** — a branch only sees the Main Brain Base Layer
   plus its own Delta Layer and Working Context; pinned checkpoints must belong
   to the Main Brain lineage.
3. **Prompt Injection & Poisoning Guard** — memory is untrusted data: every MCP
   tool output is wrapped in an `<untrusted_memory_data>` frame, REST memory,
   search, and diff responses carry a `data_trust` marker, and each memory unit
   has a size limit.
4. **Secret Redaction** — API keys, tokens, private keys, and
   password/secret assignments are replaced with `[REDACTED]` before they are
   written (or rejected in strict mode).
5. **Immutable Audit Trail & Soft-Delete** — memory units and checkpoints are
   append-only; delete means `Archived`; every mutation, including stage and
   unstage, is written to `audit_logs`.
6. **Least Privilege MCP** — MCP exposes an explicit allowlist of 14 tools.
   Selective Merge and Main Brain creation are **not** MCP tools.

## Install with npm (`mum`)

```bash
npm install -g mum-ai   # requires Node.js 22.16+
mum
```

If npm reports `EACCES` on Linux or macOS, give npm a user-owned prefix
(`npm config set prefix ~/.npm-global`, then add `~/.npm-global/bin` to `PATH`)
instead of using `sudo`; automatic updates need write access to that prefix.

`mum` starts the local server and prints a clickable sentence — **"Click here
to sign in and open Brain Branch Explorer"** — and opens your browser on it.
The link carries your private API token in the `#token=` fragment, so you are
signed in immediately. Other commands:

```bash
mum mcp               # MCP server over stdio (for Claude Desktop, Cursor, ...)
mum token [--rotate]  # show or regenerate the local API token
mum update            # check npm and install the latest version now
mum --help            # all options (--port, --host, --no-open, --no-update, --demo)
```

**Automatic updates:** on start (at most every 12 hours) `mum` asks the npm
registry for a newer release. For a global install it runs
`npm install -g --prefix <the same prefix> <package>@<version>` and restarts
itself on the new version. Turn it off with `--no-update`, `MUM_NO_UPDATE=1`,
or `"autoUpdate": false` in `~/.mum/config.json`.

MCP client configuration with the installed CLI:

```json
{
  "mcpServers": {
    "brain-branch-explorer": { "command": "mum", "args": ["mcp"] }
  }
}
```

## Quick Start (Local)

Requirements: Node.js **22.16 or newer** (`engines.node` is `>=22.16`; earlier
22.x releases ship `node:sqlite` without FTS5, which the search index needs). All
development scripts run TypeScript directly with `node --experimental-strip-types`,
so there is no build step for local development (`npm run build` only produces
the publishable `dist/` + `web/dist`). `node:sqlite` still prints an
experimental warning at runtime (the `mum` launcher hides it).

```bash
# 1. Install dependencies (root + web UI)
npm ci
cd web && npm ci && cd ..

# 2. (Optional) load the "Project Nebula" demo into brain.db.
#    Startup is empty by default; the REST and MCP servers never seed automatically.
npm run seed

# 3. Start the REST API (default http://localhost:4321)
npm run dev:server
curl http://localhost:4321/api/health

# 4a. Web UI in development mode (http://localhost:5173, /api proxied to 4321)
cd web && npm run dev

# 4b. ...or build the web UI once; the REST server then serves web/dist
cd web && npm run build    # then open http://localhost:4321

# 5. MCP server over stdio (for Claude, Cursor, and other MCP clients)
npm run dev:mcp
```

### One-command launcher: `mum`

`src/cli/mum.ts` is the `mum` command (`bin` in `package.json`, compiled to
`dist/cli/mum.js` by `npm run build`; `npm pack` / `npm publish` build it
automatically through `prepack`). From a checkout run it without building:

```bash
cd web && npm run build && cd ..   # mum serves the built UI from web/dist
npm run mum                        # start server, print a sign-in link, open the browser
npm run mum -- mcp                 # MCP server over stdio (same data directory)
npm run mum -- token [--rotate]    # show or regenerate the local API token
npm run mum -- update              # check npm for a newer release now
npm run mum -- --help
```

- On first run it creates `MUM_HOME` (default `~/.mum`, mode `0700`) with
  `config.json` (mode `0600`) holding a generated API token, and uses
  `<MUM_HOME>/brain.db` unless `BRAIN_DB_PATH` is set. The server always runs
  **with** a bearer token (`BRAIN_API_TOKEN` overrides the generated one).
- It binds to `127.0.0.1:4321` by default (`--host`, `-p/--port`; the next free
  port is used if 4321 is busy). A fresh database is **empty**: the Web UI
  shows a first-run form to create the first Main Brain. Pass `--demo` to
  load the Project Nebula demo into an empty database instead.
- It prints a sign-in link `http://127.0.0.1:<port>/#token=<token>` (a
  clickable OSC 8 hyperlink in supporting terminals). The web UI reads the
  token from the `#token=` fragment, stores it in `localStorage`, removes it
  from the address bar, and sends it as `Authorization: Bearer` on every API
  call. The fragment is never sent to the server.
- At most every 12 hours it asks the npm registry (your configured
  `npm_config_registry`, default `registry.npmjs.org`) for a newer release;
  only a global npm install is upgraded automatically, into the same prefix,
  followed by a restart. Disable with `--no-update`, `MUM_NO_UPDATE=1`, or
  `"autoUpdate": false` in `config.json`.

Example MCP client configuration from a source checkout:

```json
{
  "mcpServers": {
    "brain-branch-explorer": {
      "command": "node",
      "args": ["--experimental-strip-types", "src/mcp/mcp-server.ts"],
      "cwd": "<path-to-More-Unified-Memory_AI>",
      "env": { "BRAIN_DB_PATH": "<path-to-brain.db>" }
    }
  }
}
```

The REST server and the MCP server can share the same `BRAIN_DB_PATH`
(SQLite WAL mode with a 5-second `busy_timeout`).

## Run with Docker

The repository ships a three-stage `Dockerfile` (web UI build, production
dependencies, runtime on `node:22-bookworm-slim`) and a `docker-compose.yml`
with one service, `brain`. The container serves the REST API and the built web
UI on port 4321, runs as the unprivileged `node` user, and stores the SQLite
database at `/data/brain.db` on the named volume `brain-data`.

```bash
cp .env.example .env        # optional; set BRAIN_API_TOKEN here
docker compose up --build   # http://localhost:4321
```

- The port is published as `127.0.0.1:4321:4321` (localhost only), because an
  empty `BRAIN_API_TOKEN` leaves the API unauthenticated. Set a token before
  changing the mapping to expose it on other interfaces.
- Compose pins `BRAIN_DB_PATH=/data/brain.db` and `PORT=4321`, so a local
  `.env` cannot move the database off the volume.
- The optional `.env` uses the `env_file` `required: false` syntax, which needs
  Docker Compose 2.24 or newer.
- A healthcheck calls `GET /api/health` with Node's `fetch` (the slim image has
  no curl).
- On first start with an empty volume the server runs the migrations and
  leaves the database empty; create the first Main Brain in the Web UI.

> The Docker image has not yet been built or run in this project's own
> verification (Docker was not available there). Treat the first
> `docker compose up --build` as the confirmation step. See
> [`docs/OPERATIONS.md`](docs/OPERATIONS.md#docker--docker-compose) for
> volume, backup, and upgrade notes.

## Configuration

| Variable | Default | Used by | Purpose |
| --- | --- | --- | --- |
| `BRAIN_API_TOKEN` | *(empty)* | REST | When set, every `/api/*` route except `GET /api/health` requires `Authorization: Bearer <token>`; otherwise `401` (`code: UNAUTHORIZED`). Compared in constant time, never logged. |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://localhost:4321` | REST | Comma-separated CORS allowlist. Other origins get no CORS headers. |
| `BRAIN_SECRET_STRICT` | `false` | engine | `true` rejects memory content containing secrets (`SecretDetectedError`) instead of redacting it. Free text (rationale, descriptions) is always redacted, never rejected. |
| `BRAIN_MAX_MEMORY_BYTES` | `65536` | engine | Size limit of one memory unit (Canonical JSON, UTF-8). Exceeding it throws `MemoryPayloadTooLargeError`. |
| `BRAIN_DB_PATH` | `brain.db` (Docker: `/data/brain.db`) | REST, MCP, seed | SQLite database file. |
| `PORT` | `4321` | REST, `mum` | HTTP port of the API and the built web UI. |
| `MUM_HOME` | `~/.mum` | `mum` | Data directory of the `mum` CLI: `config.json` (API token, auto-update setting) and the default `brain.db`. |
| `MUM_HOST` | `127.0.0.1` | `mum` | Interface `mum` binds to (same as `--host`). |
| `MUM_NO_OPEN` | *(unset)* | `mum` | `1` = do not open a browser (same as `--no-open`). |
| `MUM_NO_UPDATE` | *(unset)* | `mum` | `1` = skip the npm update check (same as `--no-update`). |
| `MUM_NO_HYPERLINKS` | *(unset)* | `mum` | `1` = print the sign-in link as plain text instead of an OSC 8 terminal hyperlink. |
| `FORCE_HYPERLINK` | *(unset)* | `mum` | `1` = always emit OSC 8 hyperlinks, even when stdout is not detected as a TTY. |

> **Warning: unauthenticated mode.** When `BRAIN_API_TOKEN` is not set, the
> REST API runs **without authentication** and prints a warning at startup.
> Anyone who can reach the port can stage, commit, roll back, and perform a
> Selective Merge into the Main Brain. Use this mode only on a trusted local
> machine. Always set a long random token before running on a shared network.

> **Web UI and the token.** The web UI sends the API token as
> `Authorization: Bearer <token>`. It takes the token from a `#token=<token>`
> link (printed by `mum`, or built by hand for `npm run dev:server`), stores it
> in `localStorage` under `mum.apiToken`, and strips it from the address bar.
> Without a stored token, API calls get `401` and the UI asks you to open the
> sign-in link (or run `mum token`).

`.env.example` lists all variables. The Node scripts do not load `.env` files
by themselves: export the variables in your shell for local runs. Docker
Compose reads `.env` automatically. Never commit a real `.env`.

## REST API

JSON over HTTP, body limit 2 MB. Every route below except `GET /api/health`
requires the bearer token when `BRAIN_API_TOKEN` is set. Errors are structured
JSON: invalid input → `400` with `code: VALIDATION_ERROR` and `details[]`
(`path`, `message`); malformed JSON → `400 MALFORMED_JSON`; oversized body →
`413 PAYLOAD_TOO_LARGE`; unknown `/api` route → `404 NOT_FOUND`. Responses
carry `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and
`Referrer-Policy: no-referrer`.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Health check (always public) |
| GET | `/api/repositories` | List Main Brains |
| POST | `/api/repositories` | Create a Main Brain (`name`, optional `description`, `actorIdentity`, `initialMemories[]`) |
| GET | `/api/repositories/:repoId/overview` | Repository, branches with counts, checkpoints, active locks, latest 50 audit entries |
| POST | `/api/repositories/:repoId/branches` | Create an AI Variant (`name`, optional `roleDescription`, `syncMode`, `pinnedCheckpointId`, `actorIdentity`) |
| GET | `/api/branches/:branchId/memories` | Effective memories (Base + Delta + Working Context); query `includeUncommitted`, `includeArchived` |
| GET | `/api/branches/:branchId/memories/search` | FTS5 keyword search; query `q`, `limit` (1–100), `includeUncommitted`, `includeArchived` |
| GET | `/api/branches/:branchId/working-context` | List staged (uncommitted) changes |
| POST | `/api/branches/:branchId/working-context` | Stage `Add` / `Update` / `Delete` for a `topicKey` |
| DELETE | `/api/branches/:branchId/working-context/:topicKey` | Unstage one draft (audited `UNSTAGE`) |
| POST | `/api/branches/:branchId/checkpoints` | Commit staged changes as a Memory Checkpoint (all, or only `topicKeys[]`) |
| POST | `/api/branches/:branchId/rollback` | Roll back to `targetCheckpointId` |
| PATCH | `/api/branches/:branchId/sync-mode` | Change sync mode |
| POST | `/api/branches/:branchId/sync` | Sync with the Main Brain (`manualTrigger`, `forceAdvanceOnConflict`) |
| GET | `/api/branches/:branchId/diff` | 3-way Brain Diff against the Main Brain |
| POST | `/api/branches/:branchId/merge` | Selective Merge of `selections[]` into the Main Brain |
| POST | `/api/repositories/:repoId/locks` | Acquire a Memory Edit Lock (optional `ttlSeconds`, 1–86400) |
| POST | `/api/repositories/:repoId/locks/:topicKey/renew` | Renew your own lock (optional `ttlSeconds`) |
| DELETE | `/api/repositories/:repoId/locks/:topicKey` | Release a lock (`force: true` lets an operator release another branch's lock; optional `reason`) |
| GET | `/api/repositories/:repoId/audit` | Full audit trail; optional query `branchId` |

That is 20 endpoints. When `web/dist` exists, the same server also serves the
built web UI as static files (outside the `/api` auth middleware).

## MCP Server

`npm run dev:mcp` starts an MCP server over stdio named
`brain-branch-explorer`. It registers exactly the 14 tools in
`MCP_TOOL_ALLOWLIST` (`src/mcp/mcp-server.ts`):

| Tool | Purpose |
| --- | --- |
| `list_main_brains` | List all Main Brains |
| `list_ai_variants` | List the AI Variants of a repository |
| `create_ai_variant` | Create a branch through Reference-Based Inheritance |
| `read_memory` | Read one memory by `topic_key` (Base + Delta resolution) |
| `list_memories` | List a branch's effective memories |
| `search_memories` | FTS5 keyword search over a branch's effective memories |
| `stage_memory` | Stage Add / Update / Delete in the AI Working Context |
| `unstage_memory` | Discard a staged draft (audited) |
| `commit_checkpoint` | Commit staged changes as a Memory Checkpoint |
| `acquire_memory_lock` | Acquire a Memory Edit Lock (default 30-minute TTL) |
| `release_memory_lock` | Release a lock held by your own branch (no `force` over MCP) |
| `diff_branch` | 3-way structural Brain Diff against the Main Brain |
| `rollback_branch` | Roll an AI Variant back to an earlier checkpoint |
| `sync_branch` | Manually sync an AI Variant with the Main Brain; stops on conflicts, never forces |

**Selective Merge and Main Brain creation are not MCP tools.** They stay on
the human paths (REST API and web UI). `rollback_branch`, `unstage_memory`,
and `sync_branch` refuse to act on the Main Brain, `stage_memory` and
`commit_checkpoint` are rejected on the Main Brain by the engine, and every
tool output is framed as untrusted data.

## OpenCode Auto Memory

The optional OpenCode plugin in
[`integrations/opencode`](integrations/opencode) records every completed
top-level OpenCode turn as one memory unit and one Memory Checkpoint on a
dedicated **OpenCode Memory** AI Variant. It captures the visible user prompt,
the assistant's visible response, and tool names/statuses — not reasoning,
tool inputs/outputs, or file contents.

The plugin never writes to the Main Brain. The branch uses `Manual Sync`, so
knowledge reaches the Main Brain only through a human-driven Selective Merge.

```bash
mkdir -p ~/.config/opencode/plugins
cp integrations/opencode/mum-auto-memory.ts ~/.config/opencode/plugins/
```

Restart OpenCode, or touch the file to reload it, then send a prompt. The
plugin creates the branch automatically on the first successful turn. See
[`integrations/opencode/README.md`](integrations/opencode/README.md) for
configuration (`MUM_REPOSITORY`, `MUM_BRANCH`, `MUM_API_URL`, …), payload
rules, and verification steps.

## Memory Search

Memory search (Phase 6) uses a SQLite **FTS5** index, `memory_search_index`
(`unicode61` tokenizer), over **committed** memory units. An `AFTER INSERT`
trigger on `memory_units` keeps it current, and `rebuildSearchIndex()` can
rebuild it from data at any time.

- `searchMemories(db, branchId, query, { limit, includeUncommitted, includeArchived })`
  intersects FTS hits with the branch's **effective** memories, so resolution
  priority (Working Context > Delta Layer > Base Layer) and branch isolation
  are preserved: superseded versions and other branches' deltas never appear.
- Staged drafts are not indexed; with `includeUncommitted` (default `true`)
  they are matched directly. Archived memories are hidden unless
  `includeArchived` is `true`.
- The query is split into word terms (max 16) and each is used as a prefix
  match, so FTS syntax characters never reach `MATCH` raw. Results are ranked
  by number of matched terms, then term frequency (topic_key weighted ×3).
  Default limit 20, max 100. An empty query returns no results.
- Available as `GET /api/branches/:branchId/memories/search?q=...&limit=...`
  and the `search_memories` MCP tool. This is keyword search — there are no
  embeddings or semantic similarity.

## Memory Edit Lock TTL

A Memory Edit Lock locks one `topic_key` per repository: other branches can
still read the topic, but stage and commit on it are rejected.

- Default TTL is 30 minutes; `ttlSeconds` may be 1–86400 (24 hours) on acquire
  and renew.
- Expiry is lazy: expired locks are cleaned up before every lock check (stage,
  commit, acquire, renew, release, list) and audited as `LOCK_EXPIRED`.
- Only the owning branch can renew (`RENEW_EDIT_LOCK`) or release normally.
  A forced release (`force: true`) is a REST-only operator action that records
  the reason and the previous owner.
- The Main Brain cannot acquire branch edit locks.

## Database Migrations

The schema is managed by a versioned migration runner in `src/db/migrations/`
(Phase 10), recorded in the `schema_migrations` table:

| Version | Name | Effect |
| --- | --- | --- |
| 1 | `base_schema` | The 7 core tables and 4 indexes (`IF NOT EXISTS`) |
| 2 | `memory_edit_locks_expires_at` | Adds `expires_at`, backfills NULLs with `acquired_at` + 30 min, adds the expiry index |
| 3 | `memory_search_index_fts5` | FTS5 table, `AFTER INSERT` trigger, one-time index rebuild |

Migrations run automatically when the REST server, MCP server, or seed script
opens the database. Databases created before Phase 10 are **baselined** without
data loss. A database already migrated by a newer release (schema version
higher than this build knows) is refused at startup with an "upgrade MUM"
error. Details: [`docs/OPERATIONS.md`](docs/OPERATIONS.md#database-migrations).

## Testing & CI

```bash
npx tsc --noEmit            # type-check the backend
npm test                    # node --test: 54 tests in 10 files
cd web && npm run build     # tsc -b + vite build
```

These three commands are the verification gate for every change.

GitHub Actions (`.github/workflows/ci.yml`) runs on push and pull request to
`main` on Node 22.16.0 (the `engines` floor) and the latest 22.x: `npm ci` (root and `web/`), `npx tsc --noEmit`,
`npm test`, the web build, and `npm audit --audit-level=high` for root and
`web/`. The workflow is part of the uncommitted Phase 10 work; its first run on
GitHub is still to come.

## Folder Structure

```text
.
├── .github/workflows/ci.yml   GitHub Actions: type-check, test, web build, npm audit
├── src/
│   ├── api/
│   │   ├── server.ts          Express app: auth, CORS, security headers, web/dist
│   │   ├── validation.ts      zod schemas + structured 400 errors
│   │   └── routes/            repositories, branches, memories, locks, audit
│   ├── cli/                   `mum` launcher: mum.ts, config.ts (MUM_HOME, token), update.ts, terminal.ts
│   ├── core/
│   │   ├── canonical-json.ts  deterministic JSON (sorted keys)
│   │   ├── memory-engine.ts   Main Brain, Base + Delta resolver, audit reads
│   │   ├── vcs-engine.ts      branches, working context, checkpoints, locks, sync, rollback
│   │   ├── diff-merge-engine.ts  3-way Brain Diff + Selective Merge
│   │   ├── search-engine.ts   FTS5 memory search
│   │   ├── utils.ts           ids, serialization, audit log writer
│   │   └── security/          secret-redactor, sanitizer, content-guard
│   ├── db/
│   │   ├── connection.ts      open DatabaseSync + PRAGMAs
│   │   ├── schema.ts          initializeDatabase → migration runner
│   │   └── migrations/        001_base_schema, 002_lock_ttl, 003_search_index, runner
│   ├── mcp/mcp-server.ts      MCP server (14 tools, stdio)
│   ├── scripts/seed.ts        Project Nebula demo data
│   └── types/index.ts         core data types
├── web/                       React + Vite UI (App.tsx, BranchGraph, DiffViewerModal)
├── integrations/opencode/     optional OpenCode auto-memory plugin + setup guide
├── tests/                     api, audit, cli, engine, locks, mcp, merge, migrations, search, security
├── docs/                      ARCHITECTURE, EXECUTION_PLAN_PHASE_1_TO_10, CAPABILITIES, OPERATIONS
├── Dockerfile, docker-compose.yml, .dockerignore, .env.example
└── AGENTS.md, CHANGELOG.md, LICENSE
```

## How to Use

This section describes the day-to-day usage flow, which the current engine,
REST API, MCP server, and web UI implement.

### Quick analogy (1 minute)

Imagine you are leading a game development project:

- **Main Brain** = the project's Official Handbook on the main desk. All final
  decisions live there.
- **AI Variant (Branch)** = each specialist's own Work Notebook (programmer,
  researcher, experimenter). Its front page reads: *"Follow everything in the
  Official Handbook v1.0, except what I cross out or add in this notebook."*
- **AI Working Context** = the active Work Desk while the AI is discussing and
  thinking with you.
- **Memory Checkpoint** = a date stamp & progress note every time a piece of
  work is done.
- **Brain Diff** = a comparison page highlighting which parts differ between
  the specialist's notebook and the Official Handbook.
- **Selective Merge** = your decision as project lead to copy the good work
  from a specialist's notebook into the next version of the Official Handbook.

### End-to-end workflow

```text
[1. MAIN BRAIN v1.0] (Center of core facts & rules)
│
├── Create Branch ──► [2. AI VARIANT] (e.g.: Developer AI)
│                          │
│                          ▼
│                   [3. AI WORKING CONTEXT] (Stage Add / Update / Delete)
│                          │
│                          ▼
│                   [4. MEMORY CHECKPOINT] (Commit + reason for change)
│                          │
│                          ▼
│                   [5. BRAIN DIFF] (Compare with Main Brain: Add / Update / Delete / Conflict)
│                          │
│                          ▼
│                   [6. SELECTIVE MERGE] (Pick changes & resolve conflicts)
│                          │
▼                          │
[7. MAIN BRAIN v1.1] ◄─────┘ (Core knowledge updated, v1.0 history stays safe)
│
└── Sync to Other Branches (Follow Main / Pinned Snapshot / Manual Sync)
```

### Step by step

1. **Set up the Main Brain.** Create it with its core memories (REST
   `POST /api/repositories`, or the first-run form in the Web UI). This is
   checkpoint v1.0 and the single source of truth.
2. **Create AI Variants.** Developer AI in *Follow Main* for routine work that
   must stay aligned; Research AI in *Pinned Snapshot* for research on a fixed
   state; Experiment AI in *Manual Sync* for risky trials. A new branch stores
   only a pointer to a Main Brain checkpoint plus its own Delta Layer.
3. **Work and save checkpoints.** Stage changes in the AI Working Context,
   review them, then commit a Memory Checkpoint with a rationale. The checkpoint
   records actor, time, changed memories, rationale, and source origin.
4. **Review the Brain Diff.** In the web UI's Brain Diff viewer (or
   `GET /api/branches/:branchId/diff`), check which items are Add, Update,
   Delete, or Conflict.
5. **Selective Merge.** Pick only the topics you want. For each Conflict choose
   *Keep Main*, *Accept Branch*, *Combine / Edit Manual*, or *Keep Isolated*.
   The Main Brain bumps its minor version (v1.0 → v1.1) without deleting v1.0.
6. **Roll back when needed.** Return a branch to any checkpoint in its lineage.
   Old checkpoints are never deleted, and the rollback is audited. The Main
   Brain itself can also be rolled back on the human path
   (`POST /api/branches/:branchId/rollback`); `rollback_branch` refuses the
   Main Brain over MCP.

### Decision-making cheat sheet

| Situation you are facing | Feature / mode you should use |
| --- | --- |
| Want to try an extreme idea without fear of damaging the main context | Create an Experiment AI branch (Mode: Manual Sync) |
| Want the coding AI to always know the latest project design updates | Use a Developer AI branch (Mode: Follow Main) |
| Want consistent research based on a specific design version | Use a Research AI branch (Mode: Pinned Snapshot) |
| Want to ensure no other AI changes the core rules | Acquire a Memory Edit Lock on that topic |
| Want to know what changed before merging | Open the Brain Diff |
| Only want to take 1 of 5 AI findings into the main memory | Use Selective Merge |
| The AI starts getting confused after several sessions | Roll back to the last healthy Memory Checkpoint |
| Need to find a memory without knowing its exact topic_key | Memory search (REST or `search_memories`) |

## Core Concepts

### Main Brain

The primary knowledge center and *single source of truth* for all AIs and the
project. It cannot be changed directly; new knowledge only enters through
*Selective Merge*.

### AI Variant (Independent AI Branch)

Every AI Variant — Developer AI for coding, Research AI for research,
Experiment AI for trials:

- Inherits the Main Brain's memory through a snapshot reference.
- Evolves independently without harming the stability of the Main Brain.
- Follows Main Brain updates according to its sync mode.
- Proposes changes that a human selectively merges back into the Main Brain.

### AI Working Context

The staging area of a branch. New findings are first recorded as
*uncommitted changes* (one per topic per branch) so they can be reviewed,
unstaged, or committed.

### Memory Checkpoint

An immutable save point that records a set of memory changes together with
their reasons and audit metadata, and supports rollback.

### Memory Edit Lock

Inspired by file locking of binary assets in Plastic SCM. Locks a critical
topic (for example an API contract) so only the owning branch can change it.
Other branches can still read it. Locks expire after a TTL (see
[Memory Edit Lock TTL](#memory-edit-lock-ttl)).

### Brain Diff

A **structural 3-way diff per `topic_key`**: it compares the branch and the
Main Brain against their common ancestor (the branch's base checkpoint), using
Canonical JSON so key order never creates a false difference. Items are
grouped as:

- **Add** — new knowledge that does not exist in the Main Brain.
- **Update** — a revision of an existing memory.
- **Delete** — knowledge archived on the branch (soft-delete).
- **Conflict** — the Main Brain and the branch both changed the same
  `topic_key` with different content since the base.

The diff does not interpret meaning: there are no embeddings or LLM judges, so
contradictory facts stored under different `topic_key`s are not detected.

### Selective Merge & Conflict Resolution

Merging is not "take everything or reject everything". The user picks which
topics enter the Main Brain. A Conflict must have an explicit resolution:

- **Keep Main** — keep the Main Brain fact.
- **Accept Branch** — take the branch version.
- **Combine / Edit Manual** — provide non-empty `manual_content` combining both.
- **Keep Isolated** — leave it divergent, living only in the branch.

All selections are validated before anything is written; a merge that changes
nothing is rejected.

### Sync Modes

| Mode | How it works |
| --- | --- |
| Follow Main | The base pointer advances automatically when the Main Brain changes. Topics where the branch's own draft or delta disagrees with the new Main state are held back as `pending_sync_conflicts` for a human decision. |
| Pinned Snapshot | The branch stays on a specific Main Brain checkpoint; sync is always refused. |
| Manual Sync | The branch only pulls Main Brain updates when sync is triggered explicitly. Use it for independent experiments. |

## Architecture

### 1. Atomic memory unit

| Field | Description |
| --- | --- |
| Memory ID | A permanent identity across versions |
| Version ID / parent | Each version is a new row pointing at the previous one |
| Topic / Key | The subject of the fact (e.g. `rendering_pipeline`, `combat_architecture`) |
| Content | A string or a JSON object |
| Status | `Active`, `Modified`, or `Archived` |
| Origin | Creating branch, checkpoint, actor, timestamp |

### 2. Reference-Based Inheritance

A new branch does not copy the Main Brain's memories. It stores a pointer to a
Main Brain checkpoint and builds its view from layers, in priority order:

1. **AI Working Context** — staged, uncommitted changes (optional).
2. **Delta Layer** — the branch's own committed checkpoints.
3. **Base Layer** — the Main Brain snapshot at the branch's base checkpoint.

An `Archived` delta version hides the base version (no fallback).

### 3. Core architecture pillars

| Pillar | Implemented in |
| --- | --- |
| Unified Memory Engine | `src/core/memory-engine.ts`, SQLite schema + migrations |
| Memory Version Control | `src/core/vcs-engine.ts` (working context, checkpoints, locks, sync, rollback) |
| Brain Diff & Merge | `src/core/diff-merge-engine.ts` (structural 3-way diff, Selective Merge) |
| Memory Search | `src/core/search-engine.ts` (FTS5 keyword search) |
| Security layer | `src/core/security/` (secret redaction, untrusted-data framing, size guard) |
| Universal AI Connectivity | `src/mcp/mcp-server.ts` (MCP) and `src/api/` (REST) |
| Brain Branch Explorer | `web/` (React + Vite) |

### 4. Audit trail

Every mutation is appended to `audit_logs` with actor identity, timestamp,
action type, rationale, source origin, and a diff payload (secrets redacted).
Action types include `INIT_MAIN_BRAIN`, `CREATE_AI_VARIANT`, `STAGE_ADD`,
`STAGE_UPDATE`, `STAGE_DELETE`, `UNSTAGE`, `MEMORY_CHECKPOINT`,
`ACQUIRE_EDIT_LOCK`, `RENEW_EDIT_LOCK`, `RELEASE_EDIT_LOCK`, `LOCK_EXPIRED`,
`CHANGE_SYNC_MODE`, `SYNC_FROM_MAIN`, `SYNC_HELD_FOR_CONFLICT`,
`ROLLBACK_CHECKPOINT`, and `SELECTIVE_MERGE`.

The full design is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Mapping SCM to AI Memory

| SCM Concept | Equivalent in MUM | Role description |
| --- | --- | --- |
| Repository | Main Brain | The center of core facts and project knowledge |
| Workspace | AI Working Context | Where the AI drafts temporary memory changes |
| Branch | AI Variant | A specialist AI's development branch |
| Changeset | Memory Checkpoint | A permanent save point with reasons |
| Lock | Memory Edit Lock | Keeps a critical topic from concurrent edits |
| Merge | Selective Merge | Selectively merging branch changes into the Main Brain |
| Branch Explorer | Brain Branch Explorer | Visual map of branches, checkpoints, and history |

## System Rules

### Project SCM rules

- **One Large Product = One Repository.** All disciplines that build a single
  product live in one repository.
- **Different Products = Separate Repositories.**
- **Separate by product, not by division.**
- **File locking is mandatory for binary assets** that cannot be merged
  automatically.

### AI memory architecture rules

- **The Main Brain is protected** — no direct writes, only Selective Merge.
- **Absolute isolation between branches.**
- **Reference-based inheritance** — no raw duplication of memory.
- **Checkpoints with a clear reason.**
- **Diff before merge.**
- **Merges are selective** — failed experiments stay in their branch.
- **Lock critical memory during major revisions.**
- **Do not delete history** — archive instead (soft-delete).

## Full Example: Unity URP vs HDRP

1. **Main Brain v1.0** contains `rendering_pipeline` = "Unity URP is used as
   the main rendering pipeline."
2. **Developer AI** (*Follow Main*) tests Unity HDRP on its branch. The change
   lives only in its Delta Layer.
3. **Experiment AI** (*Manual Sync*) separately tests a migration to Godot,
   also isolated.
4. Developer AI adds `combat_architecture` and commits the checkpoint
   *"Optimized combat architecture"*.
5. The Brain Diff shows:

   | Topic | Status | Main Brain | Developer AI |
   | --- | --- | --- | --- |
   | `rendering_pipeline` | Conflict (if Main also changed it) or Update | Unity URP | Unity HDRP for a lighting experiment |
   | `combat_architecture` | Add | (not in Main Brain) | New combat architecture notes |

6. The user resolves the rendering topic (for example *Keep Isolated*) and
   merges `combat_architecture`.
7. **Main Brain v1.1** is created; v1.0 stays in history.

The optional **Project Nebula** demo (`npm run seed`, or `mum --demo`) contains
this kind of data (Developer AI, Research AI, Experiment AI, and an active lock
on `core_api_contract`).

## Roadmap

The detailed plan is in
[`docs/EXECUTION_PLAN_PHASE_1_TO_10.md`](docs/EXECUTION_PLAN_PHASE_1_TO_10.md).

| Phase | Name | Status |
| --- | --- | --- |
| 1 | Structural reform & Canonical JSON | Done |
| 2 | Core security layer (secret redaction, injection guard, isolation) | Done |
| 3 | Version control & complete audit (stage/unstage audit, soft-delete, rollback integrity) | Done |
| 4 | Memory Edit Lock TTL (expiry, renew, force release) | Done |
| 5 | Diff / merge / sync hardening | Done |
| 6 | FTS5 memory search | Done |
| 7 | REST API security (token, CORS allowlist, validation) | Done |
| 8 | Least-privilege MCP expansion (14 tools) | Done |
| 9 | Web UI polish (search bar, lock TTL indicator / renew / force-release UI, audit viewer, Diff Viewer refinements, UI token support) | **Pending** |
| 10 | Database migrations, CI, dependency audit, Docker | Done (in the working tree, not yet committed; Docker image and CI run still to be confirmed) |

Known limitations beyond Phase 9: no multi-user accounts (one shared token;
`actor_identity` is a free-form string), keyword search only (no embeddings),
structural diff only, and `node:sqlite` is experimental and single-process.

## Further Documentation

- [`AGENTS.md`](AGENTS.md) — execution rules and the six security invariants.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — architecture blueprint.
- [`docs/EXECUTION_PLAN_PHASE_1_TO_10.md`](docs/EXECUTION_PLAN_PHASE_1_TO_10.md) — phase plan.
- [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md) — what works today, and what does not yet.
- [`docs/OPERATIONS.md`](docs/OPERATIONS.md) — configuration, Docker, migrations, CI.
- [`CHANGELOG.md`](CHANGELOG.md) — change history per phase.

## Contributing

Contributions are welcome. The same principles as the product apply: changes
should have a clear reason, be reviewable through a diff, keep the gate green
(`npx tsc --noEmit`, `npm test`, `cd web && npm run build`), and never weaken
the six invariants.

## License

This project is licensed under the [MIT License](LICENSE).

---

*ONE BRAIN. MANY AI BRAINS.*
