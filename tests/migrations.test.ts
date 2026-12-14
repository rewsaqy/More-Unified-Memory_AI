import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../src/db/connection.ts';
import { applySchema, initializeDatabase, listSchemaMigrations, runMigrations } from '../src/db/schema.ts';
import { searchMemories } from '../src/core/search-engine.ts';
import { createMainBrain } from '../src/core/memory-engine.ts';

const TABLES = [
  'repositories',
  'branches',
  'checkpoints',
  'memory_units',
  'working_context_changes',
  'memory_edit_locks',
  'audit_logs',
];

function count(db: DatabaseSync, table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
}

function hasObject(db: DatabaseSync, type: string, name: string): boolean {
  return !!db.prepare(`SELECT 1 FROM sqlite_master WHERE type = ? AND name = ?`).get(type, name);
}

function hasColumn(db: DatabaseSync, table: string, column: string): boolean {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).some((c) => c.name === column);
}

function methods(db: DatabaseSync): Array<[number, string]> {
  return listSchemaMigrations(db).map((r) => [r.version, r.method]);
}

/** Pre-Phase-4 schema (no expires_at, no FTS index), as shipped before migrations existed. */
const LEGACY_SCHEMA_SQL = `
  CREATE TABLE repositories (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    current_version TEXT NOT NULL DEFAULT 'v1.0', head_checkpoint_id TEXT NOT NULL, created_at TEXT NOT NULL);
  CREATE TABLE branches (id TEXT PRIMARY KEY, repository_id TEXT NOT NULL, name TEXT NOT NULL,
    role_description TEXT NOT NULL DEFAULT '', is_main INTEGER NOT NULL DEFAULT 0, base_checkpoint_id TEXT NOT NULL,
    head_checkpoint_id TEXT NOT NULL,
    sync_mode TEXT NOT NULL CHECK (sync_mode IN ('Follow Main', 'Pinned Snapshot', 'Manual Sync')),
    status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Archived')),
    pending_sync_conflicts TEXT DEFAULT NULL, created_at TEXT NOT NULL,
    FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE, UNIQUE (repository_id, name));
  CREATE TABLE checkpoints (id TEXT PRIMARY KEY, repository_id TEXT NOT NULL, branch_id TEXT NOT NULL,
    parent_checkpoint_id TEXT DEFAULT NULL, version_label TEXT NOT NULL, actor_identity TEXT NOT NULL,
    commit_rationale TEXT NOT NULL, source_origin TEXT NOT NULL, diff_payload TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
    FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE);
  CREATE TABLE memory_units (version_id TEXT PRIMARY KEY, memory_id TEXT NOT NULL, repository_id TEXT NOT NULL,
    branch_id TEXT NOT NULL, checkpoint_id TEXT NOT NULL, parent_version_id TEXT DEFAULT NULL,
    topic_key TEXT NOT NULL, content TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Active', 'Modified', 'Archived')),
    actor_identity TEXT NOT NULL, created_at TEXT NOT NULL,
    FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
    FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE,
    FOREIGN KEY (checkpoint_id) REFERENCES checkpoints(id) ON DELETE CASCADE);
  CREATE TABLE working_context_changes (id TEXT PRIMARY KEY, branch_id TEXT NOT NULL, memory_id TEXT DEFAULT NULL,
    topic_key TEXT NOT NULL, proposed_content TEXT DEFAULT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('Add', 'Update', 'Delete')),
    actor_identity TEXT NOT NULL, rationale TEXT NOT NULL, created_at TEXT NOT NULL,
    FOREIGN KEY (branch_id) REFERENCES branches(id) ON DELETE CASCADE, UNIQUE (branch_id, topic_key));
  CREATE TABLE memory_edit_locks (id TEXT PRIMARY KEY, repository_id TEXT NOT NULL, topic_key TEXT NOT NULL,
    locked_by_branch_id TEXT NOT NULL, locked_by_actor TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
    acquired_at TEXT NOT NULL,
    FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE,
    FOREIGN KEY (locked_by_branch_id) REFERENCES branches(id) ON DELETE CASCADE, UNIQUE (repository_id, topic_key));
  CREATE TABLE audit_logs (id TEXT PRIMARY KEY, repository_id TEXT NOT NULL, branch_id TEXT NOT NULL,
    checkpoint_id TEXT DEFAULT NULL, action_type TEXT NOT NULL, actor_identity TEXT NOT NULL,
    source_origin TEXT NOT NULL, rationale TEXT NOT NULL, diff_payload TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL, FOREIGN KEY (repository_id) REFERENCES repositories(id) ON DELETE CASCADE);
  CREATE INDEX idx_memory_units_branch_topic ON memory_units(branch_id, topic_key);
  CREATE INDEX idx_memory_units_checkpoint ON memory_units(checkpoint_id);
  CREATE INDEX idx_checkpoints_branch ON checkpoints(branch_id);
  CREATE INDEX idx_audit_logs_repo ON audit_logs(repository_id, created_at);
`;

