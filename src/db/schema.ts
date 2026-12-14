import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from './connection.ts';

/**
 * Opens the database (via `connection.ts`) and applies the SQLite schema
 * used by the Brain Branch Explorer engine.
 */
export function initializeDatabase(dbPath: string = ':memory:'): DatabaseSync {
  const db = openDatabase(dbPath);
  applySchema(db);
  return db;
}

/**
 * Applies the base schema. Kept separate from connection concerns so the
 * upcoming migration layer can build on it without changing callers.
 */
export function applySchema(db: DatabaseSync): void {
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
      expires_at TEXT DEFAULT NULL,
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

  applyLockTtlColumn(db);
  applySearchIndex(db);
}

/**
 * Fase 6: SQLite FTS5 index over COMMITTED memory units only (working context
 * drafts are never indexed). Kept in sync by an AFTER INSERT trigger on
 * memory_units (rows there are append-only), and rebuildable from scratch with
 * `rebuildSearchIndex`. A database that predates the index is backfilled once.
 */
function applySearchIndex(db: DatabaseSync): void {
  const exists = db
    .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'memory_search_index'`)
    .get();
  db.exec(`
    CREATE VIRTUAL TABLE IF NOT EXISTS memory_search_index USING fts5(
      version_id UNINDEXED,
      repository_id UNINDEXED,
      topic_key,
      content,
      tokenize = 'unicode61 remove_diacritics 0'
    );

    CREATE TRIGGER IF NOT EXISTS memory_units_search_ai AFTER INSERT ON memory_units BEGIN
      INSERT INTO memory_search_index (version_id, repository_id, topic_key, content)
      VALUES (new.version_id, new.repository_id, new.topic_key, new.content);
    END;
  `);
  if (!exists) rebuildSearchIndex(db);
}

/** Rebuilds the FTS5 index entirely from committed memory_units. */
export function rebuildSearchIndex(db: DatabaseSync): void {
  db.exec(`
    DELETE FROM memory_search_index;
    INSERT INTO memory_search_index (version_id, repository_id, topic_key, content)
      SELECT version_id, repository_id, topic_key, content FROM memory_units;
  `);
}

/** Default Memory Edit Lock TTL used when backfilling locks created before Fase 4. */
export const DEFAULT_LOCK_TTL_MINUTES = 30;

function hasColumn(db: DatabaseSync, table: string, column: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === column);
}

/**
 * Fase 4: idempotently adds `memory_edit_locks.expires_at` to databases created
 * before lock TTL existed, and backfills legacy locks with acquired_at + 30 min.
 * Never drops or rewrites any other data.
 */
function applyLockTtlColumn(db: DatabaseSync): void {
  if (!hasColumn(db, 'memory_edit_locks', 'expires_at')) {
    db.exec(`ALTER TABLE memory_edit_locks ADD COLUMN expires_at TEXT DEFAULT NULL`);
  }
  db.exec(
    `UPDATE memory_edit_locks
       SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', acquired_at, '+${DEFAULT_LOCK_TTL_MINUTES} minutes')
     WHERE expires_at IS NULL`
  );
  db.exec(`CREATE INDEX IF NOT EXISTS idx_memory_edit_locks_expiry ON memory_edit_locks(repository_id, expires_at)`);
}
