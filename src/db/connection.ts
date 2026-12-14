import { DatabaseSync } from 'node:sqlite';

/**
 * Opens a SQLite database with the PRAGMAs required by the Brain Branch
 * Explorer engine: foreign keys enforced and WAL journaling enabled.
 */
export function openDatabase(dbPath: string = ':memory:'): DatabaseSync {
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  return db;
}
