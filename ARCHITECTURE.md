# ARCHITECTURE — BRAIN BRANCH EXPLORER
> **Tagline:** ONE BRAIN. MANY AI BRAINS.
> **Category:** Version Control System (VCS) for AI Knowledge & Memory Evolution
> **Core Metaphor:** Plastic SCM / GitKraken applied to semantic AI memory and context orchestration.

---

## 1. PARADIGM & CORE PHILOSOPHY
- **Target Paradigm:** Multiple specialized AI agents (*AI Variants*) operate on isolated branches of a central knowledge repository (*Main Brain*). AI acts as an **active contributor** that evolves local knowledge, commits checkpoints, runs semantic diffs, and selectively merges verified knowledge back to Main Brain.

## 2. DOMAIN GLOSSARY (SCM-TO-AI MAPPING)
- **Main Brain** (`Repository`): Protected Single Source of Truth. Never overwritten directly.
- **AI Variant** (`Branch`): Independent specialist AI branch (e.g., `Developer AI`, `Research AI`, `Experiment AI`).
- **AI Working Context** (`Workspace`): Active session layer where AI reads, reasons, and stages *uncommitted memory changes*.
- **Memory Checkpoint** (`Changeset / Commit`): Immutable save point recording a batch of memory mutations + audit metadata. Enables 1-click rollback.
- **Memory Edit Lock** (`File Lock`): Concurrency lock on critical memory topics to prevent simultaneous conflicting edits across branches. Other branches retain read-only access.
- **Brain Diff Viewer** (`Diff Tool`): Semantic comparison engine categorizing branch divergences into `Add`, `Update`, `Delete (Archived)`, and `Conflict`.
- **Selective Memory Merge** (`Merge`): Granular cherry-pick merge from an AI Variant into Main Brain with explicit conflict resolution.
- **Brain Branch Explorer** (`Branch Explorer UI`): Interactive visual tree graph mapping all branches, checkpoints, and memory evolution history.

## 3. NON-NEGOTIABLE SYSTEM INVARIANTS
1. **Protected Main Brain:** No AI Variant can mutate Main Brain directly. All mutations pass through `Checkpoint -> Brain Diff Viewer -> Selective Merge`.
2. **Strict Branch Isolation:** Experiments or conflicting facts in one branch MUST NEVER leak into another branch or Main Brain unless explicitly merged and synced.
3. **Reference-Based Inheritance (NO FULL DUPLICATION):** A branch stores only a **read-only pointer** to a Main Brain snapshot (`base_checkpoint_id`) plus its own local mutations (`Delta Layer`).
4. **Soft-Delete First (Immutable History):** Never hard-delete obsolete memories. Mark them as `Archived`.
5. **Mandatory Audit Metadata:** Every checkpoint/mutation records `actor_identity`, `timestamp`, `diff_payload`, `commit_rationale`, and `source_origin`.
6. **Selective Merge Only:** Users cherry-pick individual memory units to merge.

## 4. DATABASE SCHEMA (PHASE 1 DATA FOUNDATION)

1. **`repositories` (`Main Brain`)**
   - `id` (TEXT PK), `name` (TEXT), `description` (TEXT), `current_version` (TEXT, e.g. `v1.0`), `head_checkpoint_id` (TEXT), `created_at` (TEXT)
2. **`branches` (`AI Variant`)**
   - `id` (TEXT PK), `repository_id` (TEXT FK), `name` (TEXT), `role_description` (TEXT), `is_main` (INTEGER 0/1), `base_checkpoint_id` (TEXT — read-only pointer to Main Brain snapshot), `head_checkpoint_id` (TEXT — latest checkpoint on this branch), `sync_mode` (`Follow Main` | `Pinned Snapshot` | `Manual Sync`), `status` (`Active` | `Archived`), `created_at` (TEXT)
3. **`checkpoints` (`Memory Checkpoint`)**
   - `id` (TEXT PK), `repository_id` (TEXT FK), `branch_id` (TEXT FK), `parent_checkpoint_id` (TEXT nullable), `version_label` (TEXT, e.g. `v1.0`, `v1.1`), `actor_identity` (TEXT), `commit_rationale` (TEXT), `source_origin` (TEXT), `diff_payload` (TEXT JSON), `created_at` (TEXT)
4. **`memory_units` (Immutable versioned snapshots of Atomic Memory Units)**
   - `version_id` (TEXT PK), `memory_id` (TEXT — permanent UUID across versions), `repository_id` (TEXT FK), `branch_id` (TEXT FK), `checkpoint_id` (TEXT FK), `parent_version_id` (TEXT nullable), `topic_key` (TEXT), `content` (TEXT JSON/structured), `status` (`Active` | `Modified` | `Archived`), `actor_identity` (TEXT), `created_at` (TEXT)
5. **`working_context_changes` (`AI Working Context` — uncommitted staged mutations)**
   - `id` (TEXT PK), `branch_id` (TEXT FK), `memory_id` (TEXT nullable), `topic_key` (TEXT), `proposed_content` (TEXT JSON), `operation` (`Add` | `Update` | `Delete`), `actor_identity` (TEXT), `rationale` (TEXT), `created_at` (TEXT)
6. **`memory_edit_locks` (`Memory Edit Lock`)**
   - `id` (TEXT PK), `repository_id` (TEXT FK), `topic_key` (TEXT UNIQUE per repo when active), `locked_by_branch_id` (TEXT FK), `locked_by_actor` (TEXT), `reason` (TEXT), `acquired_at` (TEXT)
7. **`audit_logs` (Immutable compliance & mutation trail)**
   - `id` (TEXT PK), `repository_id` (TEXT FK), `branch_id` (TEXT), `checkpoint_id` (TEXT nullable), `action_type` (TEXT), `actor_identity` (TEXT), `source_origin` (TEXT), `rationale` (TEXT), `diff_payload` (TEXT JSON), `created_at` (TEXT)

## 5. READ RESOLUTION LOGIC (BASE + DELTA)
When an AI Variant reads a `topic_key` (or lists all effective memories):
1. Check `working_context_changes` (if `includeUncommitted = true`) for uncommitted local staged changes.
2. Query the branch's **Delta Layer** (committed `memory_units` belonging to this branch up to its `head_checkpoint_id`).
3. If a local override exists (even if `Archived`), return the Delta version (so archived topics in Delta hide the Base version).
4. Otherwise, fallback to the referenced **Base Layer** (Main Brain snapshot at `branch.base_checkpoint_id`).

## 6. IMPLEMENTATION PHASES
- **Phase 1:** Data Foundation (SQLite schema, Atomic Memory, Checkpoint/Audit, Base + Delta Resolver).
- **Phase 2:** VCS Engine (Branching, AI Working Context staging, Memory Edit Lock, Sync Modes, Instant Rollback).
- **Phase 3:** Semantic Diff & Merge (3-Way Diff, Conflict Detection, Selective Merge + Conflict Resolution, Main Brain `v1.0 -> v1.1`).
- **Phase 4:** Connectivity & UI (REST API, MCP Server, Visual Brain Branch Explorer & Brain Diff Viewer).
