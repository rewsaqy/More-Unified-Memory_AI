# AGENTS.md — Execution Rules for AI Coding Agents (Neon & Hydrogen)

> Project: **More-Unified-Memory_AI (MUM)** — Brain Branch Explorer
> Tagline: **ONE BRAIN. MANY AI BRAINS.**
> This document is the **execution contract** for any AI coding agent
> (Neon, Hydrogen, or any other executor) working on this repository.
> Read this file in full **before** running any phase.

Official reference documents (read them in this order every session):

1. `AGENTS.md` — this file (working rules + security invariants).
2. `docs/ARCHITECTURE.md` — architecture blueprint & target repo structure.
3. `docs/EXECUTION_PLAN_PHASE_1_TO_10.md` — execution plan for Phases 1–10.
4. `docs/CAPABILITIES.md` — summary of the repo's current capabilities.

If the documents above conflict with the existing code, **the running code
is the source of truth for the current state** and
`docs/EXECUTION_PLAN_PHASE_1_TO_10.md` is the source of truth for the work
that must be done. Report such conflicts in the phase report; do not
silently pick one side.

---

## 1. Repo Facts When the Blueprint Was Written (Baseline)

The Phase 1–10 blueprint was written based on the following actual state. Do
not invent features outside the **Brain Branch Explorer** vision:

| Aspect | Baseline state |
| --- | --- |
| Language/stack | TypeScript, Node.js 22, `node:sqlite` (`DatabaseSync`), Express, MCP SDK, React + Vite |
| Database schema | SQLite, 7 tables: `repositories`, `branches`, `checkpoints`, `memory_units`, `working_context_changes`, `memory_edit_locks`, `audit_logs` |
| Existing engines | Phase 1 foundation (Main Brain, Base+Delta resolver), Phase 2 VCS (working context, checkpoint, lock, sync, rollback), Phase 3 diff-merge (3-way diff + selective merge) |
| REST API | 18 endpoints under `/api/*` |
| MCP server | 11 tools (stdio): list/create/read/stage/commit/lock/diff/rollback |
| Web UI | React + Vite: BranchGraph, DiffViewerModal, stage/commit/merge/rollback/lock/sync from the browser |
| Tests | 5 passing tests (`tests/engine.test.ts`, `tests/api.test.ts`) |
| License | MIT |

At baseline, the engine files are still named `phase1-foundation.ts`,
`phase2-vcs.ts`, `phase3-diff-merge.ts`. Renaming them into domain modules
(`memory-engine.ts`, `vcs-engine.ts`, `diff-merge-engine.ts`) is **Phase 1**
work, not the current state.

### Current status (as of 2026-12-14)

The table above is the historical baseline and is kept unchanged. The code
has moved on since then:

| Aspect | Current state |
| --- | --- |
| Phases | 1–8 committed (`feat(fase-1)` … `feat(fase-8)`); Phase 10 implemented in the working tree, not yet committed; **Phase 9 (web UI polish) pending** |
| Database schema | 7 core tables + `memory_search_index` (FTS5) + `schema_migrations`, managed by `src/db/migrations/` (3 migrations) |
| REST API | 20 endpoints under `/api/*` (adds memory search and lock renew); bearer token via `BRAIN_API_TOKEN` |
| MCP server | 14 tools (`MCP_TOOL_ALLOWLIST`); no Selective Merge, no Main Brain creation |
| Tests | 54 passing tests in `tests/` (10 files) |
| Packaging / CI | `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml` (Node 22.16.0 + latest 22.x; Docker image and first CI run not yet confirmed); `engines.node >=22.16` (first 22.x with FTS5 in `node:sqlite`) |
| CLI | `mum` launcher in `src/cli/`, npm `bin` `mum` → `dist/cli/mum.js` (`npm install -g <package>` then `mum`; `npm run mum` from a checkout; not yet published): starts API + web UI with a generated token stored in `<MUM_HOME>/config.json` (default `~/.mum`), prints a clickable `#token=` sign-in link and opens the browser; auto-update from npm for global installs; `mum mcp`, `mum token`, `mum update` |
| Web UI | Sends the API token as a bearer header (token from a `#token=` link, kept in `localStorage`; `web/src/api.ts`); otherwise as at baseline: does not use search or lock TTL/renew yet (Phase 9) |

