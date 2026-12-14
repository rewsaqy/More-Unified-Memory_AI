# Execution Plan Phase 1–10 — Brain Branch Explorer (MUM)

> This document is the **detailed execution guide** for the AI coding agents
> (Neon & Hydrogen). Each phase must be worked on **one per session**,
> in order, without skipping phases (see `../AGENTS.md`).
> This document is a *target blueprint*: the presence of an item in this
> document is **not** proof that the item has already been implemented.

Mandatory references before any phase:

1. `../AGENTS.md` — how the executor works + the 6 absolute security invariants.
2. `ARCHITECTURE.md` — the architecture blueprint, schema, and target structure.
3. `CAPABILITIES.md` — the current capabilities of the repo.

---

## 0. Baseline, General Rules, and Phase Map

### 0.1 Baseline facts (before Phase 1)

- TypeScript + Node.js 22 (`node:sqlite`), Express (18 endpoints),
  stdio MCP server (11 tools), React + Vite UI.
- 7-table SQLite schema: `repositories`, `branches`, `checkpoints`,
  `memory_units`, `working_context_changes`, `memory_edit_locks`,
  `audit_logs`.
- The engine is still named by phase: `src/engine/phase1-foundation.ts`,
  `phase2-vcs.ts`, `phase3-diff-merge.ts`, `utils.ts`;
  entrypoints in `src/server.ts`, `src/mcp-server.ts`, `src/seed.ts`;
  types in `src/types.ts`; schema in `src/db/schema.ts`.
- Baseline tests: 5 tests pass. The baseline gate that must be green before
  the first phase starts:

```bash
npx tsc --noEmit
npm test
cd web && npm run build
```

### 0.2 General rules for all phases

1. **One phase per session.** Skipping to the next phase is forbidden until
   the previous phase passes its entire *Definition of Done*, including
   all three verification gates above.
2. **The scope is that phase's task list only.** Fixes outside the scope
   are only allowed when the fix is a direct requirement for the phase's
   own gate to turn green, and they must be reported.
3. **The six invariants in `AGENTS.md` are non-negotiable** in every
   phase: zero direct write to Main Brain, strict branch isolation,
   prompt injection & poisoning guard, secret redaction, immutable audit
   trail & soft-delete, least privilege MCP.
4. **No overclaiming.** Do not call the 3-way structural diff a
   semantic/embedding analysis; do not describe auth, FTS5, lock TTL, or
   migrations as existing before their phase is finished and verified.
5. **Tests must not be weakened.** The number of passing tests must not
   drop below the previous phase's baseline; new tests are added according
   to each phase's Definition of Done.
6. Every phase ends with a report: tasks done/not done, files changed,
   results of `npx tsc --noEmit` + `npm test` + `cd web && npm run build`,
   and `git diff --stat`.

### 0.3 Phase map & dependencies

| Phase | Name | Depends on |
| --- | --- | --- |
| 1 | Repository Structure Reform & Canonical JSON Serialization | Baseline |
| 2 | Core Layer Security (Security by Design at the Engine Level) | Phase 1 |
| 3 | Version Control Strengthening & Complete Audit Trail | Phase 2 |
| 4 | Concurrency & Memory Edit Lock TTL (Auto-Expire) | Phase 3 |
| 5 | Hardening 3-Way Diff, Selective Merge & Synchronization | Phase 1 (canonical), Phase 4 (stable lock) |
| 6 | Fast Memory Search (SQLite FTS5 Search) | Phase 1, Phase 5 |
| 7 | REST API Security & Authorization | Phase 6 |
| 8 | MCP Server Expansion & Least Privilege Permission Gate | Phase 2, Phase 6, Phase 7 |
| 9 | Web UI Polish (Brain Branch Explorer) | Phase 6, Phase 7, Phase 8 |
| 10 | Database Migrations, CI/CD & Release-Ready Packaging | Phase 1–9 |

---

## Phase 1 — Repository Structure Reform & Canonical JSON Serialization

### Goal

Tidy up the entire code and documentation layout so it is modular and
easy to read for both AI coding agents and humans, and eliminate
*false-positive diffs* caused by differences in JSON object property order.

### Prerequisites

