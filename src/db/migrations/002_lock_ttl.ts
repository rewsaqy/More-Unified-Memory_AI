import type { DatabaseSync } from 'node:sqlite';
import { hasColumn, indexExists, tableExists, type Migration } from './types.ts';

/** Default Memory Edit Lock TTL used when backfilling locks created before Phase 4. */
export const DEFAULT_LOCK_TTL_MINUTES = 30;

/**
 * 002 — Phase 4 Memory Edit Lock TTL: adds `memory_edit_locks.expires_at`,
 * backfills legacy locks with acquired_at + 30 min, and adds the expiry index.
 * Guarded so it never fails or rewrites data on a partially-upgraded database.
 */
export const migration002: Migration = {
  version: 2,
  name: 'memory_edit_locks_expires_at',
  isReflectedInLegacySchema(db: DatabaseSync): boolean {
    if (!tableExists(db, 'memory_edit_locks')) return false;
    if (!hasColumn(db, 'memory_edit_locks', 'expires_at')) return false;
    if (!indexExists(db, 'idx_memory_edit_locks_expiry')) return false;
    const missing = db.prepare(`SELECT 1 FROM memory_edit_locks WHERE expires_at IS NULL LIMIT 1`).get();
    return !missing;
  },
  up(db: DatabaseSync): void {
    if (!hasColumn(db, 'memory_edit_locks', 'expires_at')) {
      db.exec(`ALTER TABLE memory_edit_locks ADD COLUMN expires_at TEXT DEFAULT NULL`);
    }
    db.exec(
      `UPDATE memory_edit_locks
         SET expires_at = strftime('%Y-%m-%dT%H:%M:%fZ', acquired_at, '+${DEFAULT_LOCK_TTL_MINUTES} minutes')
       WHERE expires_at IS NULL`
    );
    db.exec(`CREATE INDEX IF NOT EXISTS idx_memory_edit_locks_expiry ON memory_edit_locks(repository_id, expires_at)`);
  },
};
