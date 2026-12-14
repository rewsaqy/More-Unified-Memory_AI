================================================================================
MUM / BRAIN BRANCH EXPLORER - SUMMARY OF CURRENT CAPABILITIES
================================================================================
Repo        : rewsaqy/More-Unified-Memory_AI
State       : Phases 1-8 committed (last commit 00e7400, feat(fase-8));
              Phase 10 implemented in the working tree (not yet committed);
              Phase 9 (web UI polish) PENDING.
License     : MIT
Stack       : TypeScript + Node.js >= 22.16 (node:sqlite with FTS5, --experimental-strip-types)
              + Express 5 + MCP SDK 1.32 + zod 4 (backend)
              React 19 + Vite 6 (web UI)
Status      : Working, verified prototype
              - npx tsc --noEmit: passes (strict)
              - npm test: 54 tests pass, 0 fail (13 suites, 10 files)
              - cd web && npm run build: passes (tsc -b + vite build)
              - verified locally on Node v26.15.0; Node 22 is covered by CI
                (.github/workflows/ci.yml), whose first run is still pending
              - Docker image defined but not yet built/run in verification

This document summarizes the ACTUAL capabilities present in the code today.
It is not a plan. Planned-but-missing work is listed in section 13.
How to run: see README.md (Quick Start, Docker) and docs/OPERATIONS.md.

================================================================================
1. ENGINE - DATA FOUNDATION (src/core/memory-engine.ts)
================================================================================
[x] Create a Main Brain repository (createMainBrain): repository row with
    version v1.0, a protected Main Brain branch (is_main), the initial
    checkpoint and initial memories, in one transaction.
[x] Atomic memory units: permanent memory_id, unique version_id per version,
    parent_version_id, topic_key, content (string or JSON object), status
    (Active / Modified / Archived), actor, checkpoint, timestamp, origin.
[x] Append-only history: an update creates a new version row; checkpoints
    are only appended; delete = soft-delete (Archived).
[x] Reference-Based Inheritance: a branch stores only base_checkpoint_id plus
    its own Delta Layer; it never copies the Main Brain's memories.
[x] Read resolution in priority order: AI Working Context (staged) ->
    Delta Layer (branch checkpoints) -> Base Layer (Main Brain snapshot).
    An Archived delta hides the base version. Options includeUncommitted
    and includeArchived. Base resolution is restricted to the Main Brain
    lineage (resolveMainSnapshot).
[x] resolveMemory, listEffectiveMemories, getCheckpointHistory,
    getAuditTrail.
[x] Canonical JSON (src/core/canonical-json.ts): object keys sorted
    recursively, array order kept; used for serialization and comparison.

================================================================================
2. ENGINE - VERSION CONTROL (src/core/vcs-engine.ts)
================================================================================
[x] Create AI Variants with sync mode Follow Main / Pinned Snapshot /
    Manual Sync; optional pinnedCheckpointId, which must be a Main Brain
    checkpoint.
[x] AI Working Context: stageMemoryChange (Add / Update / Delete, one draft
    per topic per branch, upsert on re-stage), listWorkingContext,
    unstageMemoryChange.
[x] Memory Checkpoint: commitCheckpoint commits all staged changes or only
    selected topicKeys; sequential branch labels (e.g. developer-ai-cp.1);
    committed drafts are cleared; Delete becomes Archived.
[x] Sync: Follow Main advances automatically and holds back only topics
    where the branch's own draft/delta disagrees with the new Main state
    (pending_sync_conflicts); Pinned Snapshot never syncs; Manual Sync only
    on an explicit trigger; forceAdvanceOnConflict available on REST;
    setSyncMode at any time. After a Selective Merge, Follow Main branches
    try to sync automatically.
[x] Rollback: rollbackBranch moves the head to any checkpoint in the branch
    lineage (or its base); clears the working context by default and audits
    which drafts were cleared; old checkpoints are never deleted. The Main
    Brain can be rolled back via the engine/REST (not via MCP).

