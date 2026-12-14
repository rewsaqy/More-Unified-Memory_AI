import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { initializeDatabase } from '../src/db/schema.ts';
import {
  createMainBrain,
  getAuditTrail,
  getCheckpointHistory,
  listEffectiveMemories,
  resolveMemory,
} from '../src/core/memory-engine.ts';
import {
  commitCheckpoint,
  createAIVariant,
  rollbackBranch,
  stageMemoryChange,
  unstageMemoryChange,
} from '../src/core/vcs-engine.ts';
import { selectiveMergeToMain } from '../src/core/diff-merge-engine.ts';

function setup() {
  const db = initializeDatabase(':memory:');
  const { repository, mainBranch } = createMainBrain(db, {
    name: 'Audit Repo',
    actorIdentity: 'auditor@human',
    initialMemories: [{ topic_key: 'legacy_input', content: 'Old Input Manager' }],
  });
  const dev = createAIVariant(db, {
    repositoryId: repository.id,
    name: 'Developer AI',
    actorIdentity: 'auditor@human',
  });
  return { db, repository, mainBranch, dev };
}

function count(db: ReturnType<typeof initializeDatabase>, table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
}

describe('Phase 3 — Complete Audit Trail & Soft-Delete (Invariant 5)', () => {
  it('records stage → unstage → stage → commit → archive → rollback with no missing rows', () => {
    const { db, repository, dev } = setup();
    const stage = (topicKey: string, operation: 'Add' | 'Update' | 'Delete', content?: string) =>
      stageMemoryChange(db, {
        branchId: dev.id,
        topicKey,
        operation,
        proposedContent: content,
        actorIdentity: 'developer-ai',
        rationale: `${operation} ${topicKey}`,
      });

    stage('combat', 'Add', 'Frame data v1');
    assert.equal(
      unstageMemoryChange(db, dev.id, 'combat', { actorIdentity: 'developer-ai', rationale: 'wrong draft' }),
      true
    );
    assert.equal(unstageMemoryChange(db, dev.id, 'combat', { actorIdentity: 'developer-ai' }), false);
    stage('combat', 'Add', 'Frame data v2');
    const cp1 = commitCheckpoint(db, { branchId: dev.id, actorIdentity: 'developer-ai', commitRationale: 'c1' });
    stage('legacy_input', 'Delete');
    commitCheckpoint(db, { branchId: dev.id, actorIdentity: 'developer-ai', commitRationale: 'archive' });

    const auditBeforeRollback = getAuditTrail(db, repository.id, dev.id).length;
    const checkpointsBefore = count(db, 'checkpoints');
    const unitsBefore = count(db, 'memory_units');

    stage('scratch', 'Add', 'draft that rollback discards');
    rollbackBranch(db, {
      branchId: dev.id,
      targetCheckpointId: cp1.checkpoint.id,
      actorIdentity: 'auditor@human',
      rationale: 'undo archive',
    });

    const trail = getAuditTrail(db, repository.id, dev.id).slice().reverse();
    assert.deepEqual(
      trail.map((e) => e.action_type),
      [
        'CREATE_AI_VARIANT',
        'STAGE_ADD',
        'UNSTAGE',
        'STAGE_ADD',
        'MEMORY_CHECKPOINT',
        'STAGE_DELETE',
        'MEMORY_CHECKPOINT',
        'STAGE_ADD',
        'ROLLBACK_CHECKPOINT',
      ]
    );
    // Append-only: rollback adds rows, never removes them.
    assert.equal(trail.length, auditBeforeRollback + 2);
    for (const entry of trail) {
      assert.ok(entry.actor_identity && entry.created_at && entry.rationale && entry.source_origin);
    }
    const stageEvents = trail.filter((e) => e.action_type.startsWith('STAGE_') || e.action_type === 'UNSTAGE');
    for (const e of stageEvents) {
      assert.equal(typeof e.diff_payload.topic_key, 'string');
      assert.equal(e.branch_id, dev.id);
    }
    assert.equal(trail[2].rationale, 'wrong draft');
    const rollbackEvent = trail[trail.length - 1];
    assert.deepEqual(rollbackEvent.diff_payload.cleared_working_context, ['scratch']);

    // Rollback moved only the pointer: no checkpoint or memory unit disappeared.
    assert.equal(count(db, 'checkpoints'), checkpointsBefore);
    assert.equal(count(db, 'memory_units'), unitsBefore);
    assert.equal(resolveMemory(db, dev.id, 'legacy_input')?.content, 'Old Input Manager');
  });

  it('audits overwriting an existing staged draft', () => {
    const { db, repository, dev } = setup();
    for (const content of ['first', 'second']) {
      stageMemoryChange(db, {
        branchId: dev.id,
        topicKey: 'notes',
        operation: 'Add',
        proposedContent: content,
        actorIdentity: 'developer-ai',
        rationale: content,
      });
    }
    const stages = getAuditTrail(db, repository.id, dev.id)
      .filter((e) => e.action_type === 'STAGE_ADD')
      .reverse();
    assert.equal(stages.length, 2);
    assert.equal(stages[0].diff_payload.replaced_previous_operation, null);
    assert.equal(stages[1].diff_payload.replaced_previous_operation, 'Add');
    assert.equal(stages[1].diff_payload.proposed_content, 'second');
  });

  it('Archived delta covers the Base Layer but stays visible with includeArchived', () => {
    const { db, mainBranch, dev } = setup();
    stageMemoryChange(db, {
      branchId: dev.id,
      topicKey: 'legacy_input',
      operation: 'Delete',
      actorIdentity: 'developer-ai',
      rationale: 'retire',
    });
    commitCheckpoint(db, { branchId: dev.id, actorIdentity: 'developer-ai', commitRationale: 'archive' });

    assert.equal(resolveMemory(db, dev.id, 'legacy_input'), null);
    assert.ok(!listEffectiveMemories(db, dev.id).some((m) => m.topic_key === 'legacy_input'));
    const archived = resolveMemory(db, dev.id, 'legacy_input', { includeArchived: true });
    assert.equal(archived?.status, 'Archived');
    assert.equal(archived?.source_layer, 'delta');
    assert.equal(archived?.content, 'Old Input Manager');
    // Base version is covered, not lost.
    assert.equal(resolveMemory(db, mainBranch.id, 'legacy_input')?.content, 'Old Input Manager');
  });

  it('Main Brain rollback restores head and version label while keeping later checkpoints', () => {
    const { db, repository, mainBranch, dev } = setup();
    const merges: string[] = [];
    for (const topic of ['alpha', 'beta']) {
      stageMemoryChange(db, {
        branchId: dev.id,
        topicKey: topic,
        operation: 'Add',
        proposedContent: topic,
        actorIdentity: 'developer-ai',
        rationale: topic,
      });
      commitCheckpoint(db, { branchId: dev.id, actorIdentity: 'developer-ai', commitRationale: topic });
      merges.push(
        selectiveMergeToMain(db, {
          targetBranchId: dev.id,
          actorIdentity: 'auditor@human',
          commitRationale: `merge ${topic}`,
          selections: [{ topic_key: topic }],
        }).new_main_checkpoint.id
      );
    }

    rollbackBranch(db, {
      branchId: mainBranch.id,
      targetCheckpointId: merges[0],
      actorIdentity: 'auditor@human',
    });
    const repo = db.prepare(`SELECT * FROM repositories WHERE id = ?`).get(repository.id) as {
      current_version: string;
      head_checkpoint_id: string;
    };
    assert.equal(repo.current_version, 'v1.1');
    assert.equal(repo.head_checkpoint_id, merges[0]);
    assert.ok(db.prepare(`SELECT id FROM checkpoints WHERE id = ?`).get(merges[1]));
    assert.equal(resolveMemory(db, mainBranch.id, 'beta'), null);
    assert.equal(getCheckpointHistory(db, mainBranch.id).length, 2);

    // A checkpoint outside the branch lineage is rejected.
    const devHead = getCheckpointHistory(db, dev.id)[0].id;
    assert.throws(
      () =>
        rollbackBranch(db, {
          branchId: mainBranch.id,
          targetCheckpointId: devHead,
          actorIdentity: 'auditor@human',
        }),
      /not in the active lineage/
    );
  });

  it('the codebase contains no hard delete of memory_units or checkpoints', () => {
    const root = path.resolve(import.meta.dirname, '../src');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|js|sql)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          if (/DELETE\s+FROM\s+(memory_units|checkpoints)\b/i.test(text)) offenders.push(full);
        }
      }
    };
    walk(root);
    assert.deepEqual(offenders, []);
  });
});