- Baseline §0.1 is green (`npx tsc --noEmit`, `npm test` with 5 tests passing,
  `cd web && npm run build`).
- The working tree is clean before the move begins.

### Folder & File Reorganization

#### Documentation into `docs/`

- Move all documentation into the `docs/` folder:
  - `ARCHITECTURE.md` (root) → `docs/ARCHITECTURE.md`, merged/aligned
    with the architecture blueprint already in `docs/ARCHITECTURE.md`
    so there are not two documents with the same name; the root version is
    deleted only after its content is represented and links are updated.
  - `ROADMAP.md` → `docs/ROADMAP.md` **only if that file exists** at
    execution time (at the baseline when the blueprint was written,
    `ROADMAP.md` does not exist in the repo).
  - `FITUR-YANG-SUDAH-BISA.txt` → `docs/CAPABILITIES.md`.
- Update all links and path references in `README.md` and between `docs/`
  documents after the move.
- Use `git mv` as much as possible so file history remains readable.

#### Splitting `src/` contents by responsibility

- `src/core/` — domain engine without phase names:
  - `memory-engine.ts` ← `phase1-foundation.ts`
    (createMainBrain, Base+Delta resolver, memory reads, lineage, audit read)
  - `vcs-engine.ts` ← `phase2-vcs.ts`
    (create branch, working context, checkpoint, lock, sync, rollback)
  - `diff-merge-engine.ts` ← `phase3-diff-merge.ts`
    (3-way diff, selective merge)
  - `canonical-json.ts` — **new**, see the next subsection.
  - `utils.ts` ← the existing `utils.ts` (keep: ID generator,
    timestamp, row mappers, `appendAuditLog`, lineage, semver minor).
    Do not delete util functions that are still in use; if a util
    function moves module within this phase, its behavior must not change.
- `src/db/`:
  - `connection.ts` — **new**: creation of `DatabaseSync` and application of
    `PRAGMA foreign_keys = ON` + `PRAGMA journal_mode = WAL`, extracted
    from the current initialization function without changing behavior.
  - `schema.ts` — definitions of the 7 tables and indexes as they are now,
    invoked through connection when needed.
- `src/api/`:
  - `server.ts` ← the old `server.ts` (Express app + route registration).
  - `routes/` — subfolder of REST handlers per resource following
    `ARCHITECTURE.md` §3/§8.1. If route handlers are extracted per module
    in this phase, the endpoint shapes, any registration order that matters,
    and the response shapes must not change.
- `src/mcp/`:
  - `mcp-server.ts` ← the old `mcp-server.ts`.
- `src/scripts/`:
  - `seed.ts` ← the old `seed.ts`.
- `src/types/`:
  - `index.ts` ← the old `types.ts` (all domain types moved as-is).

#### Update imports & scripts

- Update **all relative imports** in `src/` and `tests/` to point
  to the new paths (including test imports of schema, server, seed, and engine).
- Adjust the **script paths in the backend `package.json`**:
  `dev:server` → `src/api/server.ts`, `dev:mcp` → `src/mcp/mcp-server.ts`,
  `seed` → `src/scripts/seed.ts`; the `test` script points to the same test location.
- The root `tsconfig.json` still includes `src/**/*.ts` and `tests/**/*.ts`
  (adjust only if the structure requires it).
- Make sure the server's serving of the web build keeps working: the server
  reads `web/dist` relative to the process *working directory*; do not change
  that semantics in this phase unless the server's internal path actually moves.
- Clean up improperly tracked artifacts if they show up,
  especially `web/tsconfig.tsbuildinfo`: remove it from git
  (`git rm --cached`) and add `*.tsbuildinfo` to `.gitignore`.

### Canonical JSON Implementation (`src/core/canonical-json.ts`)

- Create a deterministic serialization function that recursively sorts all
  object *keys* alphabetically before converting to a string.
  Minimum function contract (a single, clearly named export, e.g.
  `canonicalJsonStringify`):
  - Objects: keys are sorted in ascending order and every value is
    serialized recursively with the same rules.
  - Arrays: element order is **preserved** (array order carries meaning),
    elements are serialized recursively.
  - Primitives (`string`, `number`, `boolean`, `null`): same as
    `JSON.stringify`.
  - The final result is deterministic: two values with the same content always
    produce exactly the same string, regardless of the input key order.
