# Operations & Security Configuration — Brain Branch Explorer

This document describes how to configure and operate the `mum` launcher, the
REST server, the MCP server, and the engine: environment variables, Docker / Docker Compose, the
data volume, database migrations, and CI. Terminology follows `../AGENTS.md`.

Requirements: Node.js **22.16 or newer** (`engines.node` in `package.json`).
Earlier 22.x releases ship `node:sqlite` without FTS5; on them migration 003
fails with a clear "requires Node.js 22.16 or newer" error.
All scripts run TypeScript directly with `node --experimental-strip-types`.

| Script | Command | Purpose |
| --- | --- | --- |
| `npm run dev:server` | `node --experimental-strip-types src/api/server.ts` | REST API + built web UI |
| `npm run dev:mcp` | `node --experimental-strip-types src/mcp/mcp-server.ts` | MCP server over stdio |
| `npm run seed` | `node --experimental-strip-types src/scripts/seed.ts` | Project Nebula demo data (idempotent, opt-in) |
| `npm run mum` | `node --experimental-strip-types src/cli/mum.ts` | `mum` launcher from a checkout (see below) |
| `npm run build` | `build:server` + `build:web` | Compiles `src/` to `dist/` (`tsconfig.build.json`) and builds `web/dist`; runs automatically on `npm pack` / `npm publish` (`prepack`) |
| `npm test` | `node --experimental-strip-types --test tests/*.test.ts` | Test suite |

The REST server and the MCP server both run the database migrations. A fresh
database starts **empty**; neither server seeds automatically. Load the demo
explicitly with `npm run seed` or `mum --demo`.

## Environment variables

`.env.example` lists every variable. The Node scripts do **not** load `.env`
files themselves: for local runs, export the variables in your shell. Docker
Compose reads `.env` automatically (see below). Never commit a real `.env`.

### REST API (`npm run dev:server`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `BRAIN_API_TOKEN` | *(empty)* | When set, every `/api/*` endpoint except `GET /api/health` must carry the header `Authorization: Bearer <token>`; without a matching token → `401` with `code: UNAUTHORIZED`. |
| `ALLOWED_ORIGINS` | `http://localhost:5173,http://localhost:4321` | CORS allowlist (comma-separated). Origins not on the list receive no CORS headers. |
| `PORT` | `4321` | HTTP port. |
| `BRAIN_DB_PATH` | `brain.db` | Location of the SQLite file (also used by the MCP server and the seed script). |

> ⚠️ **Unauthenticated mode.** When `BRAIN_API_TOKEN` is **not** set, the
> REST API runs **without authentication** (baseline local behavior) and the
> server prints a warning at startup. This mode is only for trusted local
> machines. Anyone who can reach that port can perform a *Selective
> Merge* into the Main Brain. Always set a token before running the server on
> a shared network or a server.

The token is never written to logs, error responses, or `audit_logs`.
Token comparison uses a constant-time comparison.

Other behavior:

- JSON body limit of 2 MB (`413` with `code: PAYLOAD_TOO_LARGE`).
- Malformed JSON → `400` with `code: MALFORMED_JSON`.
- Input that does not match the schema → `400` with `code: VALIDATION_ERROR` and
  `details[]` containing `path` + `message`.
- Unknown `/api` route → `404` with `code: NOT_FOUND`.
- Security headers: `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`; `x-powered-by` is
  disabled.
- Static assets in `web/dist` are not behind the `/api/*` auth middleware.
  The web UI sends the token as `Authorization: Bearer <token>`. It reads it
  from a `#token=<token>` link (printed by `mum`; for `npm run dev:server`
  open `http://localhost:4321/#token=<BRAIN_API_TOKEN>` once), stores it in
  `localStorage` (`mum.apiToken`), and strips it from the address bar. The URL
  fragment is never sent to the server. Without a stored token the UI's API
  calls receive `401`.

### `mum` launcher (`mum` / `npm run mum`)

Installed globally (`npm install -g <package>`) the command is simply `mum`
(`bin` → `dist/cli/mum.js`). Node cannot strip TypeScript types under
`node_modules`, which is why the published package ships compiled JavaScript.
`src/cli/mum.ts` starts the REST API and the built web UI (`web/dist`, build it
first) with a generated token, prints a sign-in link, and opens the browser.
Subcommands: `mum mcp` (MCP over stdio), `mum token [--rotate]`, `mum update`,
`--help`, `--version`. Options: `-p/--port`, `--host`, `--no-open`,
`--no-update`, `--demo`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `MUM_HOME` | `~/.mum` | Data directory, created with mode `0700`. Holds `config.json` (mode `0600`: `apiToken`, `autoUpdate`, `lastUpdateCheck`) and the default database `brain.db`. |
| `BRAIN_DB_PATH` | `<MUM_HOME>/brain.db` | Overrides the database file for `mum` and `mum mcp`. |
| `BRAIN_API_TOKEN` | generated | Overrides the token stored in `config.json`. `mum` never runs the API unauthenticated. |
| `PORT` / `MUM_HOST` | `4321` / `127.0.0.1` | Listen port and interface (same as `--port` / `--host`). If the port is busy, the next of 20 ports is tried; an already running MUM server is reused. |
| `MUM_NO_OPEN` | *(unset)* | `1` = do not open a browser. |
| `MUM_NO_UPDATE` | *(unset)* | `1` = skip the update check (also `"autoUpdate": false`, `--no-update`; skipped when `CI` is set). |
| `MUM_NO_HYPERLINKS` | *(unset)* | `1` = print the sign-in link as plain text, not as an OSC 8 hyperlink (also off when `CI` is set). |
| `FORCE_HYPERLINK` | *(unset)* | `1` = always emit OSC 8 hyperlinks, even without a TTY. |
| `NO_COLOR` | *(unset)* | Disables ANSI colors. |

