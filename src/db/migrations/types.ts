import type { DatabaseSync } from 'node:sqlite';

/**
 * A versioned, ordered schema migration.
 *
 * - `up` performs the change. The runner wraps it in its own transaction
 *   together with the `schema_migrations` bookkeeping row.
 * - `isReflectedInLegacySchema` is consulted ONLY for legacy databases (tables
 *   exist but no `schema_migrations` yet). Returning `true` means the existing
 *   schema already fully contains this migration, so it is recorded as
 *   `baseline` without running `up`. It must never modify the database.
 */
export interface Migration {
  version: number;
  name: string;
  up(db: DatabaseSync): void;
  isReflectedInLegacySchema(db: DatabaseSync): boolean;
}

export function tableExists(db: DatabaseSync, name: string): boolean {
  return !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?`).get(name);
}

export function indexExists(db: DatabaseSync, name: string): boolean {
  return !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = ?`).get(name);
}

export function triggerExists(db: DatabaseSync, name: string): boolean {
  return !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type = 'trigger' AND name = ?`).get(name);
}

export function hasColumn(db: DatabaseSync, table: string, column: string): boolean {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(table)) throw new Error(`Invalid table name: ${table}`);
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === column);
}