================================================================================
3. SECURITY (src/core/security/, enforced in the engine)
================================================================================
[x] Invariant 1 - Zero Direct Write to Main Brain: stage and commit on the
    Main Brain are rejected; Main Brain content changes only through
    Selective Merge.
[x] Invariant 2 - Strict Branch Isolation: a branch sees only Base Layer +
    its own Delta + its own Working Context; tests prove no cross-branch
    leak (also in search).
[x] Invariant 3 - Prompt Injection & Poisoning Guard (sanitizer.ts): every
    MCP tool output is wrapped in an escape-proof <untrusted_memory_data>
    frame with a notice; REST memories, search and diff responses carry a
    data_trust marker; per-unit size limit (BRAIN_MAX_MEMORY_BYTES, default
    65536 bytes) -> MemoryPayloadTooLargeError.
[x] Invariant 4 - Secret Redaction (secret-redactor.ts, content-guard.ts):
    detects private key blocks, Anthropic / OpenAI / Google API keys, AWS
    access key IDs, GitHub tokens, Bearer tokens, password/secret/token/
    api_key-style assignments, and sensitive JSON keys. Values become
    [REDACTED]; BRAIN_SECRET_STRICT=true rejects instead
    (SecretDetectedError, message never contains the secret). One boundary
    used by stage, commit, Main Brain creation and merge manual_content.
    Free text (rationale, descriptions) is always redacted; the audit log
    writer redacts as well.
[x] Invariant 5 - see section 4.
[x] Invariant 6 - see section 9.

================================================================================
4. AUDIT TRAIL & SOFT-DELETE
================================================================================
[x] Every mutation is appended to audit_logs (actor, timestamp, action type,
    rationale, source origin, diff payload). Action types:
    INIT_MAIN_BRAIN, CREATE_AI_VARIANT, STAGE_ADD, STAGE_UPDATE,
    STAGE_DELETE, UNSTAGE, MEMORY_CHECKPOINT, ACQUIRE_EDIT_LOCK,
    RENEW_EDIT_LOCK, RELEASE_EDIT_LOCK, LOCK_EXPIRED, CHANGE_SYNC_MODE,
    SYNC_FROM_MAIN, SYNC_HELD_FOR_CONFLICT, ROLLBACK_CHECKPOINT,
    SELECTIVE_MERGE.
[x] Staging writes its audit row in the same transaction as the draft,
    including overwrites (replaced_previous_operation, content_sha256).
[x] Audit ordering has a rowid tiebreak for same-millisecond events.
[x] A test scans the codebase to prove there is no DELETE FROM memory_units
    or checkpoints. The only row deletions are discarded working-context
    drafts and released/expired locks, both audited.

================================================================================
5. MEMORY EDIT LOCKS
================================================================================
[x] acquireMemoryLock locks one topic_key per repository; other branches can
    read but are rejected on stage and commit (checked on both).
[x] TTL: default 30 minutes, ttlSeconds 1-86400 on acquire and renew
    (expires_at column).
[x] Lazy expiration before every lock check (stage, commit, acquire, renew,
    release, list), audited as LOCK_EXPIRED.
[x] renewMemoryLock: owner only.
[x] releaseMemoryLock: owner, or force=true (REST only) recording the reason
    and previous owner. The Main Brain cannot acquire branch locks.

