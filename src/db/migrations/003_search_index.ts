import type { DatabaseSync } from 'node:sqlite';
import { tableExists, triggerExists, type Migration } from './types.ts';

/** Rebuilds the FTS5 index entirely from committed memory_units. */
export function rebuildSearchIndex(db: DatabaseSync): void {
  db.exec(`
    DELETE FROM memory_search_index;
    INSERT INTO memory_search_index (version_id, repository_id, topic_key, content)
      SELECT version_id, repository_id, topic_key, content FROM memory_units;
  `);
}

/**
 * node:sqlite only bundles FTS5 from Node.js 22.16.0 on. Fail with an
 * actionable message instead of SQLite's bare "no such module: fts5".
 */
function assertFts5Available(db: DatabaseSync): void {
  try {
    db.exec(`CREATE VIRTUAL TABLE temp.mum_fts5_probe USING fts5(a); DROP TABLE temp.mum_fts5_probe;`);
  } catch (err) {
    if (/no such module: fts5/i.test(err instanceof Error ? err.message : String(err))) {
      throw new Error(
        `This Node.js build's SQLite has no FTS5 support (Node ${process.versions.node}). MUM requires Node.js 22.16 or newer.`,
        { cause: err }
      );
    }
    throw err;
  }
}

/**
 * 003 — Phase 6 SQLite FTS5 index over COMMITTED memory units only (working
 * context drafts are never indexed). Kept in sync by an AFTER INSERT trigger on
 * memory_units (rows there are append-only) and backfilled once from existing
 * rows. The index is derived data: rebuilding it never touches memory_units.
 */
export const migration003: Migration = {
  version: 3,
  name: 'memory_search_index_fts5',
  isReflectedInLegacySchema(db: DatabaseSync): boolean {
    return tableExists(db, 'memory_search_index') && triggerExists(db, 'memory_units_search_ai');
  },
  up(db: DatabaseSync): void {
    assertFts5Available(db);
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
    rebuildSearchIndex(db);
  },
};
