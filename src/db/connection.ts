import { DatabaseSync } from 'node:sqlite';

/**
 * Opens a SQLite database with the PRAGMAs required by the Brain Branch
 * Explorer engine: foreign keys enforced and WAL journaling enabled.
 */
export function openDatabase(dbPath: string = ':memory:'): DatabaseSync {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  // Wait (instead of failing immediately) when another process holds the write
  // lock, e.g. the REST server and MCP server running migrations concurrently.
  db.exec('PRAGMA busy_timeout = 5000;');
  return db;
}