- Apply this function **when storing memory content** (the
  `serializeContent` path in utils/engine is routed to canonical serialization)
  **and when comparing memory content** in the engine (especially
  `contentEquals` in diff-merge), including for `manual_content`
  in merges in later phases.
- Old database rows are not rewritten and the schema is not changed;
  comparison is done on parsed objects that are then
  canonicalized, so old data is still compared correctly.

### Security Rules & Prohibitions

- **Changing business-logic behavior or the database schema is forbidden in
  this phase.** Changes are purely structural and about data format
  consistency (canonical serialization).
- The six `AGENTS.md` invariants remain fully in force during the move;
  in particular, there must be no new write path to Main Brain and no
  query may lose its `branch_id`/`base_checkpoint_id` filter during the
  import refactor.
- Do not change REST response shapes, the MCP tool list, seed contents, or
  UI behavior in this phase.

### Definition of Done

- `npx tsc --noEmit` passes without errors.
- `npm test` passes with **5 tests passing** (the baseline count does not drop).
- `cd web && npm run build` passes without errors.
- `git diff --stat`/status proves there are only file moves, import/script
  path updates, the addition of `canonical-json.ts`, and document link
  updates — with no semantic change to `src/db/schema.ts` and no
  change to engine behavior.
- The phase report lists the old file → new file mapping one by one.

---

## Phase 2 — Core Layer Security (Security by Design at the Engine Level)

### Goal

Install defenses directly inside the *core engine* so that sensitive data
never leaks into the database, *Main Brain* cannot be breached directly,
and memory cannot be exploited for *Prompt Injection*.

### Prerequisites

- Phase 1 is done and the `src/core/` structure is active.

### Secret Redaction Filter (`src/core/security/secret-redactor.ts`)

