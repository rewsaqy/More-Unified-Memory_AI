# Architecture — Brain Branch Explorer (More-Unified-Memory_AI / MUM)

> **Tagline:** ONE BRAIN. MANY AI BRAINS.
> **Category:** Version Control System (VCS) for the evolution of AI knowledge & memory.
> **Core metaphor:** Git/Plastic SCM + GitKraken applied to AI semantic memory.
> **Document status:** Target blueprint for Phases 1–10. The "Current state"
> sections are repo facts as of application commit `b4655ff`; the "Target"
> sections describe the state after the corresponding phase in
> `EXECUTION_PLAN_PHASE_1_TO_10.md` is complete.
> Do not read a target as if it were already implemented.

Companion documents:

- `../AGENTS.md` — AI agent execution contract (6 absolute security invariants).
- `EXECUTION_PLAN_PHASE_1_TO_10.md` — detailed work order per phase.
- `CAPABILITIES.md` — summary of what the system can already do
  (produced in Phase 1; before that its content was `FITUR-YANG-SUDAH-BISA.txt`).

---

## 1. Core Paradigm & Philosophy

The product evolved from the initial idea of a "Unified AI Memory App" (many
AIs statically reading one shared memory) into a **Version Control System for
AI memory**:

| Aspect | Old concept: Unified AI Memory | Current concept: Brain Branch Explorer |
| --- | --- | --- |
| How it works | Various AIs statically read one shared memory source | Each AI has **its own knowledge branch**, evolves locally, then merges it back selectively |
| Role of the AI | Consumer/user of memory | Active contributor to the evolution of memory |
| Source of truth | One shared database | A protected **Main Brain**; changes enter only through review + merge |

The architectural principle: rapidly apply the SCM metaphor (branch,
checkpoint, diff, merge, rollback) to the domain of AI cognition, with a
standardized data foundation established first before the visual UI becomes
the focus.

---

## 2. Repo State at Baseline (Before Phase 1)

Facts already working at baseline (not targets):

| Component | Current state |
| --- | --- |
| Backend | TypeScript + Node.js 22, scripts run with `--experimental-strip-types`; database `node:sqlite` (`DatabaseSync`, synchronous) |
| Schema | SQLite, 7 tables with foreign keys ON and WAL: `repositories`, `branches`, `checkpoints`, `memory_units`, `working_context_changes`, `memory_edit_locks`, `audit_logs` |
| Engine | `src/engine/phase1-foundation.ts` (Main Brain + Base/Delta resolver), `phase2-vcs.ts` (working context, checkpoint, lock, sync, rollback), `phase3-diff-merge.ts` (3-way diff + selective merge), `utils.ts` (ID, timestamp, current content serialization, row mapper, audit append, lineage, semver) |
| Domain types | `src/types.ts` (atomic memory unit, branch, checkpoint, working change, lock, audit, diff, merge result) |
| REST API | Express, 18 endpoints (listed in §8.1), JSON body max. 2 MB, open CORS, **no authentication yet** |
| MCP server | Stdio, 11 tools (listed in §8.2); merge and create-Main-Brain are intentionally not exposed |
| Seed | Optional idempotent "Project Nebula" demo (`src/scripts/seed.ts`; run explicitly via `npm run seed` or `mum --demo`; never automatic) |
| Web UI | React + Vite: BranchGraph, DiffViewerModal, stage/commit form, create branch, merge, rollback, lock, sync mode |
| Tests | 5 tests passing: 4 engine + 1 API integration |
| Configuration | `BRAIN_DB_PATH` (default `brain.db`), `PORT` (default `4321`) |

Baseline limitations that this blueprint explicitly acknowledges:

- The existing "semantic diff" is a **3-way structural diff per
  `topic_key`** with exact content comparison — not meaning analysis.
- There is not yet any secret redaction, prompt-injection guard, auth, lock
  TTL, text search, schema migration, CI, or Docker. All of these are
  targets of Phases 2, 4, 6, 7, and 10 — not existing features.
- `createAIVariant` accepts `pinnedCheckpointId` without validating that the
  checkpoint belongs to the Main Brain; this tightening is assigned to Phase 2.

---

## 3. Target Repo Folder Structure

The following structure is the **target state after Phase 1** (plus
incremental additions marked per phase). Phase 1 is purely structural: it
changes neither business behavior nor the database schema.

