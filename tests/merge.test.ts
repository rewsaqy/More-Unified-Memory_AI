import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { initializeDatabase } from '../src/db/schema.ts';
import { createMainBrain, getBranch, resolveMemory } from '../src/core/memory-engine.ts';
import {
  commitCheckpoint,
  createAIVariant,
  rollbackBranch,
  stageMemoryChange,
} from '../src/core/vcs-engine.ts';
import { computeBranchDiff, selectiveMergeToMain } from '../src/core/diff-merge-engine.ts';

type Db = ReturnType<typeof initializeDatabase>;

function commitOn(db: Db, branchId: string, topicKey: string, content: Record<string, unknown> | string) {
  stageMemoryChange(db, {
    branchId,
    topicKey,
    operation: 'Update',
    proposedContent: content,
    actorIdentity: 'ai',
    rationale: `edit ${topicKey}`,
  });
  return commitCheckpoint(db, { branchId, actorIdentity: 'ai', commitRationale: `edit ${topicKey}` });
}

function setup() {
  const db = initializeDatabase(':memory:');
  const { repository, mainBranch } = createMainBrain(db, {
    name: 'Merge Repo',
    actorIdentity: 'lead@human',
    initialMemories: [
      { topic_key: 'rendering', content: { engine: 'Unity', pipeline: 'URP' } },
      { topic_key: 'audio', content: 'FMOD' },
    ],
  });
  const mk = (name: string, syncMode: 'Follow Main' | 'Manual Sync' | 'Pinned Snapshot') =>
    createAIVariant(db, { repositoryId: repository.id, name, syncMode, actorIdentity: 'lead@human' });
  return { db, repository, mainBranch, mk };
}