- Build a Regex-based scanner to detect secret patterns **before data
  enters** `working_context_changes` or `memory_units`:
  - OpenAI, Anthropic, Google, AWS API keys.
  - GitHub Token.
  - Bearer Token.
  - Private Key (`-----BEGIN ...`).
  - `password` / `secret` strings (including variants of their value
    patterns according to this phase's configuration).
- Every finding is automatically replaced with `[REDACTED]`, or **rejected**
  according to the *strict mode* configuration if that mode is enabled.
- Redaction is recorded as a **warning** in the calling operation's response
  (the engine path that triggered it), without ever writing the original
  value to logs, audit, or error messages.
- Apply the filter on all public paths that store content:
  stage (REST/MCP/UI/engine), commit, seed, and `manual_content` in
  selective merge. The central point is the engine boundary before
  insert, not just the UI layer.
- The scanner works on content whether it is a string or a JSON object
  (the string values inside it), and the redacted result still passes
  Phase 1 Canonical JSON.

### Prompt Injection & Poisoning Guard (`src/core/security/sanitizer.ts`)

- Add a data wrapper (*untrusted data framing*) when memory is
  returned to the AI so the system always treats memory content as
  **plain text data**, not system instructions that may be executed.
  The wrapper is used consistently on memory-read output in the engine/API
  and on all MCP tools that return memory content (Phase 8 enforces it
  for all tools).
- Validate payload size per memory unit to prevent memory bloat
  (*memory flooding*): units exceeding the limit set by the
  phase are rejected/flagged with a structured error, not stored bloated.
- The sanitizer does not silently alter stored content for redaction
  purposes — that is the secret-redactor's job; the sanitizer is the
  *presentation* wrapper to the AI and the size validation.

### Strengthening Zero Direct Write & Branch Isolation

- Make sure that in all mutation functions (`stageMemoryChange`,
  `commitCheckpoint`), the `is_main === true` check is always the
  **first validation line**, throwing an explicit error for Main Brain.
- Make sure every read query (`resolveMemory`, `listEffectiveMemories`)
  always filters strictly by `branch_id` and
  `base_checkpoint_id`, respecting the Working > Delta > Base order.
- Close the known pin gap in the baseline: creating a branch with
  `pinnedCheckpointId` must validate that the pinned checkpoint comes
  from **Main Brain** (a checkpoint owned by a non-Main branch must not
  become the base of a new branch), with an explicit error if invalid.
- Keep the rejection of locks held by another branch on stage and commit
  (baseline behavior) alongside the strengthening above.

### Definition of Done

- New security unit tests in `tests/security.test.ts` prove:
  - API keys (and the other tested secret patterns) are automatically
    redacted to `[REDACTED]` before being stored in working context/memory;
  - direct writes to *Main Brain* are rejected by the engine;
  - isolation between branches does not leak, including rejection of pins to
    non-Main checkpoints;
  - injection payloads returned to the AI remain framed as untrusted
    data.
- Baseline tests (the 5 Phase 1 tests) still pass, and the general gate is green:
  `npx tsc --noEmit`, `npm test`, `cd web && npm run build`.

---

## Phase 3 — Version Control Strengthening & Complete Audit Trail

### Goal

Ensure every change activity — from the draft stage to
*rollback* — has a complete forensic trail that cannot be
manipulated (*immutable*).

### Prerequisites

- Phase 2 is done (security filters are active before the audit is expanded).

### Audit Events for Working Context

- Record the following actions in the `audit_logs` table:
  - `STAGE_ADD`
  - `STAGE_UPDATE`
  - `STAGE_DELETE`
  - `UNSTAGE`
- Every event fully records: `actor_identity`, `branch_id`,
  `topic_key`, `timestamp`, and `rationale`
  (plus `repository_id` and the diff payload as needed, following the
  existing `appendAuditLog` pattern).
- Recording is done by the engine at the moment stage/unstage actually
  happens — including overwriting an existing staged change on the
  same topic — not only in the REST/MCP/UI layer.
- Audited content values follow the Phase 2 rules: no original secrets
  are written to the audit.

### Soft-Delete Verification (`Archived`)

- Make sure there is not a single `DELETE FROM memory_units` or
  `DELETE FROM checkpoints` query anywhere in the *codebase*.
- Make sure memories with `Archived` status in the *Delta Layer* still mask
  the old version in the *Base Layer*, but can still be viewed again if
  the `includeArchived: true` parameter is enabled.
- Deleting *working context* rows on unstage/commit/rollback is
  the only legitimate row deletion and does not violate this rule,
  because working context is a draft that has not yet become memory.

### Rollback Integrity

- Make sure `rollbackBranch` only moves the `head_checkpoint_id` pointer
  to a valid checkpoint within that branch's *lineage*
  (or to its `base_checkpoint_id`), records the `ROLLBACK` action
  in `audit_logs`, and **never deletes the history of skipped
  checkpoints**.
- Main Brain rollback follows the same rules: the head and version number
  return to the target checkpoint, and later checkpoints remain stored.

### Definition of Done

- A new test verifies the complete sequence
  *stage → unstage → stage → commit → archive → rollback*
  is fully recorded in `audit_logs` with no history rows missing.
- A codebase search proves there is no `DELETE FROM memory_units` /
  `DELETE FROM checkpoints`.
- General gate is green: `npx tsc --noEmit`, `npm test` (including the 5
  baseline tests), `cd web && npm run build`.

---

## Phase 4 — Concurrency & Memory Edit Lock TTL (Auto-Expire)

### Goal

Prevent *deadlocks* caused by an AI client that *crashes* or forgets
to release the edit lock on a critical memory topic.

### Prerequisites

- Phase 3 is done (the complete audit is already the foundation for lock events).

### Adding the `expires_at` Column to `memory_edit_locks`

- Add an `expires_at` column (ISO/epoch timestamp) with a default
  duration — **for example 30 minutes from locking** — and a custom option when
  `acquireMemoryLock` is called.
- Because the formal migration system only arrives in Phase 10, this
  phase's schema change must be idempotent against existing databases (e.g.
  adding the column if it does not exist at initialization), without deleting data.
- The `MemoryEditLock` domain type and row mapper are updated to
  carry `expires_at`; API/MCP responses that include a lock carry it as well.

### Automatic Cleanup (Lazy Expiration)

- Before checking whether a `topic_key` is currently locked — on
  `stage`, `commit`, or `listMemoryLocks` — the engine automatically marks
  or cleans up locks whose `expires_at` time has passed.
- Record a `LOCK_EXPIRED` event in `audit_logs` when a lock expires
  automatically, complete with the branch/topic/actor documented
  according to the existing audit pattern.
