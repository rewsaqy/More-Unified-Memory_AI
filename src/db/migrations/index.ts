import type { DatabaseSync } from 'node:sqlite';
import { CORE_TABLES, migration001 } from './001_base_schema.ts';
import { migration002 } from './002_lock_ttl.ts';
import { migration003 } from './003_search_index.ts';
import { tableExists, type Migration } from './types.ts';

export type { Migration } from './types.ts';
export { DEFAULT_LOCK_TTL_MINUTES } from './002_lock_ttl.ts';
export { rebuildSearchIndex } from './003_search_index.ts';

/** Ordered, append-only list of schema migrations. Never renumber or edit a shipped one. */
export const MIGRATIONS: readonly Migration[] = [migration001, migration002, migration003];

export type MigrationMethod = 'applied' | 'baseline';

export interface SchemaMigrationRow {
  version: number;
  name: string;
  applied_at: string;
  method: MigrationMethod;
}

export interface MigrationRunResult {
  baselined: number[];
  applied: number[];
}

function assertWellOrdered(migrations: readonly Migration[]): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) {
      throw new Error(`Schema migrations must be numbered 1..n in order; got version ${m.version} at position ${i + 1}`);
    }
  });
}

function inTransaction<T>(db: DatabaseSync, fn: () => T): T {
  // IMMEDIATE takes the write lock up front so two processes initializing the
  // same file cannot both decide to apply the same migration.
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function isRecorded(db: DatabaseSync, version: number): boolean {
  return !!db.prepare(`SELECT 1 FROM schema_migrations WHERE version = ?`).get(version);
}

function record(db: DatabaseSync, m: Migration, method: MigrationMethod): void {
  db.prepare(`INSERT INTO schema_migrations (version, name, applied_at, method) VALUES (?, ?, ?, ?)`).run(
    m.version,
    m.name,
    new Date().toISOString(),
    method
  );
}

/**
 * Refuses to run against a database that a newer MUM release has already
 * migrated past this build's latest known version (e.g. after a rollback of
 * the Docker image or the npm package). The older engine does not understand
 * that schema, so starting silently could corrupt or misread data.
 */
function assertNotNewerThanBuild(db: DatabaseSync, migrations: readonly Migration[]): void {
  const row = db.prepare(`SELECT MAX(version) AS v FROM schema_migrations`).get() as { v: number | null } | undefined;
  const dbVersion = row?.v ?? 0;
  const supported = migrations.length;
  if (dbVersion > supported) {
    throw new Error(
      `Database schema v${dbVersion} is newer than this build supports (v${supported}); upgrade MUM to open this database.`
    );
  }
}

/** A database that already holds engine tables but predates `schema_migrations`. */
function isLegacyDatabase(db: DatabaseSync): boolean {
  return CORE_TABLES.some((t) => tableExists(db, t)) || tableExists(db, 'memory_search_index');
}

/**
 * Brings the database schema up to date.
 *
 * 1. Creates `schema_migrations` if missing. If the database is legacy (engine
 *    tables exist but no `schema_migrations`), the longest prefix of
 *    migrations already reflected in the existing schema is recorded as
 *    `baseline` WITHOUT running them.
 * 2. Refuses (throws) when `schema_migrations` records a version higher than
 *    this build knows, i.e. the file was migrated by a newer release.
 * 3. Every remaining migration runs in its own transaction together with its
 *    bookkeeping row; a recorded version is never applied again.
 *
 * Migrations only add tables/columns/indexes/triggers and backfill derived or
 * NULL values; they never drop or rewrite user data.
 */
export function runMigrations(db: DatabaseSync, migrations: readonly Migration[] = MIGRATIONS): MigrationRunResult {
  assertWellOrdered(migrations);
  const result: MigrationRunResult = { baselined: [], applied: [] };

  inTransaction(db, () => {
    if (tableExists(db, 'schema_migrations')) return;
    const legacy = isLegacyDatabase(db);
    db.exec(`
      CREATE TABLE schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL,
        method TEXT NOT NULL DEFAULT 'applied' CHECK (method IN ('applied', 'baseline'))
      );
    `);
    if (!legacy) return;
    for (const m of migrations) {
      if (!m.isReflectedInLegacySchema(db)) break;
      record(db, m, 'baseline');
      result.baselined.push(m.version);
    }
  });

  assertNotNewerThanBuild(db, migrations);

  for (const m of migrations) {
    inTransaction(db, () => {
      if (isRecorded(db, m.version)) return;
      m.up(db);
      record(db, m, 'applied');
      result.applied.push(m.version);
    });
  }

  return result;
}

/** Returns the recorded schema migrations in version order. */
export function listSchemaMigrations(db: DatabaseSync): SchemaMigrationRow[] {
  if (!tableExists(db, 'schema_migrations')) return [];
  return db
    .prepare(`SELECT version, name, applied_at, method FROM schema_migrations ORDER BY version`)
    .all() as unknown as SchemaMigrationRow[];
}
