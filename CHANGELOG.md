# Changelog

All notable changes to this project are recorded in this file.
The format follows Keep a Changelog, and the project is still a prototype.

## [1.0.0] — First npm release (`mum-ai`)

### Changed

- The npm package is named `mum-ai`; the command stays `mum`.

### Fixed

- Rollback from the Lineage View ran on one click and silently discarded
  uncommitted Working Context drafts; it now asks for confirmation, and both
  rollback dialogs say how many drafts will be lost. Only checkpoints in the
  branch's HEAD lineage are offered.
- Staging a number, boolean or JSON array failed with `400` (and an uncaught
  error from Quick Stage); such input is now stored as text.
- Layout: below 1200 px the graph, timeline and inspector were drawn on top
  of each other. The page now scrolls, the graph scales to fit, and the top
  bar fits on phones.
- Switching Main Brain kept the previous repository's branch filters.
- A rejected token on the sign-in screen gave no feedback; an unreachable
  server showed the "create your first Main Brain" form; a sign-in link
  pasted into an open tab was ignored.
- Slow responses can no longer overwrite the data of a newer selection.
- The Audit Trail stopped auto-refreshing after 50 events.
- Removed the made-up "512 KB" memory budget; corrected the storage path in
  Settings and the source-checkout MCP snippet; added a favicon.

## [OpenCode Auto Memory] — Unreleased

### Added

- `integrations/opencode/mum-auto-memory.ts` — optional OpenCode V2 plugin
  that captures every completed top-level turn as one memory unit and one
  Memory Checkpoint on the **OpenCode Memory** AI Variant:
  - visible user prompt, visible assistant response, session metadata, and
    tool names/statuses (not reasoning, tool inputs/outputs, or files);
  - compaction-aware: after an OpenCode compaction the summary is stored as the
    prompt (`message.compacted: true`) instead of dropping the turn;
  - per-session cursor in OpenCode plugin storage, so only new turns are saved;
  - subagent sessions are skipped;
  - MUM REST calls retry network errors and HTTP 5xx three times;
  - payloads are kept below 56 KiB before MUM's own 64 KiB guard runs;
  - Main Brain is never written directly; the branch uses `Manual Sync`.
- `integrations/opencode/README.md` — installation, configuration, payload
  rules, verification, and uninstall.
- README section **OpenCode Auto Memory** and `integrations` in the npm
  `files` allowlist.

### Verified

- End to end against OpenCode `v2.5.1` and MUM `1.0.0`: three completed turns
  created three checkpoints on `OpenCode Memory`, one turn included a `shell`
  tool call, the Main Brain stayed unchanged, and no staged drafts remained.

## [Phase 10] — Unreleased (working tree, not yet committed)

### Added