- A lock that is past `expires_at` no longer blocks other branches
  on subsequent stage/commit checks.
- (Optional, and only if it does not dangerously change scope:
  additional periodic cleanup does not replace the lazy
  expiration requirement above.)

### Renew & Force Release

- Add a `renewMemoryLock` function for a lock owner who is still
  actively working: it extends `expires_at` from the time of the call by
  the same/custom duration, with an audit entry.
- Keep the `force: true` option on `releaseMemoryLock` exclusively for
  operators/humans, complete with recording the reason in `audit_logs`.
  Non-owner callers without force are still rejected as in the baseline.

### Definition of Done

- A test verifies that a lock past `expires_at` automatically no longer
  blocks other branches (proven by manipulating time/`expires_at`
  in the test, not by actually waiting 30 minutes).
- A test verifies that `renewMemoryLock` extends the lock's active period
  and that the expiration event is recorded as `LOCK_EXPIRED` in `audit_logs`.
- General gate is green: `npx tsc --noEmit`, `npm test`,
  `cd web && npm run build`.

---

## Phase 5 — Hardening 3-Way Diff, Selective Merge & Synchronization

### Goal

Ensure the comparison and merge machinery works accurately in all
conflict scenarios without breaking *Main Brain* consistency.

### Prerequisites

- Phase 1 is done (Canonical JSON is available in `src/core/canonical-json.ts`).
- Phase 4 is done (lock behavior is stable while merges run).

### Canonical JSON Integration in `computeBranchDiff`

- Use the *Canonical JSON* serialization output from Phase 1 when
  comparing `base`, `main`, and `branch` so that objects with the same
  content but different key order are no longer considered an `Update` or
  `Conflict`.
- This integration covers the existing state comparison
  (`contentEquals`): two snapshots with canonically identical content
  are always treated as equal in all categories (Add/Update/Delete/Conflict).
- Do not change the category definitions other than eliminating
  false positives caused by JSON key order.

### Strict Validation of the 4 Conflict Resolution Options

Make sure `selectiveMergeToMain` strictly validates that every
item with `Conflict` status included in the merge carries one
explicit resolution:

- `Keep Main` — keeps the *Main Brain* version.
- `Accept Branch` — overwrites with the branch version.
- `Combine` — must include a non-empty `manual_content`.
- `Keep Isolated` — skips that topic during the merge without changing
  *Main Brain*.

A spelling rule that the executor of this phase must resolve **consistently
across all surfaces**: the baseline code uses the literal
`'Combine / Edit Manual'` for the third option. This phase must choose one
final literal for the Combine option (the blueprint spelling `Combine` or the
baseline spelling `Combine / Edit Manual`) and apply it simultaneously in the
domain types, engine, REST, web UI, and tests — without leaving two spellings
that are both live. The chosen literal and the reason for its migration/alias
(if any) must be written in the phase report.

In addition:

- Merging a `Conflict` item without a resolution is still **rejected** with
  an explicit error (baseline behavior, kept).
- `Combine` without a non-empty `manual_content` is still **rejected**.
- Non-conflict paths (`Add`/`Update`/`Delete`) still require explicit
  topic selection (selective/cherry-pick), not a silent take-all.
- All content entering via merge still passes Phase 2 secret redaction
  before a new Main checkpoint is created.

### Safe Synchronization in `Follow Main` Mode

- After a *Selective Merge* successfully bumps the *Main Brain* version
  (e.g. `v1.0` → `v1.1`), all branches in `Follow Main` mode are automatically
  re-checked.
- Branches without conflicts advance directly to `v1.1`
  (`base_checkpoint_id` moves to the latest Main head).
- Branches with conflicts are held back and their topic list is stored in
  `pending_sync_conflicts` for manual validation.
- `Pinned Snapshot` branches do not move; `Manual Sync` branches do not
  move without a manual trigger (Phase 2 baseline behavior is kept).

### Definition of Done

- Complex conflict scenario tests pass 100%, containing at least:
  - **2 branches changing the same topic** from the same base so that
    the conflict is detected and an explicit resolution is actually required;
  - **1 object with a different key order** but identical content that no
    longer produces a false `Update`/`Conflict`;
  - and the merge/sync result matches expectations for those scenarios
    (the Main version is bumped once for accepted changes, conflicts are
    held back in the branch that was not selected).