const LEGACY_DATA_SQL = `
  INSERT INTO repositories VALUES ('repo_old', 'Old Brain', '', 'v1.0', 'cp_old', '2026-01-01T00:00:00.000Z');
  INSERT INTO branches VALUES ('br_main', 'repo_old', 'Main Brain', '', 1, 'cp_old', 'cp_old', 'Follow Main',
    'Active', NULL, '2026-01-01T00:00:00.000Z');
  INSERT INTO branches VALUES ('br_dev', 'repo_old', 'Developer AI', '', 0, 'cp_old', 'cp_old', 'Follow Main',
    'Active', NULL, '2026-01-01T00:00:00.000Z');
  INSERT INTO checkpoints VALUES ('cp_old', 'repo_old', 'br_main', NULL, 'v1.0', 'ops@human', 'init', 'Human',
    '[]', '2026-01-01T00:00:00.000Z');
  INSERT INTO memory_units VALUES ('mv_1', 'mem_1', 'repo_old', 'br_main', 'cp_old', NULL, 'render_pipeline',
    'Unity URP renderer pipeline', 'Active', 'ops@human', '2026-01-01T00:00:00.000Z');
  INSERT INTO memory_units VALUES ('mv_2', 'mem_2', 'repo_old', 'br_main', 'cp_old', NULL, 'combat_system',
    'Turn based combat', 'Active', 'ops@human', '2026-01-01T00:00:00.000Z');
  INSERT INTO working_context_changes VALUES ('wc_1', 'br_dev', 'mem_2', 'combat_system', 'Realtime combat',
    'Update', 'developer-ai', 'draft', '2026-01-01T00:05:00.000Z');
  INSERT INTO memory_edit_locks VALUES ('lock_1', 'repo_old', 'combat_system', 'br_dev', 'developer-ai', '',
    '2026-01-01T00:00:00.000Z');
  INSERT INTO audit_logs VALUES ('al_1', 'repo_old', 'br_main', 'cp_old', 'CREATE_MAIN_BRAIN', 'ops@human', 'Human',
    'init', '{}', '2026-01-01T00:00:00.000Z');
`;

function buildLegacyDatabase(): DatabaseSync {
  const db = openDatabase(':memory:');
  db.exec(LEGACY_SCHEMA_SQL);
  db.exec(LEGACY_DATA_SQL);
  return db;
}