```text
.
├── AGENTS.md                       # AI executor contract (Neon & Hydrogen)
├── README.md                       # public overview of the repo (updated in Phase 10)
├── LICENSE                         # MIT
├── .env.example                    # Phase 10
├── Dockerfile                      # Phase 10
├── docker-compose.yml              # Phase 10
├── package.json                    # backend: express, MCP SDK, zod, typescript
├── package-lock.json
├── tsconfig.json                   # strict, includes src/** and tests/**
├── docs/
│   ├── ARCHITECTURE.md             # this document
│   ├── EXECUTION_PLAN_PHASE_1_TO_10.md
│   └── CAPABILITIES.md             # from FITUR-YANG-SUDAH-BISA.txt (Phase 1)
├── src/
│   ├── core/                       # domain engine, no phase names
│   │   ├── memory-engine.ts        # formerly phase1-foundation.ts: Main Brain, resolver
│   │   ├── vcs-engine.ts           # formerly phase2-vcs.ts: working context, checkpoint,
│   │   │                           #      lock, sync, rollback
│   │   ├── diff-merge-engine.ts    # formerly phase3-diff-merge.ts: 3-way diff + merge
│   │   ├── canonical-json.ts       # Phase 1: deterministic JSON serialization
│   │   ├── utils.ts                # ID, timestamp, mapper, audit append, lineage, semver
│   │   └── security/               # Phase 2
│   │       ├── secret-redactor.ts  # secret detection & masking -> [REDACTED]
│   │       └── sanitizer.ts        # untrusted-data framing + payload size validation
│   ├── db/
│   │   ├── connection.ts           # DatabaseSync creation + PRAGMA (FK, WAL)
│   │   ├── schema.ts               # table & index definitions (currently 7 tables)
│   │   └── migrations/             # Phase 10: runner + versioned migrations
│   │       └── (migration sequence, e.g. add expires_at, FTS5)
│   ├── api/
│   │   ├── server.ts               # Express application (formerly src/server.ts)
│   │   └── routes/                 # REST handlers per resource
│   │       ├── repositories.ts
│   │       ├── branches.ts
│   │       ├── memories.ts         # + search route in Phase 6
│   │       ├── checkpoints.ts
│   │       ├── diff-merge.ts
│   │       ├── locks.ts
│   │       └── audit.ts
│   ├── mcp/
│   │   └── mcp-server.ts           # formerly src/mcp-server.ts (11 tools -> 14 tools in Phase 8)
│   ├── scripts/
│   │   └── seed.ts                 # formerly src/seed.ts
│   └── types/
│       └── index.ts                # formerly src/types.ts (all domain types)
├── tests/
│   ├── engine.test.ts              # Phase 1-3 engine tests (+ later-phase tests)
│   ├── api.test.ts                 # REST API tests (+ Phase 7 auth)
│   └── security.test.ts            # Phase 2: redaction, Main write rejection, isolation
├── web/                            # React + Vite (not moved in Phase 1)
│   ├── index.html
│   ├── vite.config.ts              # dev port 5173, proxy /api -> 127.0.0.1:4321
│   ├── tsconfig.json
│   ├── package.json
│   └── src/
│       ├── main.tsx
│       ├── App.tsx
│       ├── api.ts                  # REST client relative to /api
│       ├── types.ts
│       ├── styles.css
│       └── components/
│           ├── BranchGraph.tsx
│           └── DiffViewerModal.tsx
└── .github/
    └── workflows/
        └── ci.yml                  # Phase 10: tsc + test + web build
```

Structural rules:

1. `src/core/` contains only pure domain logic on top of `DatabaseSync`;
   it does not import Express/MCP/React.
2. `src/api/` contains only HTTP transport; all mutations and queries must
   go through engine functions in `src/core/`.
3. `src/mcp/` contains only tool definitions and adapters to the engine; it
   must not issue raw SQL for memory.
4. `src/db/connection.ts` separates *how the database is opened* from the
   *contents* of the schema in `schema.ts`, without changing behavior (Phase 1).
5. `src/scripts/` contains one-shot programs (`seed`); long-running
   server/MCP entrypoints live in their respective folders
   (`src/api/server.ts`, `src/mcp/mcp-server.ts`).
6. Scripts in the backend `package.json` are updated to the new paths
   (`dev:server`, `dev:mcp`, `seed`, `test`) in Phase 1.