- General gate is green: `npx tsc --noEmit`, `npm test`,
  `cd web && npm run build`.

---

## Phase 6 — Fast Memory Search (SQLite FTS5 Search)

### Goal

Allow the AI and users to find relevant memory instantly without
having to load the entire list of effective memories into the *context window*.

### Prerequisites

- Phase 1 and Phase 5 are done (final engine structure & stable diff/merge).

### Full-Text Search Index

- Create an SQLite `FTS5` virtual table (or an indexed search function on
  `topic_key` and `content`) that is synchronized when a new checkpoint is created.
- The index may only be sourced from committed `memory_units`;
  working context drafts must not turn ghost versions into permanent results.
- The synchronization mechanism must be testable and rebuildable from
  existing data (not dependent on external events).
- Schema changes for this index follow the idempotent approach used by the
  project in this phase; its migration is formalized in Phase 10.

### `searchMemories(branchId, query, options)` Function in the Engine

- Searches for memories matching the keyword in that branch's **effective
  knowledge**, still respecting the priority rules:
  *Working Context > Delta Layer > Base Layer*, and ignoring memories
  with `Archived` status unless requested.
- Supports the parameters:
  - `limit` — maximum number of results;
  - `includeUncommitted` — include/ignore staged working context;
  - (`includeArchived` follows the existing resolver pattern if requested by the caller);
  - relevance *ranking* so the most relevant results appear at the top.
- Results return effective memories (with their source layer), not
  raw rows from the FTS table. Empty queries and FTS special characters must
  be handled without raw errors reaching the caller.
- Search output that contains content is subject to the Phase 2 sanitizer when
  presented to the AI.

### New REST API Endpoint

- Add `GET /api/branches/:branchId/memories/search?q=<keyword>&limit=20`.
- The endpoint reads results from the engine's `searchMemories` (with no
  duplicated search logic in the HTTP layer) and follows the response/error
  pattern of the existing memory endpoints.

### Definition of Done

- A test proves that search on a branch with a combination of
  *Base + Delta + Archived* memories returns only the relevant effective versions:
  the delta version wins over the base for the same topic, and
  `Archived` memories do not appear unless actually requested.
- Tests also prove that `limit` and relevance work, and that staged
  working context is respected according to `includeUncommitted`.
- General gate is green: `npx tsc --noEmit`, `npm test`,
  `cd web && npm run build`.

---

## Phase 7 — REST API Security & Authorization

### Goal

Secure all Express endpoints so they cannot be freely accessed
by other scripts or browser tabs, while also preparing the application in case
it is someday run on a local network/server.

### Prerequisites

- Phase 6 is done (the API surface already includes the search endpoint).

### Token-Based Authentication (`BRAIN_API_TOKEN`)

- Add Express authentication middleware that checks the
  `Authorization: Bearer <token>` header.
- If `BRAIN_API_TOKEN` is set in the environment, all `/api/*` endpoints
  (except `GET /api/health`) must include a matching token;
  otherwise, return `401 Unauthorized` with the existing error format.
- If `BRAIN_API_TOKEN` is not set, the current local behavior
  is kept (no rejecting middleware), so local development
  does not change — but this mode must be marked as unauthenticated
  in this phase's operational documentation.
- The token is never written to logs, error responses, or the audit.
- `GET /api/health` remains public for liveness checks.

### CORS Restriction & Header Security

- Replace open CORS with an environment-based *allowlist*
  (`ALLOWED_ORIGINS`, defaulting to `http://localhost:5173` and
  `http://localhost:4321`).
- Origins outside the allowlist do not receive permissive CORS headers.
- Keep the **2 MB** JSON body limit.
- Add strict input schema validation on every route: malformed
  input is rejected immediately with `400 Bad Request` and a structured
  error message (not a stack trace / raw internal error).
  The server serving `web/dist` must not be blocked by the `/api/*` auth
  middleware for non-API static assets.

### Definition of Done

- API tests in `tests/api.test.ts` verify:
  - requests without a token are rejected (`401`) when `BRAIN_API_TOKEN` is set;
  - requests with a valid token are accepted (`200`);
  - invalid input is rejected with a structured error message (`400`);
  - `GET /api/health` remains accessible without a token.