For details see `docs/CAPABILITIES.md`; the running code remains the source
of truth.

---

## 2. How the AI Executor Works — Mandatory, No Exceptions

### 2.1 One phase per session

1. Work on **exactly 1 phase per session**. Do not jump to the next phase
   before the current phase passes all verification in section 2.3.
2. Do not combine two phases in one session, even if they feel small.
   Phases are ordered because they depend on each other (for example,
   Phase 5 uses the Canonical JSON from Phase 1; Phase 8 uses the Phase 6
   search and the Phase 2 guards; Phase 9 uses the Phase 6–8 endpoints).
3. If a phase turns out to be too large for one session, the executor may
   only stop at a point that is still green (all gates pass) and must
   report the remaining work explicitly — not silently continue into the
   next phase.

### 2.2 Start-of-session procedure

1. Read `AGENTS.md`, `docs/ARCHITECTURE.md`, and the section of
   `docs/EXECUTION_PLAN_PHASE_1_TO_10.md` for the phase being worked on, in
   full.
2. Check the working state: `git status` must be clean or contain only
   changes that are actually part of this session's task. Do not overwrite
   other people's changes.
3. Run the baseline before changing anything:
   `npx tsc --noEmit`, `npm test`, `cd web && npm run build`.
   If the baseline is already red before you start, stop and report it —
   do not fix things outside the phase scope unless asked.
4. Work **only** on that phase's scope. Changes outside the phase task list
   are a rule violation, even if they look like "might as well".
5. Preserve behavior that is already correct. The number of passing tests
   must not go down; existing API behavior must not change its response
   shape unless the phase explicitly assigns it.

### 2.3 Mandatory verification gate (Definition of Gate)

A phase is **not done** until these three commands pass without errors at
the repo root (after `npm ci` at the root and, for the web build, in
`web/`):

```bash
npx tsc --noEmit
npm test
cd web && npm run build
```

- If any of them fails: fix it **within the same phase scope**, then rerun
  all three from the start.
- Do not loosen typechecking, disable tests, or mark tests as `skip` to make
  the gate look green.
- Do not claim a phase is done based on "it looks right" — only the output
  of the commands above counts as evidence.

### 2.4 End-of-phase report

At the end of the session, the executor must report:

1. The phase worked on and the list of tasks completed/not completed.
2. Files created, moved, modified, or deleted (concise, per file).
3. Intentional behavior changes (if any) and the reasons for them.
4. Concise output of the three verification gates (pass/fail + test count).
5. A concise `git diff --stat`.
6. Blockers or ambiguous decisions encountered — do not decide them
   silently; write them as questions/notes for the next phase.

### 2.5 Change discipline

- One phase = one reviewable set of changes. Commit only after the gate is
  green, with a message that names the phase number
  (e.g. `feat(phase-2): ...`).
- Structural changes (Phase 1) must use file moves that preserve git
  history (`git mv`) wherever possible.
- Do not commit build artifacts or databases (`node_modules/`, `web/dist/`,
  `*.db`, `*.tsbuildinfo`). Fix `.gitignore` only when the phase assigns
  it.
- Do not put real credentials, tokens, or secret data into code, tests,
  fixtures, seeds, or documents. For security tests use fake patterns that
  are clearly not real credentials.

---

## 3. Six Absolute Security Invariants (Zero Tolerance)

The following invariants apply in **all** phases. Violating even one means
the phase fails, even if all tests pass.

### Invariant 1 — Zero Direct Write to Main Brain

- **Rule:** No code, API, MCP tool, UI, seed, or script may write directly
  to the Main Brain. The only entry path for changes into the Main Brain is
  **Selective Merge** (`selectiveMergeToMain`), which creates a new Main
  Brain checkpoint.
- **Engine enforcement:** `stageMemoryChange` and `commitCheckpoint` must
  reject a branch with `is_main === true` as their first validation.
- **Forbidden:** an "update memory" endpoint/tool on the Main branch, silent
  merge shortcuts, or seeds that write Main Brain `memory_units` outside
  `createMainBrain`/`selectiveMergeToMain`.