Update check: at most once every 12 hours `mum` fetches
`<registry>/<package>/latest`, where `<registry>` is `npm_config_registry`
(default `https://registry.npmjs.org`). A global install is detected from the
on-disk layout (`<prefix>/lib/node_modules/<package>` with `<prefix>/bin/mum`
pointing at it; `npx` caches and project-local installs never count) and is
upgraded with `npm install -g --prefix <prefix> <package>@<version>`, after
which `mum` restarts itself on the new version with the same arguments. If the
install fails (e.g. permissions), `mum` prints the manual command and keeps
running the current version. Otherwise it only prints that a newer version is
available. Network errors are ignored. `mum mcp` never checks for updates
(stdout belongs to the MCP protocol).

The sign-in link contains the token. Treat terminal scrollback and shared
screens accordingly, and rotate with `mum token --rotate` (restart `mum`
afterwards) if it leaks.

### Engine

| Variable | Default | Purpose |
| --- | --- | --- |
| `BRAIN_SECRET_STRICT` | `false` | `true` → memory content containing secret patterns is **rejected** (`SecretDetectedError`) instead of being redacted to `[REDACTED]`. Free text (rationale, descriptions) is always redacted, never rejected. |
| `BRAIN_MAX_MEMORY_BYTES` | `65536` | Size limit for a single memory unit (Canonical JSON, UTF-8). Exceeding it → `MemoryPayloadTooLargeError`. An empty or invalid value uses the default. |

The Memory Edit Lock has a default TTL of 30 minutes (max. 24 hours per
acquire/renew); expired locks are cleaned up *lazily* and recorded as
`LOCK_EXPIRED`. Renew with `POST /api/repositories/:repoId/locks/:topicKey/renew`.

### MCP server (`npm run dev:mcp`)

The MCP server runs over stdio and uses the same `BRAIN_DB_PATH`.
It registers exactly 14 tools (`MCP_TOOL_ALLOWLIST`). MCP tools never provide
*Selective Merge* into the Main Brain nor creation of a Main Brain
(Invariant 6). All tool output is wrapped in *untrusted data framing*
(Invariant 3).

## Docker / Docker Compose

> The image and compose file have not yet been built or run in the project's
> own verification (Docker was not available there). The first
> `docker compose up --build` on a machine with Docker is the confirmation
> step.

### Image (`Dockerfile`)

Three stages on `node:22-bookworm-slim` (override with the `NODE_IMAGE` build
argument):

1. `web-build` — `npm ci` + `npm run build` in `web/`.
2. `deps` — root `npm ci --omit=dev`.
3. `runtime` — production `node_modules`, `src/`, and the built `web/dist`.

Runtime settings: `NODE_ENV=production`, `BRAIN_DB_PATH=/data/brain.db`,
`PORT=4321`, `VOLUME /data`, `EXPOSE 4321`, user `node` (unprivileged). The
command is `node --experimental-strip-types src/api/server.ts` (REST API +
web UI; the MCP server is not started in the container). The healthcheck
calls `GET /api/health` with Node's `fetch`, because the slim image has no
curl.

`.dockerignore` keeps `node_modules`, `web/dist`, `*.db*`, `.env` / `.env.*`
(except `.env.example`), `.git`, `.github`, `tests`, and `docs` out of the
build context, so a local database or secrets are never baked into the image.

### Compose (`docker-compose.yml`)

```bash
cp .env.example .env        # optional; set BRAIN_API_TOKEN
docker compose up --build   # http://localhost:4321
docker compose logs -f brain
docker compose down         # stops the service; the volume is kept
```

- One service, `brain`, image tag `brain-branch-explorer:local`,
  `restart: unless-stopped`, with the same healthcheck as the image.
- Port mapping `127.0.0.1:4321:4321`: localhost only by default, because an
  empty `BRAIN_API_TOKEN` leaves the API unauthenticated. To expose it on other
  interfaces, set `BRAIN_API_TOKEN` in `.env` first, then change the mapping
  (for example `"4321:4321"`), and adjust `ALLOWED_ORIGINS` to the origin the
  browser uses.