7. `web/tsconfig.tsbuildinfo` is a build artifact and must not be
   tracked; `.gitignore` covers `*.tsbuildinfo` in the Phase 1 cleanup.

In Phase 1, the old root files are moved into `docs/` with `git mv` so that
history stays readable: `FITUR-YANG-SUDAH-BISA.txt` becomes
`CAPABILITIES.md`, while the condensed `ARCHITECTURE.md` is reconciled
into this document and then removed from the root. `ROADMAP.md` is not moved
because that file did not exist in the repo when Phase 1 was executed.

---

## 4. Mapping SCM Concepts to AI Memory

| SCM concept | Brain Branch Explorer equivalent | Role / current implementation |
| --- | --- | --- |
| Repository | **Main Brain** | One `MainBrain` (`repositories`) = protected central store of core facts (`is_main`), the single source of truth |
| Workspace | **AI Working Context** | `working_context_changes`: staged, not-yet-committed changes owned by one branch |
| Branch | **AI Variant** | A `branches` row with `base_checkpoint_id` + `head_checkpoint_id` + `sync_mode` |
| Changeset | **Memory Checkpoint** | An immutable `checkpoints` row: set of mutations + actor, rationale, source origin |
| Lock | **Memory Edit Lock** | `memory_edit_locks`: one active lock per (`repository_id`, `topic_key`) |
| Merge | **Selective Merge** | `selectiveMergeToMain`: per-topic cherry-pick from a branch into the Main Brain, bumping the Main version |
| Branch Explorer | **Brain Branch Explorer** | Web UI `BranchGraph`: visual map of branches, checkpoints, and lineage |
| Diff tool | **Brain Diff Viewer** | `computeBranchDiff` + `DiffViewerModal` modal: Add/Update/Delete/Conflict categories |

Project SCM rules that are retained: one large product = one repository;
products with different lifecycles = separate repositories; separation is
by product, not by work division. Binary assets that cannot be merged
automatically are analogous to critical memory topics that must be
protected by a Memory Edit Lock.

---

## 5. Domain Model & Data Schema

### 5.1 Atomic memory unit

Every piece of knowledge is a structured, versioned object — not free-form
long text:

| Field | Description |
| --- | --- |
| `memory_id` | Permanent identity of a topic across versions (UUID) |
| `version_id` | Identity of a single version snapshot (UUID); a new row for every change |
| `parent_version_id` | The predecessor version being replaced (null for the first version) |
| `topic_key` | Key/subject of the fact, e.g. `rendering_pipeline`, `combat_architecture` |
| `content` | Knowledge content: a `string` or a JSON object (`Record<string, unknown>`) |
| `status` | `Active` / `Modified` / `Archived` (soft-delete) |
| `branch_id`, `checkpoint_id` | The authoring branch and the checkpoint that records this version |
| `actor_identity`, `created_at`, `origin_metadata` | Who, when, and where this version came from |

Content is intentionally not given a rigid per-topic schema; consistency is
maintained by canonical serialization (§6.3) and by invariant rules, not by
per-topic types.

### 5.2 Seven SQLite tables

| Table | Main contents | Integrity notes |
| --- | --- | --- |
| `repositories` | Main Brain: `name`, `description`, `current_version`, `head_checkpoint_id` | `current_version` e.g. `v1.0`; only a merge increments it |
| `branches` | AI Variant: `repository_id`, `name`, `role_description`, `is_main`, `base_checkpoint_id`, `head_checkpoint_id`, `sync_mode`, `status`, `pending_sync_conflicts` | `UNIQUE(repository_id, name)`; FK to repository; `sync_mode` ∈ Follow Main/Pinned Snapshot/Manual Sync |
| `checkpoints` | Changeset: `branch_id`, `parent_checkpoint_id`, `version_label`, `actor_identity`, `commit_rationale`, `source_origin`, `diff_payload` (JSON) | Rows are never modified/deleted by the engine; lineage is formed by `parent_checkpoint_id` |
| `memory_units` | Memory version snapshots (§5.1) | `version_id` PK; FKs to repository, branch, checkpoint; indexes `(branch_id, topic_key)` and `(checkpoint_id)` |
| `working_context_changes` | Staged drafts: `branch_id`, `memory_id` (nullable), `topic_key`, `proposed_content`, `operation` (Add/Update/Delete), `actor_identity`, `rationale` | `UNIQUE(branch_id, topic_key)` — one draft per topic per branch; can be upserted and unstaged |
| `memory_edit_locks` | Active locks: `repository_id`, `topic_key`, `locked_by_branch_id`, `locked_by_actor`, `reason` | `UNIQUE(repository_id, topic_key)`; the `expires_at` column is added in Phase 4 |
| `audit_logs` | Forensic trail: `repository_id`, `branch_id`, `checkpoint_id`, `action_type`, `actor_identity`, `source_origin`, `rationale`, `diff_payload`, `created_at` | The engine only INSERTs; there is no update/delete path |