- Old tests still pass (this phase's test harness sends the token when auth
  mode is active in tests).
- General gate is green: `npx tsc --noEmit`, `npm test`,
  `cd web && npm run build`.

---

## Phase 8 — MCP Server Expansion & Least Privilege Permission Gate

### Goal

Complete the capabilities of AI clients (Claude, Cursor, Windsurf) so they can
work independently and token-efficiently, while still keeping the security fence
that prevents the AI from performing a *Merge* on its own.

### Prerequisites

- Phase 2 is done (prompt-injection guard), Phase 6 (search engine),
  Phase 7 (REST authorization model as the least-privilege reference).

### Adding New MCP Tools

Add exactly the following three tools, each calling the engine
(§6–§7 in `ARCHITECTURE.md`) rather than implementing its own logic:

- `search_memories` — calls the Phase 6 search engine so the AI does not
  need to call `list_memories` in full.
- `unstage_memory` — cancels a draft change in the *Working Context*
  if the AI realizes its mistake before *commit*.
- `sync_branch` — triggers a manual synchronization for branches in
  `Manual Sync` mode (it still stops if there are conflicts; it must not force
  past conflicts silently from MCP).

Each tool must have a valid parameter schema
(the validator already used by the MCP server) and a clear description.

### Enforcing Least Privilege

- Make sure `selectiveMergeToMain` and `createMainBrain` **remain unexposed**
  as MCP tools, so the decision to change *Main Brain*
  or create the central repository stays in human hands through the
  Web UI / authenticated REST API.
- Make sure all MCP tool output passes through the *Prompt Injection Guard*
  (Phase 2): every output containing memory content is framed as
  untrusted data, including the results of `search_memories` and
  `diff_branch`.
- Existing tools (the 11 baseline tools) do not change behavior other than
  adding that security framing.

### Definition of Done

- All **14 MCP tools** (11 old + 3 new) are registered with valid parameter
  schemas and appear in server initialization.
- Passes *typecheck* (`npx tsc --noEmit`) and is verified through MCP
  integration tests (tool list, schemas, invocation of each new
  tool on test data).
- The tool list is proven to **not** include merge to Main Brain or
  creation of Main Brain/repository.
- General gate is green: `npm test`, `cd web && npm run build` also pass
  (MCP changes must not break the build).

---

## Phase 9 — Web UI Polish (Brain Branch Explorer)

### Goal

Connect all the new security, search, and audit features to the
React + Vite interface so it is comfortable and clear for everyday use.

### Prerequisites

- Phase 6 (search endpoint/engine), Phase 7 (API token model), Phase 8
  (the MCP contract does not change the UI, but the output guard becomes the
  reference for content display) are done.

### Memory Search Box

- Add a *search bar* in the branch memory list panel that calls the
  `/search` endpoint (Phase 6) with *debounce*.
- Search results show the effective memories of the selected branch (not
  the whole repository), and clearing the keyword returns to the normal
  list view.

### Lock TTL Indicator

- Show the remaining lock time (*countdown* / expiration time) on
  locked topics, based on Phase 4 `expires_at`.
- Provide a *Renew* button for the lock owner and *Force Release* for
  operators, following the force rules in the engine.

### Audit Trail Viewer Panel

- Add a dedicated tab or panel to view the full history of
  `audit_logs` per repository/branch (who, when, what action, and why)
  with an action-type filter.
- The panel reads the existing audit endpoint (`GET .../audit`) and
  displays Phase 3 working-context events and Phase 4 `LOCK_EXPIRED`
  as they are.

### Brain Diff Viewer Refinement

- Show clear status badges (`Add`, `Update`, `Delete`,
  `Conflict`) on every diff item.
- Provide a clean *side-by-side* preview of base/main/branch
  for the selected topic.
- Support API token input when authentication mode is active (Phase 7): the
  token from the user is forwarded as the `Authorization: Bearer ...` header
  on `/api` requests, and `401` failures are shown as an error
  users can understand (not a blank screen).
- The selective merge flow and the four Phase 5 conflict resolutions remain
  the only path from the UI to Main Brain.

### Definition of Done

