import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { initializeDatabase } from '../src/db/schema.ts';
import { openDatabase } from '../src/db/connection.ts';
import { applySchema } from '../src/db/schema.ts';
import { createMainBrain, getAuditTrail } from '../src/core/memory-engine.ts';
import {
  DEFAULT_LOCK_TTL_SECONDS,
  acquireMemoryLock,
  commitCheckpoint,
  createAIVariant,
  listMemoryLocks,
  releaseMemoryLock,
  renewMemoryLock,
  stageMemoryChange,
} from '../src/core/vcs-engine.ts';

function setup() {
  const db = initializeDatabase(':memory:');
  const { repository } = createMainBrain(db, {
    name: 'Lock TTL Repo',
    actorIdentity: 'ops@human',
    initialMemories: [{ topic_key: 'core_api_contract', content: 'v1 REST' }],
  });
  const dev = createAIVariant(db, { repositoryId: repository.id, name: 'Developer AI', actorIdentity: 'ops@human' });
  const exp = createAIVariant(db, { repositoryId: repository.id, name: 'Experiment AI', actorIdentity: 'ops@human' });
  return { db, repository, dev, exp };
}

/** Simulates time passing by moving expires_at into the past (no real waiting). */
function forceExpire(db: ReturnType<typeof initializeDatabase>, topicKey: string) {
  db.prepare(`UPDATE memory_edit_locks SET expires_at = ? WHERE topic_key = ?`).run(
    new Date(Date.now() - 1000).toISOString(),
    topicKey
  );
}