The database is opened with `PRAGMA foreign_keys = ON` and
`PRAGMA journal_mode = WAL`. At baseline there are no migrations yet (only
`CREATE TABLE IF NOT EXISTS`); a versioned migration system is a Phase 10 target.

### 5.3 Checkpoints & lineage

- The first Main Brain checkpoint is always `v1.0`.
- Branch checkpoints are labeled `<branch-name>-cp.<seq>` with parent =
  the branch's previous head; Main checkpoints produced by a merge are
  labeled with the next minor version (e.g. `v1.1`) with parent = the
  previous Main head.
- `getCheckpointLineage` walks `parent_checkpoint_id` from the head
  *newest-first*, stops at another branch's checkpoint when restricted
  (`restrictToBranchId`), and stops safely if it encounters a cycle
  (visited-set) or a missing checkpoint.
- Rollback does not delete the skipped checkpoints; it only moves the
  branch's `head_checkpoint_id` (and, for the Main Brain, also
  `current_version`) to a valid checkpoint in its lineage, then records
  the rollback action in the audit log.

---

## 6. Reference Inheritance & Read Resolution

### 6.1 Base Layer + Delta Layer + Working Context

When a branch is created, it **does not copy** the parent's memory. It only
stores:

- **Base Layer (read-only):** a `base_checkpoint_id` pointer to a Main Brain
  snapshot.
- **Delta Layer (read/write):** the branch's own `memory_units` rows across
  the branch's checkpoints up to `head_checkpoint_id`.
- **Working Context:** staged drafts in `working_context_changes` that have
  not yet become a checkpoint.

Read resolution (`resolveMemory`, `listEffectiveMemories`) always follows
this order:

1. **Working Context** — if there is a staged change for the topic and
   `includeUncommitted` is enabled (default), the staged change wins.
2. **Delta Layer** — if the branch has a version (including `Archived`).
   An `Archived` delta version **masks** the base: the topic reads as
   absent, unless `includeArchived: true`.
3. **Base Layer** — the snapshot at `base_checkpoint_id`; for the Main Brain
   itself, the base is its head checkpoint.

The effect: memory stays lightweight (no duplication) and isolated, and a
branch can hold facts that contradict the Main Brain in parallel
(e.g. Main: Unity URP, experiment branch: Unity HDRP) without either
corrupting the other.

### 6.2 Base pointer synchronization

- `Follow Main`: after a merge bumps the Main Brain, the engine tests the
  Follow Main branches; non-conflicting ones have their `base_checkpoint_id`
  advanced, conflicting ones are held back and their topics stored in
  `pending_sync_conflicts`.
- `Pinned Snapshot`: the base never advances, automatically or manually.
- `Manual Sync`: the base advances only when `syncBranchWithMain` is
  triggered manually; conflicts still hold back synchronization unless
  explicitly forced via an API parameter.

### 6.3 Canonical JSON Serialization (Phase 1)

To eliminate *false-positive* diffs caused by object property order, all
content storage and comparison uses a single deterministic serialization in
`src/core/canonical-json.ts`:

- Object keys are sorted ascending, recursively, at every depth.
- Arrays keep their element order (array order is meaningful).
- Primitive values are serialized with standard `JSON.stringify` rules;
  the final output has no free whitespace.
- This function is used when storing memory `content` **and** when
  comparing content in `contentEquals`/`computeBranchDiff`, including
  `manual_content` in merges.
- Previously stored rows are not rewritten in Phase 1 (schema and data are
  unchanged); comparison always goes through canonicalization of the
  parsed object, so the old format is still read correctly.

---

## 7. Diff, Merge, and Change Lifecycle