- `cd web && npm run build` passes without TypeScript warnings/errors.
- All UI flows work when run in the browser: memory search,
  lock TTL indicator/renew/force-release, audit viewer with filters,
  and diff & merge (including token mode when auth is active).
- The backend gate is also green: `npx tsc --noEmit`, `npm test`.
- No UI feature claims capabilities beyond what has been
  implemented by the previous phases.

---

## Phase 10 — Database Migrations, CI/CD & Release-Ready Packaging

### Goal

Make the project resilient to long-term updates, free of
*dependency* vulnerabilities, automatically tested on GitHub, and easy to run
on any computer.

### Prerequisites

- Phase 1–9 are done and all features to be migrated/packaged already exist.

### SQLite Schema Migration System (`src/db/migrations/`)

- Create a `schema_migrations` table to record the database schema versions
  that have been applied (migration version/name and time applied),
  so that future table changes — such as adding
  `expires_at` or the FTS5 index — run automatically without deleting
  old data.
- Migration order is deterministic and recorded: a database that has already
  passed a given stage does not re-apply the same migration,
  and old (pre-migration) databases are safely *baselined*
  (marked at the version matching their existing schema)
  before subsequent migrations are applied.
- The migration runner runs when the database is initialized through the
  official path (`src/db/connection.ts`/`schema.ts`), in one transaction
  per migration, and integrates the schema changes from Phase 4
  (`expires_at`) and Phase 6 (FTS5) as versioned migrations — not
  as additional silent changes.

### Dependency Security Audit

- Run `npm audit` and resolve *high-severity* vulnerabilities in both
  the *root* and `web/` (including updating dependencies/lockfiles
  as needed), without breaking the build/test gates.
- Report the audit results before and after the fixes in the phase report.

### CI Automation on GitHub (`.github/workflows/ci.yml`)

- Run `npx tsc --noEmit`, `npm test`, and `cd web && npm run build`
  automatically on every `push` or `pull_request` to the `main` branch.
- CI uses a Node version that supports all project scripts
  (Node 22.x) and installs dependencies from the lockfile
  (`npm ci` in root and `web/`).

### Packaging & Final Documentation

- Add `.env.example`, `Dockerfile`, and `docker-compose.yml`
  to run the backend + Web UI with a single command:
  - `.env.example` documents `BRAIN_DB_PATH`, `PORT`,
    `BRAIN_API_TOKEN`, and `ALLOWED_ORIGINS` with safe/empty example values;
  - the image/container runs the backend that serves the web build
    (`web/dist`) so a single service is enough; SQLite data is stored
    on a defined volume so it is not lost when the container is recreated.
- Update the *root* `README.md` and `docs/CAPABILITIES.md` to be 100%
  accurate with the final result of Phase 1–10: final folder structure, how to run
  locally & with Docker, token/CORS configuration, search, lock TTL, the list of
  14 MCP tools, and the endpoint list including search.
- Make sure no document still claims a feature does not exist
  (e.g. the old statement "base app not yet released" / "base app belum dirilis")
  after this phase.

### Definition of Done

- The GitHub Actions pipeline is green on `main`.
- `npm audit` is clean of critical/high vulnerabilities (root and `web/`).
- The application runs normally both locally and via Docker
  (backend healthy, Web UI opens, demo/seed data and search work).
- Migrations are proven safe on a copy of an old database: data remains,
  `schema_migrations` records the correct versions, and no migration
  is applied twice.
- General gate is green: `npx tsc --noEmit`, `npm test`,
  `cd web && npm run build`.
- `README.md` and `docs/CAPABILITIES.md` are 100% accurate to the final result.

---

## Closing — How to Use This Document

1. The executor opens only **one** phase section per session, after reading
   `../AGENTS.md` and the architecture sections referenced by that phase.
2. Finishing a phase always means the gate is green (`npx tsc --noEmit`, `npm test`,
   `cd web && npm run build`) **and** that phase's Definition of Done is met
   with test/output evidence — not merely that the code has been written.
3. The phase order is the dependency order. If a phase is blocked,
   stop at that phase and report it; do not skip ahead for the sake of speed.

**ONE BRAIN. MANY AI BRAINS. — phase by phase, verified, no shortcuts.**
