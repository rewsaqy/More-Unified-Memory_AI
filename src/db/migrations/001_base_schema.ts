import type { DatabaseSync } from 'node:sqlite';
import { indexExists, tableExists, type Migration } from './types.ts';

/** The seven core tables of the Brain Branch Explorer engine. */
export const CORE_TABLES = [
  'repositories',
  'branches',
  'checkpoints',
  'memory_units',
  'working_context_changes',
  'memory_edit_locks',
  'audit_logs',
] as const;

const BASE_INDEXES = [
  'idx_memory_units_branch_topic',
  'idx_memory_units_checkpoint',
  'idx_checkpoints_branch',
  'idx_audit_logs_repo',
] as const;

/**
 * 001 — base schema (pre-Phase-4 shape). `memory_edit_locks.expires_at` is
 * added by 002 so every database, fresh or legacy, follows the same path.
 * All statements use IF NOT EXISTS so a partially-created legacy database is
 * completed without touching existing tables or rows.
 */
export const migration001: Migration = {
  version: 1,
  name: 'base_schema',
  isReflectedInLegacySchema(db: DatabaseSync): boolean {
    return CORE_TABLES.every((t) => tableExists(db, t)) && BASE_INDEXES.every((i) => indexExists(db, i));
  },
  up(db: DatabaseSync): void {
    db.exec(`
      CREATE TABLE IF NOT EXISTS repositories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        current_version TEXT NOT NULL DEFAULT 'v1.0',
        head_checkpoint_id TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS branches (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        name TEXT NOT NULL,
        role_description TEXT NOT NULL DEFAULT '',
        is_main INTEGER NOT NULL DEFAULT 0,
        base_checkpoint_id TEXT NOT NULL,
        head_checkpoint_id TEXT NOT NULL,
        sync_mode TEXT NOT NULL CHECK (sync_mode IN ('Follow Main', 'Pinned Snapshot', 'Manual Sync')),
        status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Archived')),
        pending_sync_conflicts TEXT DEFAULT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        UNIQUE (repository_id, name)
      );

      CREATE TABLE IF NOT EXISTS checkpoints (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        parent_checkpoint_id TEXT DEFAULT NULL,
        version_label TEXT NOT NULL,
        actor_identity TEXT NOT NULL,
        commit_rationale TEXT NOT NULL,
        source_origin TEXT NOT NULL,
        diff_payload TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS memory_units (
        version_id TEXT PRIMARY KEY,
        memory_id TEXT NOT NULL,
        repository_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        checkpoint_id TEXT NOT NULL,
        parent_version_id TEXT DEFAULT NULL,
        topic_key TEXT NOT NULL,
        content TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('Active', 'Modified', 'Archived')),
        actor_identity TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
        FOREIGN KEY (checkpoint_id) REFERENCES checkpoints(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS working_context_changes (
        id TEXT PRIMARY KEY,
        branch_id TEXT NOT NULL,
        memory_id TEXT DEFAULT NULL,
        topic_key TEXT NOT NULL,
        proposed_content TEXT DEFAULT NULL,
        operation TEXT NOT NULL CHECK (operation IN ('Add', 'Update', 'Delete')),
        actor_identity TEXT NOT NULL,
        rationale TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
        UNIQUE (branch_id, topic_key)
      );

      CREATE TABLE IF NOT EXISTS memory_edit_locks (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        topic_key TEXT NOT NULL,
        locked_by_branch_id TEXT NOT NULL,
        locked_by_actor TEXT NOT NULL,
        reason TEXT NOT NULL DEFAULT '',
        acquired_at TEXT NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
        FOREIGN KEY (locked_by_branch_id) REFERENCES branches(id) ON DELETE CASCADE,
        UNIQUE (repository_id, topic_key)
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        repository_id TEXT NOT NULL,
        branch_id TEXT NOT NULL,
        checkpoint_id TEXT DEFAULT NULL,
        action_type TEXT NOT NULL,
        actor_identity TEXT NOT NULL,
        source_origin TEXT NOT NULL,
        rationale TEXT NOT NULL,
        diff_payload TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_memory_units_branch_topic ON memory_units(branch_id, topic_key);
      CREATE INDEX IF NOT EXISTS idx_memory_units_checkpoint ON memory_units(checkpoint_id);
      CREATE INDEX IF NOT EXISTS idx_checkpoints_branch ON checkpoints(branch_id);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_repo ON audit_logs(repository_id, created_at);
    `);
  },
};