### 7.1 3-way Brain Diff (existing)

`computeBranchDiff(targetBranchId)` compares three points per topic:

- `base` = effective memory at the branch's `base_checkpoint_id` (common ancestor),
- `main` = effective memory at the Main Brain head,
- `branch` = the branch delta at its head.

Categorization per topic in the branch Delta:

| Category | Condition |
| --- | --- |
| `Conflict` | Main changed since base **and** Main content ≠ branch content for the same topic |
| `Delete` | The branch version has status `Archived` |
| `Add` | The topic does not yet exist in Main |
| `Update` | The topic exists in Main, content differs, Main has not changed since base |
| *(not reported)* | Main and branch content are already exactly the same (no-op) |

The result is a `BranchDiffReport`: a per-category summary plus, for each
item, the base/main/branch snapshots and the reason.

### 7.2 Selective Merge (existing)

`selectiveMergeToMain` applies only the topics selected by the caller:

1. Compute the latest diff; every selection must be present in the diff report.
2. `Conflict` items are required to carry an explicit resolution:
   `Keep Main`, `Accept Branch`, `Combine / Edit Manual`, or
   `Keep Isolated` (see the spelling note in EXECUTION_PLAN Phase 5).
3. In a single transaction: create a new Main checkpoint (minor version
   bump), insert the merged memory versions with the correct
   `parent_version_id`, advance the Main head, and write a `SELECTIVE_MERGE`
   audit entry.
4. After commit, `Follow Main` branches are automatically synced where
   possible; conflicts are held in `pending_sync_conflicts` (item 6.2).

### 7.3 Lifecycle of a single change (existing)

```text
Main Brain v1.0
  └─ create branch (base := v1.0, empty delta)
       └─ AI Working Context: stage Add/Update/Delete (not yet committed)
            └─ commitCheckpoint -> branch checkpoint (immutable, audited)
                 └─ Brain Diff vs Main (Add/Update/Delete/Conflict)
                      └─ Selective Merge (select topics, resolve conflicts)
                           └─ Main Brain v1.1 (v1.0 remains intact)
                                └─ sync Follow Main / rollback if needed
```

### 7.4 Edit lock (existing, TTL added in Phase 4)

A topic is locked by exactly one branch per repository. Other branches can
still read, but `stageMemoryChange` and `commitCheckpoint` reject them (the
check is performed at both points). At baseline, locks have no expiry;
Phase 4 adds `expires_at`, lazy expiration, `renewMemoryLock`, and the
`LOCK_EXPIRED` audit entry.

---

## 8. Interface Surface

### 8.1 Current REST API (18 endpoints)

| Method & path | Function |
| --- | --- |
| `GET /api/health` | Service liveness |
| `GET /api/repositories` | List Main Brains |
| `POST /api/repositories` | Create Main Brain + checkpoint v1.0 |
| `GET /api/repositories/:repoId/overview` | Repository, branches, checkpoints, locks |
| `POST /api/repositories/:repoId/branches` | Create AI Variant |
| `GET /api/branches/:branchId/memories` | Branch effective memory |
| `GET /api/branches/:branchId/working-context` | List staged changes |
| `POST /api/branches/:branchId/working-context` | Stage Add/Update/Delete |
| `DELETE /api/branches/:branchId/working-context/:topicKey` | Unstage one topic |
| `POST /api/branches/:branchId/checkpoints` | Commit checkpoint |
| `POST /api/branches/:branchId/rollback` | Roll back branch |
| `PATCH /api/branches/:branchId/sync-mode` | Change sync mode |
| `POST /api/branches/:branchId/sync` | Trigger branch synchronization |
| `GET /api/branches/:branchId/diff` | 3-way Brain Diff |
| `POST /api/branches/:branchId/merge` | Selective Merge into Main Brain |
| `POST /api/repositories/:repoId/locks` | Acquire memory lock |
| `DELETE /api/repositories/:repoId/locks/:topicKey` | Release lock |
| `GET /api/repositories/:repoId/audit` | Audit trail |

Target new surface (not present at baseline): search
`GET /api/branches/:branchId/memories/search?q=&limit=` (Phase 6) and
Bearer authentication + CORS allowlist + input schema validation (Phase 7).

### 8.2 Current MCP server (11 tools)