describe('Phase 5 — Diff, Selective Merge & Sync hardening', () => {
  it('same content with different key order is not an Update or Conflict', () => {
    const { db, mk } = setup();
    const dev = mk('Developer AI', 'Follow Main');
    // Same object, keys in a different order.
    commitOn(db, dev.id, 'rendering', { pipeline: 'URP', engine: 'Unity' });
    const diff = computeBranchDiff(db, dev.id);
    assert.equal(diff.summary.total, 0);
  });

  it('two branches changing the same topic: conflict demands an explicit resolution; Main bumps once', () => {
    const { db, repository, mainBranch, mk } = setup();
    const dev = mk('Developer AI', 'Follow Main');
    const exp = mk('Experiment AI', 'Follow Main');
    const pinned = mk('Research AI', 'Pinned Snapshot');
    commitOn(db, dev.id, 'rendering', { engine: 'Unity', pipeline: 'HDRP' });
    commitOn(db, exp.id, 'rendering', { engine: 'Godot', pipeline: 'Forward+' });

    const m1 = selectiveMergeToMain(db, {
      targetBranchId: dev.id,
      actorIdentity: 'lead@human',
      commitRationale: 'adopt HDRP',
      selections: [{ topic_key: 'rendering' }],
    });
    assert.equal(m1.new_version, 'v1.1');

    // The branch whose change was merged is NOT held back by its own merge.
    const devAfter = getBranch(db, dev.id)!;
    assert.equal(devAfter.pending_sync_conflicts, null);
    assert.equal(devAfter.base_checkpoint_id, m1.new_main_checkpoint.id);
    // The other Follow Main branch disagrees, so it is held with the topic listed.
    const expAfter = getBranch(db, exp.id)!;
    assert.deepEqual(JSON.parse(expAfter.pending_sync_conflicts!), ['rendering']);
    assert.notEqual(expAfter.base_checkpoint_id, m1.new_main_checkpoint.id);
    // Pinned Snapshot never moves.
    assert.equal(getBranch(db, pinned.id)!.base_checkpoint_id, pinned.base_checkpoint_id);

    const diff = computeBranchDiff(db, exp.id);
    assert.equal(diff.summary.conflict, 1);

    const merge = (selections: Parameters<typeof selectiveMergeToMain>[1]['selections']) =>
      selectiveMergeToMain(db, {
        targetBranchId: exp.id,
        actorIdentity: 'lead@human',
        commitRationale: 'resolve',
        selections,
      });

    assert.throws(() => merge([{ topic_key: 'rendering' }]), /requires explicit resolution/);
    assert.throws(
      () => merge([{ topic_key: 'rendering', resolution: 'Combine' as never }]),
      /Invalid resolution 'Combine'/
    );
    assert.throws(
      () => merge([{ topic_key: 'rendering', resolution: 'Combine / Edit Manual' }]),
      /Non-empty manual_content/
    );
    assert.throws(
      () => merge([{ topic_key: 'rendering', resolution: 'Combine / Edit Manual', manual_content: '   ' }]),
      /Non-empty manual_content/
    );
    assert.throws(
      () => merge([{ topic_key: 'rendering', resolution: 'Accept Branch', manual_content: 'x' }]),
      /only valid with resolution 'Combine \/ Edit Manual'/
    );
    assert.throws(
      () => merge([{ topic_key: 'rendering', resolution: 'Keep Main' }, { topic_key: 'rendering', resolution: 'Keep Main' }]),
      /selected more than once/
    );
    // Keep Main / Keep Isolated alone change nothing: no empty version bump.
    assert.throws(() => merge([{ topic_key: 'rendering', resolution: 'Keep Isolated' }]), /no changes/);
    assert.throws(() => merge([{ topic_key: 'rendering', resolution: 'Keep Main' }]), /no changes/);

    const versionBefore = (db.prepare(`SELECT current_version v FROM repositories WHERE id = ?`).get(repository.id) as { v: string }).v;
    assert.equal(versionBefore, 'v1.1');

    const m2 = merge([
      {
        topic_key: 'rendering',
        resolution: 'Combine / Edit Manual',
        manual_content: { primary: 'Unity HDRP', reference: 'Godot Forward+' },
      },
    ]);
    assert.equal(m2.new_version, 'v1.2');
    assert.deepEqual(resolveMemory(db, mainBranch.id, 'rendering')?.content, {
      primary: 'Unity HDRP',
      reference: 'Godot Forward+',
    });
  });

  it('Accept Branch overwrites Main; Keep Isolated leaves Main untouched alongside other picks', () => {
    const { db, mainBranch, mk } = setup();
    const dev = mk('Developer AI', 'Manual Sync');
    const exp = mk('Experiment AI', 'Manual Sync');
    commitOn(db, dev.id, 'rendering', 'HDRP');
    selectiveMergeToMain(db, {
      targetBranchId: dev.id,
      actorIdentity: 'lead@human',
      commitRationale: 'HDRP',
      selections: [{ topic_key: 'rendering' }],
    });
    commitOn(db, exp.id, 'rendering', 'Godot');
    commitOn(db, exp.id, 'audio', 'Wwise');

    const isolated = selectiveMergeToMain(db, {
      targetBranchId: exp.id,
      actorIdentity: 'lead@human',
      commitRationale: 'audio only',
      selections: [
        { topic_key: 'rendering', resolution: 'Keep Isolated' },
        { topic_key: 'audio' },
      ],
    });
    assert.deepEqual(isolated.isolated_topics, ['rendering']);
    assert.deepEqual(isolated.merged_topics, ['audio']);
    assert.equal(resolveMemory(db, mainBranch.id, 'rendering')?.content, 'HDRP');

    const accepted = selectiveMergeToMain(db, {
      targetBranchId: exp.id,
      actorIdentity: 'lead@human',
      commitRationale: 'take Godot',
      selections: [{ topic_key: 'rendering', resolution: 'Accept Branch' }],
    });
    assert.equal(accepted.new_version, 'v1.3');
    assert.equal(resolveMemory(db, mainBranch.id, 'rendering')?.content, 'Godot');
  });

  it('a merge after a Main Brain rollback never reuses an existing version label', () => {
    const { db, mainBranch, mk } = setup();
    const dev = mk('Developer AI', 'Manual Sync');
    const ids: string[] = [];
    for (const [topic, value] of [['rendering', 'A'], ['audio', 'B']] as const) {
      commitOn(db, dev.id, topic, value);
      ids.push(
        selectiveMergeToMain(db, {
          targetBranchId: dev.id,
          actorIdentity: 'lead@human',
          commitRationale: topic,
          selections: [{ topic_key: topic }],
        }).new_main_checkpoint.id
      );
    }
    rollbackBranch(db, { branchId: mainBranch.id, targetCheckpointId: ids[0], actorIdentity: 'lead@human' });
    const m = selectiveMergeToMain(db, {
      targetBranchId: dev.id,
      actorIdentity: 'lead@human',
      commitRationale: 're-merge audio',
      selections: [{ topic_key: 'audio' }],
    });
    assert.equal(m.previous_version, 'v1.1');
    assert.equal(m.new_version, 'v1.3');
    const labels = (db.prepare(`SELECT version_label FROM checkpoints WHERE branch_id = ?`).all(mainBranch.id) as Array<{ version_label: string }>).map((r) => r.version_label);
    assert.equal(new Set(labels).size, labels.length);
  });
});