describe('Phase 4 — Memory Edit Lock TTL', () => {
  it('sets a 30-minute default expiry and accepts a custom TTL', () => {
    const { db, repository, dev } = setup();
    const before = Date.now();
    const lock = acquireMemoryLock(db, {
      repositoryId: repository.id,
      branchId: dev.id,
      topicKey: 'core_api_contract',
      actorIdentity: 'developer-ai',
    });
    const ttlMs = Date.parse(lock.expires_at) - Date.parse(lock.acquired_at);
    assert.equal(ttlMs, DEFAULT_LOCK_TTL_SECONDS * 1000);
    assert.ok(Date.parse(lock.expires_at) >= before + DEFAULT_LOCK_TTL_SECONDS * 1000);

    const custom = acquireMemoryLock(db, {
      repositoryId: repository.id,
      branchId: dev.id,
      topicKey: 'short_topic',
      actorIdentity: 'developer-ai',
      ttlSeconds: 60,
    });
    assert.equal(Date.parse(custom.expires_at) - Date.parse(custom.acquired_at), 60_000);

    assert.throws(
      () =>
        acquireMemoryLock(db, {
          repositoryId: repository.id,
          branchId: dev.id,
          topicKey: 'bad_ttl',
          actorIdentity: 'developer-ai',
          ttlSeconds: 0,
        }),
      /Invalid lock ttlSeconds/
    );
  });

  it('an expired lock no longer blocks other branches and is audited as LOCK_EXPIRED', () => {
    const { db, repository, dev, exp } = setup();
    acquireMemoryLock(db, {
      repositoryId: repository.id,
      branchId: dev.id,
      topicKey: 'core_api_contract',
      actorIdentity: 'developer-ai',
      reason: 'refactor',
    });
    const stageExp = () =>
      stageMemoryChange(db, {
        branchId: exp.id,
        topicKey: 'core_api_contract',
        operation: 'Update',
        proposedContent: 'GraphQL',
        actorIdentity: 'experiment-ai',
        rationale: 'try graphql',
      });
    assert.throws(stageExp, /Memory Edit Lock active/);

    forceExpire(db, 'core_api_contract');
    const staged = stageExp();
    assert.equal(staged.topic_key, 'core_api_contract');
    commitCheckpoint(db, { branchId: exp.id, actorIdentity: 'experiment-ai', commitRationale: 'graphql' });
    assert.equal(listMemoryLocks(db, repository.id).length, 0);

    const expired = getAuditTrail(db, repository.id).filter((e) => e.action_type === 'LOCK_EXPIRED');
    assert.equal(expired.length, 1);
    assert.equal(expired[0].branch_id, dev.id);
    assert.equal(expired[0].diff_payload.topic_key, 'core_api_contract');
    assert.equal(expired[0].diff_payload.locked_by_actor, 'developer-ai');

    // Another branch can now take the lock.
    const taken = acquireMemoryLock(db, {
      repositoryId: repository.id,
      branchId: exp.id,
      topicKey: 'core_api_contract',
      actorIdentity: 'experiment-ai',
    });
    assert.equal(taken.locked_by_branch_id, exp.id);
  });

  it('listMemoryLocks lazily expires and renewMemoryLock extends an active lock', () => {
    const { db, repository, dev, exp } = setup();
    const lock = acquireMemoryLock(db, {
      repositoryId: repository.id,
      branchId: dev.id,
      topicKey: 'core_api_contract',
      actorIdentity: 'developer-ai',
      ttlSeconds: 60,
    });

    const renewed = renewMemoryLock(db, {
      repositoryId: repository.id,
      branchId: dev.id,
      topicKey: 'core_api_contract',
      actorIdentity: 'developer-ai',
      ttlSeconds: 3600,
    });
    assert.ok(Date.parse(renewed.expires_at) > Date.parse(lock.expires_at));
    assert.ok(getAuditTrail(db, repository.id).some((e) => e.action_type === 'RENEW_EDIT_LOCK'));

    assert.throws(
      () =>
        renewMemoryLock(db, {
          repositoryId: repository.id,
          branchId: exp.id,
          topicKey: 'core_api_contract',
          actorIdentity: 'experiment-ai',
        }),
      /locked by another branch/
    );

    forceExpire(db, 'core_api_contract');
    assert.deepEqual(listMemoryLocks(db, repository.id), []);
    assert.throws(
      () =>
        renewMemoryLock(db, {
          repositoryId: repository.id,
          branchId: dev.id,
          topicKey: 'core_api_contract',
          actorIdentity: 'developer-ai',
        }),
      /No active Memory Edit Lock/
    );
  });

  it('force release by an operator records the reason; non-owners without force are rejected', () => {
    const { db, repository, dev, exp } = setup();
    acquireMemoryLock(db, {
      repositoryId: repository.id,
      branchId: dev.id,
      topicKey: 'core_api_contract',
      actorIdentity: 'developer-ai',
    });
    assert.throws(
      () =>
        releaseMemoryLock(db, {
          repositoryId: repository.id,
          branchId: exp.id,
          topicKey: 'core_api_contract',
          actorIdentity: 'experiment-ai',
        }),
      /locked by another branch/
    );
    assert.equal(
      releaseMemoryLock(db, {
        repositoryId: repository.id,
        branchId: exp.id,
        topicKey: 'core_api_contract',
        actorIdentity: 'ops@human',
        force: true,
        reason: 'Developer AI crashed mid-refactor',
      }),
      true
    );
    const release = getAuditTrail(db, repository.id).find((e) => e.action_type === 'RELEASE_EDIT_LOCK')!;
    assert.equal(release.rationale, 'Developer AI crashed mid-refactor');
    assert.equal(release.diff_payload.forced, true);
    assert.equal(release.diff_payload.previous_owner_branch_id, dev.id);
  });

  it('upgrades a pre-Phase-4 database idempotently, backfilling expires_at without data loss', () => {
    const db = openDatabase(':memory:');
    db.exec(`
      CREATE TABLE repositories (id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
        current_version TEXT NOT NULL DEFAULT 'v1.0', head_checkpoint_id TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE memory_edit_locks (id TEXT PRIMARY KEY, repository_id TEXT NOT NULL, topic_key TEXT NOT NULL,
        locked_by_branch_id TEXT NOT NULL, locked_by_actor TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
        acquired_at TEXT NOT NULL, UNIQUE (repository_id, topic_key));
      INSERT INTO repositories VALUES ('repo_legacy', 'Legacy', '', 'v1.0', 'cp_x', '2026-01-01T00:00:00.000Z');
      INSERT INTO memory_edit_locks VALUES ('lock_legacy', 'repo_legacy', 'topic', 'br_x', 'old-ai', '', '2026-01-01T00:00:00.000Z');
    `);
    applySchema(db);
    applySchema(db); // idempotent
    const row = db.prepare(`SELECT * FROM memory_edit_locks WHERE id = 'lock_legacy'`).get() as {
      expires_at: string;
      locked_by_actor: string;
    };
    assert.equal(row.locked_by_actor, 'old-ai');
    assert.equal(row.expires_at, '2026-01-01T00:30:00.000Z');
  });
});