`list_main_brains`, `list_ai_variants`, `create_ai_variant`, `read_memory`,
`list_memories`, `stage_memory`, `commit_checkpoint`, `acquire_memory_lock`,
`release_memory_lock`, `diff_branch`, `rollback_branch`.

All tools operate **within a branch**; there is no merge tool and no tool
for creating a Main Brain. The Phase 8 target adds exactly three tools —
`search_memories`, `unstage_memory`, `sync_branch` — for a total of 14,
with the same restrictions retained.

### 8.3 Current Web UI

React + Vite in `web/`. Existing capabilities: repository overview,
`BranchGraph` (visual lineage), effective memory list, create branch,
staging form with JSON/text content + rationale, working context +
unstage, commit checkpoint, `DiffViewerModal` (category badges +
conflict resolution + selected merge), 1-click rollback, lock toggle,
sync mode switch, and manual sync. The client uses the relative path `/api`
so it works both in dev mode (Vite proxy) and with the build served by
Express from `web/dist`. Phase 7–9 targets: API token input when auth is
enabled, search bar, lock TTL indicator, and an audit viewer panel.

---

## 9. Security Architecture — Six Layers (Security by Design)

Each layer maps the invariants in `AGENTS.md` to technical enforcement:
(1) *Zero Direct Write to Main Brain*, (2) *Strict Branch Isolation*,
(3) *Prompt Injection & Poisoning Guard*, (4) *Secret Redaction*,
(5) *Immutable Audit Trail & Soft-Delete*, and
(6) *Least Privilege MCP*.
The "Status" column distinguishes what already exists at baseline from what
is a phase target.

| Layer | Invariant | Technical enforcement | Status |
| --- | --- | --- | --- |
| 1. Database & storage integrity | 5 (immutable & soft-delete) | Foreign keys ON, WAL for local read/write concurrency, CHECK/UNIQUE constraints, insert-only architecture for `memory_units`/`checkpoints`/`audit_logs`, soft-delete via `Archived`, rollback only moves pointers. Target: versioned migrations + `schema_migrations` so schema changes do not break older databases | Mostly in place; migrations = Phase 10 |
| 2. Engine (domain) | 1 & 2 (zero direct write, isolation) | `is_main` validation first in `stageMemoryChange`/`commitCheckpoint`; all resolvers filtered by `branch_id` + `base_checkpoint_id`; transactional merge; unique lock per topic; layer order Working > Delta > Base | In place; validation of non-Main checkpoint pins added in Phase 2 |
| 3. Untrusted data & redaction | 3 & 4 (prompt injection, secret redaction) | Memory output to AI is wrapped in *untrusted data framing*; per-unit payload size is validated; a regex scanner masks API keys/GitHub tokens/Bearer/private keys/`password`/`secret` as `[REDACTED]` **before** insert into working context/memory (including manual merge content). All public paths (REST/MCP/UI/engine) pass through the same filter | Phase 2 target (`src/core/security/`) |
| 4. REST API | 1, 2, 4, 6 (partial) | Target: Bearer token middleware `BRAIN_API_TOKEN` for all of `/api/*` except `GET /api/health` (401 on mismatch), CORS allowlist `ALLOWED_ORIGINS` (default only the localhost dev origin), 2 MB JSON body limit retained, per-route input schema validation → structured 400. Current baseline: open CORS, no auth — **only safe on localhost** | Phase 7 target |
| 5. MCP server (least privilege) | 3 & 6 | Explicit tool allowlist; `selectiveMergeToMain` and `createMainBrain` are never exposed; new tools only as declared by a phase (Phase 8: search/unstage/sync); all memory-bearing output passes through the layer-3 sanitizer. Local stdio transport | Allowlist in place; +3 tools & full guard = Phase 8 |
| 6. Audit, competing access & operations | 2, 5 (and supporting 1/4/6) | Complete audit including stage/unstage (Phase 3), lock TTL + lazy expiration + `LOCK_EXPIRED` so crashed clients do not hold locks forever (Phase 4), CI (`tsc`, 5+ tests, web build) and a clean `npm audit` (Phase 10) as a security anti-regression gate | Checkpoint/merge/lock/sync/rollback already audited; the rest are Phase 3, 4, 10 targets |

Main threat model countered by these six layers:

1. **Main Brain bypass** — an AI or script writes directly to the Main branch.
2. **Cross-branch leakage** — one AI's experiments are readable by another AI.
3. **Memory poisoning / prompt injection** — text in memory masquerades
   as system instructions for the next AI that reads it.
4. **Secret leakage** — credentials embedded in content are then sent
   along to other AIs, the audit log, or diffs.
5. **History erasure** — a hard delete that wipes out the decision trail
   and makes rollback/audit impossible.
6. **Excessive privilege via MCP** — an AI client modifies the Main Brain
   without a human decision.

Architectural honesty note: at baseline, `actor_identity` is a
caller-supplied string (including a hard-coded demo value in the UI), not an
authenticated identity. The audit trail therefore has value as a local
operational trail; it only becomes strong evidence once Phase 7 auth is in
place. Documentation and UI must not claim otherwise.

---

## 10. Binding Architecture Decisions

1. **Local SQLite first.** A single database file (`BRAIN_DB_PATH`), WAL,
   synchronous single-process access. Sufficient for local multi-AI
   workflows; not a multi-instance design. Do not introduce an ORM/database
   server outside a phase's tasks.
2. **Append-only history.** Memories and checkpoints are never
   updated/deleted by the engine; corrections are always a new version or
   `Archived`. The moving head pointers are `branches`/
   `repositories`, not historical rows.
3. **Pointer inheritance, not copies.** Identity and lineage follow
   checkpoints rather than copying content. A branch is `(base_checkpoint_id,
   head_checkpoint_id)` plus its own delta.
4. **Diff is always 3-way against the common ancestor.** Comparing a branch
   directly to Main without the base would misclassify Main changes that
   the branch did not touch.
5. **Humans keep control of merge.** Automation may prepare diffs,
   syncs, and searches; the decision for knowledge to enter the Main Brain
   remains with humans (authenticated REST/Web UI).
6. **No features outside the vision.** No embeddings/vector store,
   external queues, or multi-tenancy in the Phase 1–10 blueprint. Search
   uses SQLite FTS5 (Phase 6), not an external search service.

---

## 11. Evolution per Phase (Map to EXECUTION_PLAN)

| Phase | Resulting architectural change |
| --- | --- |
| 1 | Folders `docs/`, `src/core`, `src/db`, `src/api`, `src/mcp`, `src/scripts`, `src/types`; `canonical-json.ts`; behavior & schema unchanged |
| 2 | `src/core/security/{secret-redactor,sanitizer}.ts`; Main-only pin validation; security tests |
| 3 | Audit for stage/unstage; proof that soft-delete & rollback do not remove rows |
| 4 | `expires_at` column on locks, lazy expiration, renew, `LOCK_EXPIRED` audit |
| 5 | Diff uses canonical JSON; stricter conflict-resolution validation; post-merge Follow Main sync |
| 6 | FTS5 virtual table + `searchMemories` + search endpoint |
| 7 | Bearer auth middleware, CORS allowlist, per-route input validation |
| 8 | MCP 11 → 14 tools (search/unstage/sync) with the least-privilege gate kept intact |
| 9 | UI for search, lock TTL, audit viewer, clarified Diff Viewer |
| 10 | `schema_migrations` + runner, clean dependency audit, GitHub Actions CI, Docker & `.env.example`, final accurate README/CAPABILITIES |

The tasks, prohibitions, and Definition of Done for each phase are binding
in `EXECUTION_PLAN_PHASE_1_TO_10.md`. If this document and the execution
document differ, the **Phase** sections of the execution document determine
the *work*, and the security sections here determine the *boundaries that
must not be crossed*.

---

## 12. Short Glossary

- **Main Brain** — the protected primary knowledge repository;
  the only `is_main` branch.
- **AI Variant** — a specialist AI branch (Developer, Research, Experiment, …).
- **AI Working Context** — a branch's staged draft space, before commit.
- **Memory Checkpoint** — an immutable changeset containing mutations + audit metadata.
- **Memory Edit Lock** — an edit lock on one `topic_key` per repository.
- **Brain Diff / Brain Diff Viewer** — the 3-way comparison report and its UI.
- **Selective Merge** — per-topic selective merging from a branch into the Main Brain.
- **Base / Delta Layer** — the referenced parent snapshot vs the branch's local changes.
- **Canonical JSON** — deterministic serialization with recursively sorted keys.

**ONE BRAIN. MANY AI BRAINS.**