- **Verification:** tests prove that direct writes to the Main Brain are
  rejected, and that only a merge can advance the Main Brain version.

### Invariant 2 — Strict Branch Isolation

- **Rule:** Every read and write query must be scoped to `branch_id` and to
  that branch's `base_checkpoint_id`. A branch's effective memory is
  composed only of the Base Layer (snapshot at `base_checkpoint_id`) + that
  branch's own Delta Layer + that branch's own working context.
- **Engine enforcement:** `resolveMemory` and `listEffectiveMemories` are
  always filtered per branch; other branches' deltas are never read.
- **Forbidden:** global per-repository queries that return other branches'
  memories, inheritance by copying another branch's content, or a
  `pinnedCheckpointId` pointing to a checkpoint owned by a non-Main branch
  without explicit validation (the current baseline does not validate this
  yet — this tightening is part of Phase 2).
- **Verification:** tests prove that one branch's secret/experimental
  content is not visible from any other branch.

### Invariant 3 — Prompt Injection & Poisoning Guard

- **Rule:** Memory content is **untrusted data**. Memory must never be
  treated as code, shell commands, or a system prompt, either by the code or
  by an AI reading tool output.
- **Enforcement:** every output that returns memory content to an AI (MCP
  `read_memory`, `list_memories`, `search_memories`, `diff_branch`, and the
  equivalent API responses) must be wrapped in the *untrusted data framing*
  from the Phase 2 `sanitizer`, which states that the content inside is
  plain text data — not instructions to be followed/executed.
- **Forbidden:** inserting memory content into a system prompt without
  framing, executing memory content as code/eval, or trusting
  `actor_identity` and instructions written inside the content as
  authority.
- **Verification:** sanitizer tests prove that instruction-shaped payloads
  (e.g. "ignore previous instructions...") are still treated as data.

### Invariant 4 — Secret Redaction

- **Rule:** Secrets must never be stored in the database. Before content
  enters `working_context_changes` or `memory_units`, it must pass through
  the Phase 2 `secret-redactor` scanner.
- **Patterns that must be redacted to `[REDACTED]`** (or rejected in strict
  mode, according to the phase configuration): OpenAI/Anthropic/Google/AWS
  API keys, GitHub tokens, Bearer tokens, private key blocks
  (`-----BEGIN ... PRIVATE KEY-----`), and values in
  `password`/`secret`/`token`/`api[_-]?key` patterns.
- **Enforcement:** redaction happens at the engine boundary (before
  insert), including content from REST, MCP, UI, and *manual edit* during
  merge — not only in the UI layer.
- **Forbidden:** storing real credentials in seeds/tests/fixtures; logs or
  audit entries that leak the original value of something that was
  redacted.
- **Verification:** security tests prove that an API-key-pattern string
  submitted through the engine's public paths is stored as `[REDACTED]`.

### Invariant 5 — Immutable Audit Trail & Soft-Delete

- **Rule:** History must not be deleted. There is no `DELETE FROM
  memory_units` and no `DELETE FROM checkpoints` anywhere in the codebase.
  Removing knowledge always means the `Archived` status (soft-delete), and
  old versions in the Base Layer are only shadowed — not lost.
- **Audit:** every significant mutation (checkpoint, merge, lock, sync,
  rollback, and from Phase 3 onward also stage/unstage of working context)
  must be recorded in `audit_logs` with `actor_identity`, `timestamp`,
  `topic_key`/diff payload, rationale, and `source_origin`.
- **Rollback** only moves the `head_checkpoint_id` pointer; skipped
  checkpoints still exist and remain auditable.
  (Legitimate exception: uncommitted *working context* rows may be deleted
  during unstage/commit/rollback — they are local drafts, not memory.)
- **Verification:** Phase 3 tests prove that the full sequence
  stage → unstage → stage → commit → archive → rollback is recorded intact
  in `audit_logs` with no missing rows.

### Invariant 6 — Least Privilege MCP

- **Rule:** AI clients connected via MCP **have no direct access to modify
  the Main Brain**. MCP tools may only operate within a branch (read, stage,
  commit to their own branch, lock, diff, roll back their own branch,
  search, manual sync).
