import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from './connection.ts';
import { runMigrations } from './migrations/index.ts';

export {
  DEFAULT_LOCK_TTL_MINUTES,
  MIGRATIONS,
  listSchemaMigrations,
  rebuildSearchIndex,
  runMigrations,
} from './migrations/index.ts';
export type { MigrationRunResult, SchemaMigrationRow } from './migrations/index.ts';

/**
 * Opens the database (via `connection.ts`) and brings its schema up to date
 * through the versioned migration runner (`src/db/migrations/`).
 */
export function initializeDatabase(dbPath: string = ':memory:'): DatabaseSync {
  const db = openDatabase(dbPath);
  try {
    applySchema(db);
  } catch (err) {
    db.close();
    throw err;
  }
  return db;
}

/**
 * Applies all pending schema migrations (base schema, Phase 4 lock TTL,
 * Phase 6 FTS5 search index). Safe to call repeatedly: recorded versions in
 * `schema_migrations` are never re-applied, and legacy databases are
 * baselined without data loss.
 */
export function applySchema(db: DatabaseSync): void {
  runMigrations(db);
}