================================================================================
6. DIFF, MERGE & SYNC (src/core/diff-merge-engine.ts)
================================================================================
[x] 3-way Brain Diff (computeBranchDiff): STRUCTURAL comparison per
    topic_key of base (the branch's base checkpoint), Main Brain, and
    branch, using Canonical JSON. Categories Add / Update / Delete /
    Conflict with summary counts and base/Main/branch snapshots. Key order
    and the Active/Modified label never create a false Update/Conflict.
    It does not interpret meaning (no embeddings, no LLM judge).
[x] Selective Merge (selectiveMergeToMain): only selected topics; new Main
    Brain checkpoint and minor version bump (v1.0 -> v1.1) without deleting
    history; transactional and audited.
[x] Validation before any write: non-empty topic_key, no duplicate topics,
    resolution must be one of Keep Main / Accept Branch /
    Combine / Edit Manual / Keep Isolated, Combine requires non-empty
    manual_content, manual_content only with Combine, Conflict items need a
    resolution, and a merge that changes nothing is rejected.
[x] The next Main version is above the highest label ever used, so a merge
    after a Main Brain rollback never reuses a version label.

================================================================================
7. MEMORY SEARCH (src/core/search-engine.ts)
================================================================================
[x] SQLite FTS5 index memory_search_index (unicode61) over COMMITTED memory
    units, kept current by an AFTER INSERT trigger; rebuildSearchIndex()
    rebuilds it from data.
[x] searchMemories(db, branchId, query, { limit, includeUncommitted,
    includeArchived }) returns only the branch's effective memories
    (Working > Delta > Base, isolation kept); staged drafts are matched
    directly; Archived hidden by default.
[x] Query tokenized into at most 16 prefix terms (FTS syntax never reaches
    MATCH raw); ranking by matched terms, then term frequency (topic_key
    x3); default limit 20, max 100; empty query -> no results.
[x] Keyword search only: no embeddings or semantic similarity.

================================================================================
8. REST API (src/api/) - 20 ENDPOINTS
================================================================================
  GET    /api/health                                      (always public)
  GET    /api/repositories
  POST   /api/repositories                                (create Main Brain)
  GET    /api/repositories/:repoId/overview
  POST   /api/repositories/:repoId/branches               (create AI Variant)
  GET    /api/branches/:branchId/memories
  GET    /api/branches/:branchId/memories/search          (?q=&limit=)
  GET    /api/branches/:branchId/working-context
  POST   /api/branches/:branchId/working-context          (stage)
  DELETE /api/branches/:branchId/working-context/:topicKey (unstage)
  POST   /api/branches/:branchId/checkpoints              (commit)
  POST   /api/branches/:branchId/rollback
  PATCH  /api/branches/:branchId/sync-mode
  POST   /api/branches/:branchId/sync
  GET    /api/branches/:branchId/diff
  POST   /api/branches/:branchId/merge                    (Selective Merge)
  POST   /api/repositories/:repoId/locks                  (acquire, ttlSeconds)
  POST   /api/repositories/:repoId/locks/:topicKey/renew  (renew)
  DELETE /api/repositories/:repoId/locks/:topicKey        (release / force)
  GET    /api/repositories/:repoId/audit                  (?branchId=)

[x] Bearer token auth when BRAIN_API_TOKEN is set (all /api/* except
    GET /api/health), constant-time comparison, 401 UNAUTHORIZED without
    echoing tokens. Unset = unauthenticated local mode with a startup
    warning.
[x] CORS allowlist (ALLOWED_ORIGINS, default http://localhost:5173 and
    http://localhost:4321).
[x] zod validation on every route -> 400 VALIDATION_ERROR with details[];
    malformed JSON -> 400 MALFORMED_JSON; > 2 MB -> 413 PAYLOAD_TOO_LARGE;
    unknown /api route -> 404 NOT_FOUND; no stack traces.
[x] Security headers (nosniff, X-Frame-Options DENY, no-referrer);
    x-powered-by disabled.
[x] Serves web/dist as static files when it exists.

================================================================================
9. MCP SERVER (src/mcp/mcp-server.ts) - 14 TOOLS, STDIO
================================================================================
  list_main_brains, list_ai_variants, create_ai_variant, read_memory,
  list_memories, search_memories, stage_memory, unstage_memory,
  commit_checkpoint, acquire_memory_lock, release_memory_lock,
  diff_branch, rollback_branch, sync_branch

[x] Exactly the tools in MCP_TOOL_ALLOWLIST (tested).
[x] Selective Merge and Main Brain creation are NOT MCP tools; they stay on
    the human paths (REST + web UI).
[x] rollback_branch, unstage_memory and sync_branch refuse the Main Brain;
    stage/commit on the Main Brain are rejected by the engine.
[x] release_memory_lock has no force option; sync_branch never forces past
    conflicts.
[x] Every tool output is framed as untrusted data.

================================================================================
10. DATABASE MIGRATIONS (src/db/migrations/)
================================================================================
[x] schema_migrations(version, name, applied_at, method 'applied'|'baseline').
[x] 001 base_schema (7 tables + 4 indexes), 002
    memory_edit_locks_expires_at (column, backfill acquired_at + 30 min,
    expiry index), 003 memory_search_index_fts5 (FTS table, trigger,
    one-time rebuild).
[x] Each migration runs in its own BEGIN IMMEDIATE transaction with its
    bookkeeping row; recorded versions never run again.
[x] Legacy databases (engine tables but no schema_migrations) record the
    leading migrations already present as 'baseline' and apply the rest.
    No data is dropped or rewritten.
[x] PRAGMAs: foreign_keys ON, journal_mode WAL, busy_timeout 5000.
[x] Runs automatically from initializeDatabase (REST server, MCP server,
    seed). Tested on fresh, pre-Phase-4, Phase 4, and Phase 6 databases,
    plus rollback of a failing migration.
[x] Refuses a database already migrated by a newer release (MAX(version)
    in schema_migrations > versions known to this build): startup fails
    with "Database schema vN is newer than this build supports (vM);
    upgrade MUM" before anything is applied.
[x] Migration 003 fails with a clear "requires Node.js 22.16 or newer"
    error when node:sqlite has no FTS5 module.

================================================================================
11. PACKAGING, CI & DEPENDENCIES
================================================================================
[x] Dockerfile: 3 stages on node:22-bookworm-slim (web build, production
    deps, runtime); BRAIN_DB_PATH=/data/brain.db, VOLUME /data, EXPOSE 4321,
    runs as user node, healthcheck via node fetch on /api/health.
    (Not yet built/run in verification.)
[x] docker-compose.yml: service "brain", named volume brain-data on /data,
    port 127.0.0.1:4321:4321, optional .env (Compose >= 2.24), pinned
    BRAIN_DB_PATH and PORT, healthcheck.
[x] .dockerignore excludes node_modules, web/dist, *.db*, .env, .git,
    tests and docs. .env.example documents every variable.
[x] .github/workflows/ci.yml: push / pull_request to main, Node matrix
    22.16.0 (engines floor) + latest 22.x,
    npm ci (root + web), tsc --noEmit, npm test, web build,
    npm audit --audit-level=high (root + web). First run pending.
[x] npm audit: 0 vulnerabilities in root and web (zod 4.6.7, MCP SDK
    ^1.32.2). package.json engines.node >= 22.16 (first 22.x whose
    node:sqlite ships FTS5).

[x] `mum` launcher (src/cli/; npm `bin` "mum" -> dist/cli/mum.js, built
    by `npm run build` / prepack; `npm install -g <package>` then `mum`;
    from a checkout `npm run mum`; not yet published to npm): starts REST API + built web UI on 127.0.0.1:4321 (next free
    port, reuses a running MUM server), always with a bearer token
    generated into <MUM_HOME>/config.json (MUM_HOME default ~/.mum, dir
    0700, file 0600; BRAIN_API_TOKEN overrides), default database
    <MUM_HOME>/brain.db, empty by default (demo only with --demo). Prints a
    sign-in link /#token=<token> as an OSC 8 hyperlink (MUM_NO_HYPERLINKS=1 off,
    FORCE_HYPERLINK=1 forced) and opens the browser (MUM_NO_OPEN=1 /
    --no-open). Subcommands: mcp (stdio), token [--rotate], update.
[x] Auto-update check against the npm registry at most every 12 h;
    installs only for global npm installs (MUM_NO_UPDATE=1, --no-update,
    "autoUpdate": false, or CI to skip). Tested in tests/cli.test.ts.

================================================================================
12. WEB UI - BRAIN BRANCH EXPLORER (web/, CURRENT STATE)
================================================================================
[x] Repository overview; branch tree/graph (BranchGraph) with checkpoints.
[x] Effective memories per branch with layer (base / delta / working
    context); a client-side filter by topic_key.
[x] Create an AI Variant; change sync mode; Manual Sync button.
[x] Stage form (topic, Add/Update/Delete, JSON or text content, rationale),
    working context list with unstage, commit with rationale.
[x] Brain Diff viewer modal (DiffViewerModal): Add/Update/Delete/Conflict,
    choose topics, resolve conflicts, Selective Merge -> Main version bump.
[x] One-click rollback to a checkpoint in the branch lineage.
[x] Memory Edit Lock toggle from the memory list and a list of active
    locks (the release button sends force=true).
[x] Audit Trail tab: the latest 50 entries from the overview (action,
    actor, origin, rationale, time).
[x] Action notifications.
[x] Sends the API token as Authorization: Bearer on every call. The
    token comes from a #token=<token> link (printed by `mum`), is stored
    in localStorage (mum.apiToken), and is stripped from the address bar;
    a 401 shows a hint to open the sign-in link or run `mum token`.

================================================================================
13. NOT YET IMPLEMENTED / CURRENT LIMITATIONS
================================================================================
Phase 9 - Web UI polish (PENDING, intentionally skipped for now):
[ ] UI search bar using the FTS5 search endpoint (the UI only filters by
    topic_key on the client).
[ ] Lock TTL indicator (expires_at), renew button, and a separate,
    explicit force-release UI with a reason.
[ ] Full audit viewer (filter by branch, diff payload, beyond the latest
    50 entries).
[ ] Brain Diff viewer polish.

Other limitations:
[ ] No multi-user accounts or roles: one shared API token; actor_identity
    is a free-form string.
[ ] No semantic diff and no embedding search: conflicts are detected per
    topic_key; contradictory facts under different topic_keys are not
    caught.
[ ] node:sqlite is experimental (runtime warning); DatabaseSync is
    synchronous and single-process, not built for multi-instance scale.
[ ] Docker image and the CI workflow have not been run yet; Phase 10 is
    not yet committed.
[ ] No release tags or published packages/images.

================================================================================
14. KEY FILES
================================================================================
  README.md                      overview, quick start, API/MCP reference
  AGENTS.md                      execution rules + 6 security invariants
  docs/ARCHITECTURE.md           architecture blueprint
  docs/EXECUTION_PLAN_PHASE_1_TO_10.md  phase plan
  docs/OPERATIONS.md             configuration, Docker, migrations, CI
  src/core/*.ts                  engines (memory, vcs, diff-merge, search)
  src/core/security/*.ts         secret redactor, sanitizer, content guard
  src/db/connection.ts           DatabaseSync + PRAGMAs
  src/db/schema.ts               initializeDatabase -> migration runner
  src/db/migrations/*.ts         versioned migrations + runner
  src/api/server.ts              Express app (auth, CORS, headers, static)
  src/api/routes/*.ts            REST handlers
  src/api/validation.ts          zod schemas
  src/mcp/mcp-server.ts          MCP server (14 tools)
  src/scripts/seed.ts            Project Nebula demo
  src/cli/*.ts                   `mum` launcher (mum, config, update, terminal)
  web/src/App.tsx, web/src/components/  web UI
  tests/*.test.ts                54 tests in 10 files (api, audit, cli,
                                 engine, locks, mcp, merge, migrations,
                                 search, security)
  Dockerfile, docker-compose.yml, .dockerignore, .env.example
  .github/workflows/ci.yml

================================================================================
One memory hub, many AI versions evolving independently.
ONE BRAIN. MANY AI BRAINS.
================================================================================