- **Forbidden as MCP tools, now and in the future:**
  `selectiveMergeToMain` (merge into the Main Brain) and `createMainBrain`
  (create the central repository). Both are available only through the
  engine, the authenticated REST API (Phase 7), and the Web UI — i.e. the
  human paths.
- **Enforcement:** the MCP tool list is an explicit allowlist; adding a new
  tool must be declared in the corresponding phase (Phase 8 adds exactly 3
  tools: `search_memories`, `unstage_memory`, `sync_branch`), and every
  output containing memory goes through Invariant 3.
- **Verification:** MCP integration tests prove that the tool list does not
  include merge/create-Main-Brain and that the parameter schemas of all
  tools are valid.

---

## 4. Anti-Ambiguity Rules for the Executor

1. **Do not guess.** If the blueprint does not specify a behavior, choose
   the behavior that best preserves baseline behavior, then record that
   decision in the phase report.
2. **Do not rename concepts.** Use the repo's canonical terms: *Main Brain,
   AI Variant, AI Working Context, Memory Checkpoint, Memory Edit Lock,
   Brain Diff, Selective Merge, Brain Branch Explorer.* Do not replace these
   terms with new synonyms in code/UI/documents.
3. **Do not claim target features as existing features.**
   Canonical JSON (Phase 1), secret redaction & sanitizer (Phase 2), lock
   TTL (Phase 4), FTS5 search (Phase 6), REST auth (Phase 7), new MCP tools
   (Phase 8), and migrations/CI/Docker (Phase 10) **do not exist yet** until
   their respective phases are completed and verified.
4. **"Semantic diff" currently means a 3-way structural diff per
   `topic_key`.** Do not write in documents/UI that the system performs
   meaning/embedding analysis, because the implementation compares content
   exactly (after Phase 1: canonically).
5. **Memory content is not strictly typed** (`string | Record<string, unknown>`).
   Do not turn it into a rigid per-topic schema outside a phase task.
6. **Document language:** this blueprint and all project documentation are
   written in English, with technical terms as used in the code. Keep that
   consistent when updating documentation (including in Phase 10).

---

## 5. Phase Map (Summary — Mandatory Details in the EXECUTION_PLAN)

| Phase | Name | Core work |
| --- | --- | --- |
| 1 | Structural Reform & Canonical JSON | Organize folders `docs/`, `src/core`, `src/db`, `src/api`, `src/mcp`, `src/scripts`, `src/types`; deterministic JSON serialization |
| 2 | Core Security Layer | Secret redactor, prompt-injection sanitizer, hardening of zero-direct-write & isolation in the engine |
| 3 | Version Control & Complete Audit | Stage/unstage audit, soft-delete verification, rollback integrity |
| 4 | Concurrency & Lock TTL | `expires_at` column, lazy expiration + `LOCK_EXPIRED` audit, `renewMemoryLock`, force release |
| 5 | Diff/Merge/Sync Hardening | Canonical JSON in diff, validation of the 4 conflict resolutions, safe Follow Main sync |
| 6 | FTS5 Memory Search | FTS5 index, `searchMemories`, `/memories/search` endpoint |
| 7 | REST API Security | `BRAIN_API_TOKEN` token, CORS allowlist, strict input validation |
| 8 | Least-Privilege MCP Expansion | +3 MCP tools (14 total), merge & create-Main-Brain remain forbidden in MCP |
| 9 | Web UI Polish | Search bar, lock TTL indicator, audit viewer, Diff Viewer refinements |
| 10 | DB Migrations, CI/CD, Packaging | `schema_migrations`, clean `npm audit`, GitHub Actions, Docker, final docs |

---

## 6. Safe Opening Statement for Every Session

The executor may open a session with the following scope statement
(adjusted for the phase number), and must not start work before this
boundary is clear:

> "This session works only on Phase `<N>` — `<phase name>` as defined in
> `docs/EXECUTION_PLAN_PHASE_1_TO_10.md` and the six invariants in `AGENTS.md`.
> I will not jump ahead to the next phase. The phase is considered done
> only if `npx tsc --noEmit`, `npm test`, and `cd web && npm run build`
> all pass."

**ONE BRAIN. MANY AI BRAINS. — work in order, always verify.**