describe('Phase 10 — versioned schema migrations', () => {
  it('a fresh database records versions 1..3 exactly once, all as applied', () => {
    const db = initializeDatabase(':memory:');
    const rows = listSchemaMigrations(db);
    assert.deepEqual(
      rows.map((r) => [r.version, r.name, r.method]),
      [
        [1, 'base_schema', 'applied'],
        [2, 'memory_edit_locks_expires_at', 'applied'],
        [3, 'memory_search_index_fts5', 'applied'],
      ]
    );
    for (const r of rows) assert.ok(!Number.isNaN(Date.parse(r.applied_at)));
    for (const t of TABLES) assert.ok(hasObject(db, 'table', t), `missing table ${t}`);
    assert.ok(hasColumn(db, 'memory_edit_locks', 'expires_at'));
    assert.ok(hasObject(db, 'index', 'idx_memory_edit_locks_expiry'));
    assert.ok(hasObject(db, 'table', 'memory_search_index'));
    assert.ok(hasObject(db, 'trigger', 'memory_units_search_ai'));
  });

  it('running init repeatedly never applies a migration twice', () => {
    const db = initializeDatabase(':memory:');
    const before = listSchemaMigrations(db);
    applySchema(db);
    const second = runMigrations(db);
    assert.deepEqual(second, { baselined: [], applied: [] });
    assert.deepEqual(listSchemaMigrations(db), before);
    assert.equal(count(db, 'schema_migrations'), 3);
  });

  it('baselines a legacy pre-Phase-4 database with data, keeping every row', () => {
    const db = buildLegacyDatabase();
    const before = Object.fromEntries(TABLES.map((t) => [t, count(db, t)]));

    const result = runMigrations(db);
    assert.deepEqual(result, { baselined: [1], applied: [2, 3] });
    assert.deepEqual(methods(db), [
      [1, 'baseline'],
      [2, 'applied'],
      [3, 'applied'],
    ]);

    // No row lost, none rewritten.
    for (const t of TABLES) assert.equal(count(db, t), before[t], `row count changed for ${t}`);
    const mem = db.prepare(`SELECT content FROM memory_units WHERE version_id = 'mv_1'`).get() as { content: string };
    assert.equal(mem.content, 'Unity URP renderer pipeline');

    // 002: expires_at backfilled as acquired_at + 30 min.
    const lock = db.prepare(`SELECT expires_at, locked_by_actor FROM memory_edit_locks WHERE id = 'lock_1'`).get() as {
      expires_at: string;
      locked_by_actor: string;
    };
    assert.equal(lock.locked_by_actor, 'developer-ai');
    assert.equal(lock.expires_at, '2026-01-01T00:30:00.000Z');

    // 003: FTS index populated from existing committed units only (no drafts).
    assert.equal(count(db, 'memory_search_index'), 2);
    const hits = searchMemories(db, 'br_main', 'renderer');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].memory.topic_key, 'render_pipeline');

    // Re-running on the upgraded legacy database is a no-op.
    assert.deepEqual(runMigrations(db), { baselined: [], applied: [] });
    assert.equal(count(db, 'schema_migrations'), 3);
  });

  it('a "Phase 4" database (expires_at present, no FTS) baselines 001-002 and applies 003', () => {
    const db = buildLegacyDatabase();
    db.exec(`
      ALTER TABLE memory_edit_locks ADD COLUMN expires_at TEXT DEFAULT NULL;
      UPDATE memory_edit_locks SET expires_at = '2026-01-01T01:00:00.000Z';
      CREATE INDEX idx_memory_edit_locks_expiry ON memory_edit_locks(repository_id, expires_at);
    `);

    const result = runMigrations(db);
    assert.deepEqual(result, { baselined: [1, 2], applied: [3] });
    assert.deepEqual(methods(db), [
      [1, 'baseline'],
      [2, 'baseline'],
      [3, 'applied'],
    ]);
    // Baselined 002 did not touch the existing (custom) expiry.
    const lock = db.prepare(`SELECT expires_at FROM memory_edit_locks WHERE id = 'lock_1'`).get() as { expires_at: string };
    assert.equal(lock.expires_at, '2026-01-01T01:00:00.000Z');
    assert.equal(count(db, 'memory_search_index'), 2);
    assert.equal(count(db, 'memory_units'), 2);
  });

  it('a "Phase 6" database (everything present, no schema_migrations) is fully baselined', () => {
    // Build the full current schema without bookkeeping, then drop only the bookkeeping table.
    const db = initializeDatabase(':memory:');
    createMainBrain(db, {
      name: 'Phase 6 Repo',
      actorIdentity: 'ops@human',
      initialMemories: [{ topic_key: 'shader_notes', content: 'HDRP shader graph notes' }],
    });
    db.exec(`DROP TABLE schema_migrations`);
    const indexed = count(db, 'memory_search_index');

    assert.deepEqual(runMigrations(db), { baselined: [1, 2, 3], applied: [] });
    assert.deepEqual(methods(db), [
      [1, 'baseline'],
      [2, 'baseline'],
      [3, 'baseline'],
    ]);
    assert.equal(count(db, 'memory_search_index'), indexed);
  });

  it('a failing migration rolls back its own transaction and is not recorded', () => {
    const db = initializeDatabase(':memory:');
    const broken = [
      ...listSchemaMigrations(db).map((r) => ({
        version: r.version,
        name: r.name,
        up: () => {
          throw new Error('should not re-run');
        },
        isReflectedInLegacySchema: () => true,
      })),
      {
        version: 4,
        name: 'broken',
        up: (d: DatabaseSync) => {
          d.exec(`CREATE TABLE half_done (id TEXT)`);
          throw new Error('boom');
        },
        isReflectedInLegacySchema: () => false,
      },
    ];
    assert.throws(() => runMigrations(db, broken), /boom/);
    assert.ok(!hasObject(db, 'table', 'half_done'));
    assert.equal(count(db, 'schema_migrations'), 3);
  });

  it('refuses a database already migrated by a newer release', () => {
    const db = initializeDatabase(':memory:');
    db.prepare(`INSERT INTO schema_migrations (version, name, applied_at, method) VALUES (?, ?, ?, 'applied')`).run(
      4,
      'future_from_newer_release',
      new Date().toISOString()
    );
    assert.throws(() => runMigrations(db), /schema v4 is newer than this build supports \(v3\); upgrade MUM/);
    assert.equal(count(db, 'schema_migrations'), 4);
  });
});