- `env_file` points at `.env` with `required: false`, so the file is optional.
  This syntax needs Docker Compose **2.24 or newer**.
- Compose sets `BRAIN_DB_PATH=/data/brain.db` and `PORT=4321` itself, so a
  local `.env` cannot move the database off the volume or change the port.

### Data volume

- All state (Main Brain, AI Variants, checkpoints, locks, audit trail, search
  index) lives in the SQLite database `/data/brain.db` (plus its `-wal` and
  `-shm` files) on the named volume `brain-data`. Compose prefixes the volume
  with the project name; list it with `docker volume ls`.
- `docker compose down` keeps the volume. `docker compose down -v` **deletes**
  it, and with it all memory and audit history.
- On first start with an empty volume the server runs the migrations and
  leaves the database empty. Create the first Main Brain in the Web UI.
- Backup: stop the service (`docker compose stop brain`) so no writes are in
  flight, then copy the whole volume, including the `-wal` and `-shm` files
  (for example with a temporary container that mounts it and writes a tar
  archive).
  Restore into an empty volume the same way before starting the service.

## Database migrations

The schema is created and upgraded by a versioned migration runner
(`src/db/migrations/`), called from `initializeDatabase` → `applySchema` →
`runMigrations`. It runs automatically every time the REST server, MCP server,
or seed script opens the database; there is no separate migrate command.

Bookkeeping table:

```sql
schema_migrations(
  version    INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  applied_at TEXT NOT NULL,
  method     TEXT NOT NULL DEFAULT 'applied' CHECK (method IN ('applied', 'baseline'))
)
```

| Version | Name | What it does |
| --- | --- | --- |
| 1 | `base_schema` | The 7 core tables and 4 indexes, all `IF NOT EXISTS` (`memory_edit_locks` in its pre-Phase-4 shape). |
| 2 | `memory_edit_locks_expires_at` | Adds `memory_edit_locks.expires_at` if missing, sets NULL values to `acquired_at` + 30 minutes, creates `idx_memory_edit_locks_expiry`. |
| 3 | `memory_search_index_fts5` | Creates the FTS5 table `memory_search_index`, the `AFTER INSERT` trigger `memory_units_search_ai`, and rebuilds the index once from `memory_units`. |

Behavior:

- **Fresh database:** versions 1–3 are run and recorded as `applied`.
- **Each step is atomic:** every migration runs in its own `BEGIN IMMEDIATE`
  transaction together with its `schema_migrations` row. A failing migration
  rolls back and is not recorded. A recorded version is never run again, so
  repeated starts apply nothing.
- **Legacy database (baseline):** a database that already has engine tables but
  no `schema_migrations` (created before Phase 10) is inspected. The longest
  leading run of migrations whose objects already exist is recorded as
  `baseline` without running them; the rest are applied. Baseline checks:
  001 needs all 7 tables and 4 indexes; 002 needs the `expires_at` column, the
  expiry index, and no NULL `expires_at`; 003 needs the FTS table and trigger.
- **Data safety:** migrations only add tables, columns, indexes, and triggers,
  fill NULL values, or rebuild the derived FTS index. They never drop or rewrite
  user data.
- **Concurrency:** connections use `PRAGMA busy_timeout = 5000`, and
  `BEGIN IMMEDIATE` takes the write lock up front, so the REST and MCP servers
  can start against the same file.
- **Database from a newer release:** if `schema_migrations` holds a version
  higher than this build knows (for example after rolling back the Docker image
  or the package), startup fails with `Database schema vN is newer than this
  build supports (vM); upgrade MUM ...` before anything is applied.
- Inspect the state with `listSchemaMigrations(db)` (exported from
  `src/db/schema.ts`) or `SELECT * FROM schema_migrations`.
- Adding a migration: append a new file with the next version number to
  `MIGRATIONS` in `src/db/migrations/index.ts`. Never renumber or edit a
  migration that has shipped.

Back up the database file (with its `-wal` and `-shm` files, or after stopping
the server) before upgrading to a version with new migrations.

## CI

`.github/workflows/ci.yml` (job `verify`) runs on push and pull request to
`main`, on `ubuntu-latest` with a Node matrix of `22.16.0` (the `engines.node`
floor) and the latest `22.x`, and npm caching for both lockfiles:

1. `npm ci` (root) and `npm ci` (`web/`)
2. `npx tsc --noEmit`
3. `npm test`
4. `npm run build` (`web/`)
5. `npm audit --audit-level=high` (root) and (`web/`)

The workflow has read-only `contents` permission, a 15-minute timeout, and
cancels superseded runs on the same ref. The same three gate commands
(`npx tsc --noEmit`, `npm test`, `cd web && npm run build`) must pass locally
before every change. The workflow is part of the uncommitted Phase 10 work, so
its first green run on GitHub (which also confirms the Node 22.16 floor) is still
pending.