- `src/db/migrations/` — versioned schema migrations with a runner:
  - `schema_migrations(version, name, applied_at, method)` with
    `method` `applied` or `baseline`
  - `001_base_schema` (7 tables + 4 indexes), `002_lock_ttl`
    (`memory_edit_locks_expires_at`: column, backfill `acquired_at` + 30 min,
    expiry index), `003_search_index` (`memory_search_index_fts5`: FTS5
    table, trigger, one-time rebuild)
  - each migration runs in its own `BEGIN IMMEDIATE` transaction with its
    bookkeeping row; recorded versions never run again
  - legacy databases are baselined: the leading migrations already present
    are recorded as `baseline`, the rest are applied; no data is dropped
  - new exports `runMigrations`, `listSchemaMigrations`, `MIGRATIONS`
  - the runner refuses a database whose `schema_migrations` holds a version
    newer than this build knows ("Database schema vN is newer than this
    build supports (vM); upgrade MUM"), e.g. after an image rollback
  - migration 003 fails with a clear "requires Node.js 22.16 or newer"
    error when `node:sqlite` lacks FTS5
- `tests/migrations.test.ts` — 7 tests (fresh, repeated init, pre-Phase-4,
  Phase 4 and Phase 6 databases, failing migration rollback, database from
  a newer release).
- `mum` launcher (`src/cli/mum.ts`, `config.ts`, `update.ts`,
  `terminal.ts`; `npm run mum`): starts the REST API + built web UI on
  `127.0.0.1:4321` with a generated bearer token kept in
  `<MUM_HOME>/config.json` (`MUM_HOME` default `~/.mum`, file mode `0600`),
  prints a `#token=` sign-in link (OSC 8 hyperlink; `MUM_NO_HYPERLINKS`,
  `FORCE_HYPERLINK`) and opens the browser; subcommands `mcp`,
  `token [--rotate]`, `update`; npm update check at most every 12 hours
  (`MUM_NO_UPDATE=1` to skip). `tests/cli.test.ts` — 6 tests.
- npm packaging: `bin` `mum` → `dist/cli/mum.js`, `files` (dist, web/dist,
  README, LICENSE, .env.example), `npm run build` (`tsconfig.build.json`
  with `rewriteRelativeImportExtensions`, plus the web build) wired to
  `prepack`. Verified with `npm pack` + `npm install -g` into a temporary
  prefix (server, auth, UI and `mum mcp` from the installed package).
- Auto-update: honors `npm_config_registry`, detects a global install from
  the on-disk layout (npm masks secret-looking path segments in
  `npm root -g` output) and upgrades into the same prefix, then restarts.
  Verified end to end with a local test registry (1.0.0 → 1.0.1).
- Web UI (`web/src/api.ts`): reads the API token from a `#token=` link,
  stores it in `localStorage`, strips it from the address bar, and sends
  `Authorization: Bearer` on every API call.
- `.github/workflows/ci.yml` — push / pull request to `main`, Node matrix
  `22.16.0` (engines floor) and latest `22.x`:
  `npm ci` (root + web), `npx tsc --noEmit`, `npm test`, web build,
  `npm audit --audit-level=high` (root + web).
- `Dockerfile` (3 stages on `node:22-bookworm-slim`, user `node`,
  `/data` volume, port 4321, healthcheck via node `fetch`),
  `.dockerignore`, `docker-compose.yml` (service `brain`, volume
  `brain-data`, port bound to `127.0.0.1`), `.env.example`.

### Changed

- `src/db/schema.ts` hands off to the migration runner;
  `initializeDatabase`, `applySchema`, `rebuildSearchIndex` and
  `DEFAULT_LOCK_TTL_MINUTES` keep their names and signatures.
- `src/db/connection.ts` adds `PRAGMA busy_timeout = 5000`.
- zod 3.25.76 → 4.6.7 and `@modelcontextprotocol/sdk` range
  `^1.12.0` → `^1.32.2`; `z.record(z.unknown())` became
  `z.record(z.string(), z.unknown())` and validation error paths are
  stringified (`src/api/validation.ts`, `src/mcp/mcp-server.ts`).
- `package.json` adds `engines.node: >=22.16` (22.13–22.15 ship
  `node:sqlite` without FTS5, which migration 003 needs).
- Documentation translated to English and brought in line with the code:
  `README.md`, `docs/CAPABILITIES.md`, `docs/OPERATIONS.md`,
  `docs/ARCHITECTURE.md`, `docs/EXECUTION_PLAN_PHASE_1_TO_10.md`,
  `CHANGELOG.md`, and a current-status note in `AGENTS.md`.

### Security

- `npm audit`: root went from 1 high (zod, GHSA-mrhx-c7xc-m3w5) to
  0 vulnerabilities; web stays at 0.

### Notes

- Gate: `tsc --noEmit` passes, 54 tests pass (41 + 7 migrations + 6 CLI),
  web build passes,
  verified on Node v26.15.0. A copy of a real pre-Phase-4 database migrated
  with every row kept (1 baseline, 2–3 applied).
- Not yet verified: the Docker image has not been built or run, and the
  scripts have not been run on Node 22 locally (the first CI run will
  confirm the `engines >=22.16` floor).

## [Phase 9] — Pending (skipped for now)

- Web UI polish is intentionally skipped for now by the owner's decision
  and is **not** implemented: UI search bar on the FTS5 endpoint, lock TTL
  indicator / renew / force-release UI, audit viewer, Brain Diff viewer
  polish. (Sending the API token from the UI landed with the `mum`
  launcher in Phase 10, see above.)

## [Phase 8] — 2026-12-14

### Added

- MCP tools `search_memories`, `unstage_memory` (audited `UNSTAGE`) and
  `sync_branch` (manual trigger, never forces past conflicts):
  14 tools in total, listed in `MCP_TOOL_ALLOWLIST`.
- `createMcpServer(db)` is exported; the stdio entrypoint only runs when
  the file is executed directly.
- `tests/mcp.test.ts` — 6 integration tests via `InMemoryTransport`.

### Changed

- Every MCP tool output is wrapped in untrusted-data framing.
- `rollback_branch`, `unstage_memory` and `sync_branch` refuse the Main
  Brain over MCP (rollback of the Main Brain was previously reachable from
  MCP).

### Notes

- Selective Merge and Main Brain / repository creation remain unavailable
  over MCP. 41 tests pass.
- Commit: `00e7400 feat(fase-8): MCP least-privilege expansion`

## [Phase 7] — 2026-12-14

### Added

- `BRAIN_API_TOKEN`: Bearer auth on `/api/*` except `GET /api/health`,
  constant-time comparison, `401` without echoing tokens; unset = local
  unauthenticated mode with a startup warning.
- CORS allowlist from `ALLOWED_ORIGINS` (default
  `http://localhost:5173`, `http://localhost:4321`); `nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`;
  `x-powered-by` disabled.
- `src/api/validation.ts` — zod validation on every route: structured
  `400 { error, code: VALIDATION_ERROR, details[] }`; malformed JSON →
  `400`, oversized body → `413`, unknown `/api` route → JSON `404`.
- `createApp(db, { apiToken, allowedOrigins })` for tests.
- `docs/OPERATIONS.md` — environment variables and the
  unauthenticated-mode warning.

### Notes

- The 2 MB body limit is kept. API tests grow to 5 (35 tests in total).
- Commit: `f95f2d8 feat(fase-7): REST API token auth, CORS allowlist and strict input validation`

## [Phase 6] — 2026-12-14

### Added

- `memory_search_index` (SQLite FTS5, `unicode61`) fed by an
  `AFTER INSERT` trigger on `memory_units` (committed units only);
  `rebuildSearchIndex()`; existing databases are backfilled once.
- `src/core/search-engine.ts` — `searchMemories(db, branchId, query,
  { limit, includeUncommitted, includeArchived })` over the branch's
  effective memories (Working Context > Delta > Base, isolation kept);
  staged drafts matched directly; ranked by matched terms, then term
  frequency; query terms tokenized so FTS syntax never reaches `MATCH`.
- `GET /api/branches/:branchId/memories/search?q=&limit=` with
  `data_trust`.
- `tests/search.test.ts` — 5 tests.

### Notes

- Keyword search only, no embeddings. 31 tests pass.
- Commit: `298166a feat(fase-6): SQLite FTS5 memory search over effective branch knowledge`

## [Phase 5] — 2026-12-14

### Changed

- `memoryStateEquals`: Canonical JSON plus archived/live comparison used
  by the 3-way diff and sync; key order or the Active/Modified label no
  longer create a false Update/Conflict. The diff stays structural per
  `topic_key`.
- `selectiveMergeToMain` validates all selections before writing: known
  resolution literal, no duplicate topics, `Combine / Edit Manual`
  requires non-empty `manual_content`, `manual_content` only with Combine;
  a merge that changes nothing is rejected (no empty version bump).
- The next Main Brain version is above the highest label ever used, so a
  merge after a Main Brain rollback never duplicates a version label.
- Follow Main sync holds back only topics where the branch's draft/delta
  disagrees with Main's new state; the merged branch is no longer held by
  its own merge.

### Added

- `tests/merge.test.ts` — 4 scenario tests (26 tests in total).
- Commit: `f4f5e47 feat(fase-5): harden 3-way diff, selective merge validation and Follow Main sync`

## [Phase 4] — 2026-12-14

### Added

- `memory_edit_locks.expires_at` (idempotent `ALTER` + backfill
  `acquired_at` + 30 min for older databases; no data dropped).
- `acquireMemoryLock` accepts `ttlSeconds` (default 1800, max 86400).
- `expireStaleLocks` runs before every lock check (stage, commit, acquire,
  renew, release, list) and audits `LOCK_EXPIRED`.
- `renewMemoryLock` (owner only, audited `RENEW_EDIT_LOCK`).
- REST: `ttlSeconds` on acquire,
  `POST /api/repositories/:repoId/locks/:topicKey/renew`, `reason` on
  release.
- `tests/locks.test.ts` — 5 tests (22 tests in total).

### Changed

- Forced release (`force: true`) records the reason and the previous owner.
- Commit: `5830bac feat(fase-4): Memory Edit Lock TTL with lazy expiration, renew and force release`

## [Phase 3] — 2026-12-14

### Added

- `stageMemoryChange` writes `STAGE_ADD` / `STAGE_UPDATE` /
  `STAGE_DELETE` in the same transaction as the draft, including overwrites
  (`replaced_previous_operation`, `content_sha256`, redacted content).
- `unstageMemoryChange(db, branchId, topicKey, { actorIdentity, rationale })`
  records `UNSTAGE`; REST unstage passes `actorIdentity` through.
- `tests/audit.test.ts` — 5 tests, including a codebase scan proving there
  is no `DELETE FROM memory_units` / `checkpoints` (17 tests in total).

### Changed

- `rollbackBranch` records which uncommitted drafts it cleared.
- Audit trail ordering gets a `rowid` tiebreak for same-millisecond events.
- Commit: `0cfeb97 feat(fase-3): audit stage/unstage and verify soft-delete & rollback integrity`

## [Phase 2] — 2026-12-14

### Added

- `src/core/security/secret-redactor.ts` — detects private key blocks,
  OpenAI / Anthropic / Google / AWS keys, GitHub tokens, Bearer tokens,
  password/secret/token/api_key assignments and sensitive JSON keys;
  redacts to `[REDACTED]` or rejects in strict mode
  (`BRAIN_SECRET_STRICT=true`). Findings never carry the secret value.
- `src/core/security/sanitizer.ts` — untrusted-data framing for AI-facing
  output and a per-unit payload size limit (64 KiB,
  `BRAIN_MAX_MEMORY_BYTES`).
- `src/core/security/content-guard.ts` — single engine boundary used by
  stage, commit, Main Brain creation and Selective Merge
  `manual_content`; rationale/description text and audit entries are
  redacted too.
- `tests/security.test.ts` — 7 tests (12 tests in total).

### Changed

- Pinned checkpoints must belong to the Main Brain; Base Layer resolution
  is restricted to the Main Brain lineage.
- MCP `read_memory` / `list_memories` / `diff_branch` output is framed;
  REST memories and diff responses carry an additive `data_trust` marker.
- Commit: `eadf2a3 feat(fase-2): secret redactor, prompt-injection guard, stricter isolation`

## [Phase 1] — 2026-12-14

### Added

- `src/core/canonical-json.ts` — deterministic JSON serialization
  (object keys sorted recursively, array order preserved).
- `src/db/connection.ts` — opening `DatabaseSync` + PRAGMAs
  (`foreign_keys`, `journal_mode = WAL`), extracted from `schema.ts`.
- `src/api/routes/` — per-resource REST handlers: repositories,
  branches, memories, locks, audit; the 18 endpoints remain the same.

### Moved

- `src/engine/phase1-foundation.ts` → `src/core/memory-engine.ts`
- `src/engine/phase2-vcs.ts` → `src/core/vcs-engine.ts`
- `src/engine/phase3-diff-merge.ts` → `src/core/diff-merge-engine.ts`
- `src/engine/utils.ts` → `src/core/utils.ts`
- `src/server.ts` → `src/api/server.ts`
- `src/mcp-server.ts` → `src/mcp/mcp-server.ts`
- `src/seed.ts` → `src/scripts/seed.ts`
- `src/types.ts` → `src/types/index.ts`
- `FITUR-YANG-SUDAH-BISA.txt` → `docs/CAPABILITIES.md`
- The contents of the root `ARCHITECTURE.md` were reconciled into
  `docs/ARCHITECTURE.md`, and the root file was then deleted.

### Changed

- All relative imports in `src/` and `tests/` point to the new paths.
- `package.json` scripts: `dev:server`, `dev:mcp`, `seed`.
- `serializeContent` uses Canonical JSON; the `contentEquals`
  comparison is likewise deterministic without rewriting existing data.
- `.gitignore` adds `*.tsbuildinfo`; `web/tsconfig.tsbuildinfo`
  was removed from git.
- Document links (`AGENTS.md`, `docs/ARCHITECTURE.md`,
  `docs/EXECUTION_PLAN_PHASE_1_TO_10.md`, `docs/CAPABILITIES.md`)
  updated to the new locations.

### Notes

- The 7-table schema, REST response shapes, the list of 11 MCP tools, the
  seed contents, and UI behavior are unchanged. Phase 1 gate: `tsc --noEmit`
  passes, 5 tests pass, web build passes.
- Commit: `5fbf34f feat(fase-1): restructure modules and add canonical JSON`

## [Phase 1–10 Blueprint] — 2026-12-14

### Added

- `AGENTS.md` (root) — execution contract for AI coding agents
  (Neon & Hydrogen):
  - 1 phase per session; skipping ahead to another phase before the gate
    passes is forbidden
  - mandatory gate: `npx tsc --noEmit`, `npm test`,
    `cd web && npm run build`
  - 6 absolute security invariants: zero direct write to Main Brain,
    strict branch isolation, prompt injection & poisoning guard,
    secret redaction, immutable audit trail & soft-delete,
    least privilege MCP
- `docs/ARCHITECTURE.md` — complete architecture blueprint:
  - target folder structure (`src/core`, `src/db`, `src/api`, `src/mcp`,
    `src/scripts`, `src/types`, `web/`, `tests/`, `.github/workflows/`)
  - SCM → AI Memory mapping (Repository→Main Brain, Branch→AI Variant,
    Changeset→Memory Checkpoint, Lock→Memory Edit Lock,
    Merge→Selective Merge, etc.)
  - 7-table SQLite schema design, Base Layer + Delta Layer +
    Working Context inheritance, and Canonical JSON Serialization
  - current API/MCP/UI surface (18 REST endpoints, 11 MCP tools)
  - 6-layer security architecture for the database, engine, REST API,
    and MCP server, with a strict separation between baseline and target
    state
- `docs/EXECUTION_PLAN_PHASE_1_TO_10.md` — Phase 1–10 execution blueprint,
  each phase with its goal, technical tasks, security rules/prohibitions,
  and Definition of Done:
  1. Repo structure reform & Canonical JSON
  2. Security by design at the engine level (secret redactor + sanitizer)
  3. Complete audit trail for working context & rollback
  4. Memory Edit Lock TTL / auto-expire
  5. Hardening of 3-way diff, selective merge, and synchronization
  6. SQLite FTS5 memory search + search endpoint
  7. REST API security (`BRAIN_API_TOKEN` token, CORS allowlist,
     input validation)
  8. MCP expansion to 14 tools with a least-privilege gate
  9. Web UI polish (search, TTL indicator, audit viewer, Diff Viewer)
  10. Database migrations, GitHub Actions CI, dependency audit, Docker

### Notes

- This change is documentation only: there are no changes to
  `src/`, `web/`, `tests/`, or `package.json`.
- The features named in the blueprint (Canonical JSON, redaction, auth,
  FTS5, lock TTL, 3 new MCP tools, migrations, CI, Docker) are per-phase
  targets and are not implemented until their respective phase is complete.
- Commit: `becb852 docs: add architecture blueprint and phase 1-10 execution plan`

## [Initial Prototype] — 2026-12-13

### Added

- Brain Branch Explorer application (Phase 1–4): memory & VCS engine
  (protected Main Brain, isolated branches, working context,
  checkpoints, edit locks, rollback), 3-way Brain Diff & selective merge,
  REST API with 18 endpoints, MCP server with 11 tools, React+Vite Web UI,
  Project Nebula demo seed, and initial tests (5 tests passing)
- `README.md` expanded into documentation of concepts, architecture,
  and a usage guide (486 lines)
- `FITUR-YANG-SUDAH-BISA.txt` — summary of the capabilities available
  in the repo at that time

### Changed

- Project license changed from Apache-2.0 to MIT
