import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { initializeDatabase } from '../src/db/schema.ts';
import {
  createMainBrain,
  getAuditTrail,
  getCheckpointHistory,
  listEffectiveMemories,
  resolveMemory,
} from '../src/engine/phase1-foundation.ts';
import {
  acquireMemoryLock,
  commitCheckpoint,
  createAIVariant,
  releaseMemoryLock,
  rollbackBranch,
  setSyncMode,
  stageMemoryChange,
  syncBranchWithMain,
} from '../src/engine/phase2-vcs.ts';
import {
  computeBranchDiff,
  selectiveMergeToMain,
} from '../src/engine/phase3-diff-merge.ts';

describe('Brain Branch Explorer — Phases 1, 2 & 3', () => {
  it('Phase 1: Reference-Based Inheritance (no duplication) and Base + Delta resolution', () => {
    const db = initializeDatabase(':memory:');
    const { repository, mainBranch, memories } = createMainBrain(db, {
      name: 'Project Nebula',
      description: 'Core game knowledge repository',
      actorIdentity: 'ihsan@human',
      initialMemories: [
        { topic_key: 'rendering_pipeline', content: { engine: 'Unity URP', version: '14.0' } },
        { topic_key: 'target_platform', content: { primary: 'PC', min_fps: 60 } },
      ],
    });

    assert.equal(repository.current_version, 'v1.0');
    assert.equal(memories.length, 2);

    const devBranch = createAIVariant(db, {
      repositoryId: repository.id,
      name: 'Developer AI',
      roleDescription: 'Coding & engine architecture',
      syncMode: 'Follow Main',
      actorIdentity: 'ihsan@human',
    });

    // Verify NO full duplication occurred in memory_units
    const devRows = db
      .prepare(`SELECT COUNT(*) as cnt FROM memory_units WHERE branch_id = ?`)
      .get(devBranch.id) as { cnt: number };
    assert.equal(devRows.cnt, 0);

    // Base Layer fallback works
    const readRendering = resolveMemory(db, devBranch.id, 'rendering_pipeline');
    assert.ok(readRendering);
    assert.equal(readRendering.source_layer, 'base');
    assert.deepEqual(readRendering.content, { engine: 'Unity URP', version: '14.0' });

    // Main Brain read works
    const mainRendering = resolveMemory(db, mainBranch.id, 'rendering_pipeline');
    assert.ok(mainRendering);
    assert.deepEqual(mainRendering.content, { engine: 'Unity URP', version: '14.0' });
  });

  it('Phase 2: Protected Main Brain, Branch Isolation, Working Context, Checkpoint & Rollback', () => {
    const db = initializeDatabase(':memory:');
    const { repository, mainBranch } = createMainBrain(db, {
      name: 'Project Nebula',
      actorIdentity: 'ihsan@human',
      initialMemories: [
        { topic_key: 'rendering_pipeline', content: 'Unity URP' },
        { topic_key: 'legacy_input', content: 'Old Input Manager' },
      ],
    });

    // Invariant 1: Protected Main Brain
    assert.throws(() => {
      stageMemoryChange(db, {
        branchId: mainBranch.id,
        topicKey: 'rendering_pipeline',
        operation: 'Update',
        proposedContent: 'Unity HDRP',
        actorIdentity: 'rogue-ai',
        rationale: 'Direct overwrite attempt',
      });
    }, /Protected Main Brain/);

    const devBranch = createAIVariant(db, {
      repositoryId: repository.id,
      name: 'Developer AI',
      syncMode: 'Follow Main',
      actorIdentity: 'ihsan@human',
    });

    const expBranch = createAIVariant(db, {
      repositoryId: repository.id,
      name: 'Experiment AI',
      syncMode: 'Manual Sync',
      actorIdentity: 'ihsan@human',
    });

    // Developer AI stages & commits Unity HDRP + new combat_architecture + soft-delete legacy_input
    stageMemoryChange(db, {
      branchId: devBranch.id,
      topicKey: 'rendering_pipeline',
      operation: 'Update',
      proposedContent: 'Unity HDRP',
      actorIdentity: 'developer-ai',
      rationale: 'Testing volumetric lighting',
    });
    stageMemoryChange(db, {
      branchId: devBranch.id,
      topicKey: 'combat_architecture',
      operation: 'Add',
      proposedContent: { pattern: 'ECS Combo Graph', tick_rate: 60 },
      actorIdentity: 'developer-ai',
      rationale: 'New combat system',
    });
    stageMemoryChange(db, {
      branchId: devBranch.id,
      topicKey: 'legacy_input',
      operation: 'Delete',
      actorIdentity: 'developer-ai',
      rationale: 'Replaced by New Input System',
    });

    // Uncommitted Working Context is visible when includeUncommitted=true, hidden when false
    assert.equal(resolveMemory(db, devBranch.id, 'rendering_pipeline')?.content, 'Unity HDRP');
    assert.equal(
      resolveMemory(db, devBranch.id, 'rendering_pipeline', { includeUncommitted: false })?.content,
      'Unity URP'
    );

    const cp1 = commitCheckpoint(db, {
      branchId: devBranch.id,
      actorIdentity: 'developer-ai',
      commitRationale: 'HDRP + Combat + Archive legacy input',
    });
    assert.equal(cp1.committedUnits.length, 3);

    // Invariant 2: Strict Branch Isolation
    assert.equal(resolveMemory(db, mainBranch.id, 'rendering_pipeline')?.content, 'Unity URP');
    assert.equal(resolveMemory(db, expBranch.id, 'rendering_pipeline')?.content, 'Unity URP');
    assert.equal(resolveMemory(db, expBranch.id, 'combat_architecture'), null);

    // Soft-delete hides legacy_input on devBranch, but preserves it in Main & history
    assert.equal(resolveMemory(db, devBranch.id, 'legacy_input'), null);
    assert.equal(
      resolveMemory(db, devBranch.id, 'legacy_input', { includeArchived: true })?.status,
      'Archived'
    );
    assert.equal(resolveMemory(db, mainBranch.id, 'legacy_input')?.content, 'Old Input Manager');

    // Second checkpoint on devBranch
    stageMemoryChange(db, {
      branchId: devBranch.id,
      topicKey: 'combat_architecture',
      operation: 'Update',
      proposedContent: { pattern: 'Broken Prototype', tick_rate: 15 },
      actorIdentity: 'developer-ai',
      rationale: 'Experimental bad assumption',
    });
    const cp2 = commitCheckpoint(db, {
      branchId: devBranch.id,
      actorIdentity: 'developer-ai',
      commitRationale: 'Bad assumption test',
    });
    assert.deepEqual(resolveMemory(db, devBranch.id, 'combat_architecture')?.content, {
      pattern: 'Broken Prototype',
      tick_rate: 15,
    });

    // Instant 1-Click Rollback to cp1
    rollbackBranch(db, {
      branchId: devBranch.id,
      targetCheckpointId: cp1.checkpoint.id,
      actorIdentity: 'ihsan@human',
      rationale: 'Revert bad combat assumption',
    });
    assert.deepEqual(resolveMemory(db, devBranch.id, 'combat_architecture')?.content, {
      pattern: 'ECS Combo Graph',
      tick_rate: 60,
    });
    // Immutable history preserved: cp2 still exists in checkpoints table
    const cp2StillExists = db
      .prepare(`SELECT id FROM checkpoints WHERE id = ?`)
      .get(cp2.checkpoint.id);
    assert.ok(cp2StillExists);
    assert.equal(getCheckpointHistory(db, devBranch.id).length, 1);
    assert.ok(getAuditTrail(db, repository.id).length >= 3);
  });

  it('Phase 2: Memory Edit Lock blocks other branches from mutating while preserving read-only access', () => {
    const db = initializeDatabase(':memory:');
    const { repository } = createMainBrain(db, {
      name: 'Lock Test Repo',
      actorIdentity: 'ihsan@human',
      initialMemories: [{ topic_key: 'core_api_contract', content: 'v1 REST schema' }],
    });

    const devBranch = createAIVariant(db, {
      repositoryId: repository.id,
      name: 'Developer AI',
      actorIdentity: 'ihsan@human',
    });
    const expBranch = createAIVariant(db, {
      repositoryId: repository.id,
      name: 'Experiment AI',
      actorIdentity: 'ihsan@human',
    });

    acquireMemoryLock(db, {
      repositoryId: repository.id,
      branchId: devBranch.id,
      topicKey: 'core_api_contract',
      actorIdentity: 'developer-ai',
      reason: 'Refactoring API v2',
    });

    // Experiment AI can still READ core_api_contract
    assert.equal(
      resolveMemory(db, expBranch.id, 'core_api_contract')?.content,
      'v1 REST schema'
    );

    // Experiment AI CANNOT stage a mutation on core_api_contract
    assert.throws(() => {
      stageMemoryChange(db, {
        branchId: expBranch.id,
        topicKey: 'core_api_contract',
        operation: 'Update',
        proposedContent: 'GraphQL rewrite',
        actorIdentity: 'experiment-ai',
        rationale: 'Try GraphQL',
      });
    }, /Memory Edit Lock active/);

    // Release lock -> Experiment AI can now edit
    releaseMemoryLock(db, {
      repositoryId: repository.id,
      branchId: devBranch.id,
      topicKey: 'core_api_contract',
      actorIdentity: 'developer-ai',
    });

    const staged = stageMemoryChange(db, {
      branchId: expBranch.id,
      topicKey: 'core_api_contract',
      operation: 'Update',
      proposedContent: 'GraphQL rewrite',
      actorIdentity: 'experiment-ai',
      rationale: 'Try GraphQL',
    });
    assert.equal(staged.topic_key, 'core_api_contract');
  });

  it('Phase 3: 3-Way Semantic Diff, Conflict Resolution, Selective Merge & Sync Modes', () => {
    const db = initializeDatabase(':memory:');
    const { repository, mainBranch, initialCheckpoint } = createMainBrain(db, {
      name: 'Project Nebula',
      actorIdentity: 'ihsan@human',
      initialMemories: [
        { topic_key: 'rendering_pipeline', content: 'Unity URP' },
        { topic_key: 'audio_bus', content: 'FMOD 2.0' },
      ],
    });

    const devBranch = createAIVariant(db, {
      repositoryId: repository.id,
      name: 'Developer AI',
      syncMode: 'Follow Main',
      actorIdentity: 'ihsan@human',
    });

    const researchBranch = createAIVariant(db, {
      repositoryId: repository.id,
      name: 'Research AI',
      syncMode: 'Pinned Snapshot',
      pinnedCheckpointId: initialCheckpoint.id,
      actorIdentity: 'ihsan@human',
    });

    const expBranch = createAIVariant(db, {
      repositoryId: repository.id,
      name: 'Experiment AI',
      syncMode: 'Manual Sync',
      actorIdentity: 'ihsan@human',
    });

    // 1. Developer AI adds combat_architecture & updates rendering_pipeline -> Unity HDRP
    stageMemoryChange(db, {
      branchId: devBranch.id,
      topicKey: 'combat_architecture',
      operation: 'Add',
      proposedContent: 'Frame-data Hitbox System',
      actorIdentity: 'developer-ai',
      rationale: 'Combat spec',
    });
    stageMemoryChange(db, {
      branchId: devBranch.id,
      topicKey: 'rendering_pipeline',
      operation: 'Update',
      proposedContent: 'Unity HDRP',
      actorIdentity: 'developer-ai',
      rationale: 'Switch to HDRP',
    });
    commitCheckpoint(db, {
      branchId: devBranch.id,
      actorIdentity: 'developer-ai',
      commitRationale: 'Add combat & HDRP',
    });

    // 2. Experiment AI also updates rendering_pipeline -> Godot Forward+
    stageMemoryChange(db, {
      branchId: expBranch.id,
      topicKey: 'rendering_pipeline',
      operation: 'Update',
      proposedContent: 'Godot Forward+',
      actorIdentity: 'experiment-ai',
      rationale: 'Test Godot migration',
    });
    commitCheckpoint(db, {
      branchId: expBranch.id,
      actorIdentity: 'experiment-ai',
      commitRationale: 'Godot rendering test',
    });

    // 3. Selective Merge ONLY combat_architecture from Developer AI (leaving HDRP isolated!)
    const merge1 = selectiveMergeToMain(db, {
      targetBranchId: devBranch.id,
      actorIdentity: 'ihsan@human',
      commitRationale: 'Cherry-pick combat architecture to Main Brain',
      selections: [{ topic_key: 'combat_architecture' }],
    });
    assert.equal(merge1.previous_version, 'v1.0');
    assert.equal(merge1.new_version, 'v1.1');
    assert.deepEqual(merge1.merged_topics, ['combat_architecture']);

    // Main Brain now has combat_architecture, still has Unity URP
    assert.equal(
      resolveMemory(db, mainBranch.id, 'combat_architecture')?.content,
      'Frame-data Hitbox System'
    );
    assert.equal(resolveMemory(db, mainBranch.id, 'rendering_pipeline')?.content, 'Unity URP');

    // Research AI (Pinned Snapshot) did NOT pull combat_architecture
    assert.equal(resolveMemory(db, researchBranch.id, 'combat_architecture'), null);

    // Experiment AI (Manual Sync) did NOT pull combat_architecture yet
    assert.equal(resolveMemory(db, expBranch.id, 'combat_architecture'), null);
    // Manual trigger pulls it
    const manualSync = syncBranchWithMain(db, expBranch.id, {
      actorIdentity: 'ihsan@human',
      manualTrigger: true,
    });
    assert.equal(manualSync.synced, true);
    assert.equal(
      resolveMemory(db, expBranch.id, 'combat_architecture')?.content,
      'Frame-data Hitbox System'
    );

    // 4. Now merge rendering_pipeline from Developer AI (Unity HDRP) -> Main Brain becomes v1.2
    const merge2 = selectiveMergeToMain(db, {
      targetBranchId: devBranch.id,
      actorIdentity: 'ihsan@human',
      commitRationale: 'Adopt Unity HDRP',
      selections: [{ topic_key: 'rendering_pipeline' }],
    });
    assert.equal(merge2.new_version, 'v1.2');

    // 5. Now diff Experiment AI against Main Brain -> rendering_pipeline MUST be a Conflict!
    const expDiff = computeBranchDiff(db, expBranch.id);
    assert.equal(expDiff.summary.conflict, 1);
    assert.equal(expDiff.items[0].topic_key, 'rendering_pipeline');
    assert.equal(expDiff.items[0].category, 'Conflict');

    // Merging without resolution must fail
    assert.throws(() => {
      selectiveMergeToMain(db, {
        targetBranchId: expBranch.id,
        actorIdentity: 'ihsan@human',
        commitRationale: 'Attempt unresolved conflict merge',
        selections: [{ topic_key: 'rendering_pipeline' }],
      });
    }, /requires explicit resolution/);

    // Resolve with Combine / Edit Manual
    const merge3 = selectiveMergeToMain(db, {
      targetBranchId: expBranch.id,
      actorIdentity: 'ihsan@human',
      commitRationale: 'Combine rendering guidelines',
      selections: [
        {
          topic_key: 'rendering_pipeline',
          resolution: 'Combine / Edit Manual',
          manual_content: 'Unity HDRP (Primary) + Godot Forward+ (Experimental Reference)',
        },
      ],
    });
    assert.equal(merge3.new_version, 'v1.3');
    assert.equal(
      resolveMemory(db, mainBranch.id, 'rendering_pipeline')?.content,
      'Unity HDRP (Primary) + Godot Forward+ (Experimental Reference)'
    );

    // Verify Developer AI (Follow Main) held the incoming v1.3 rendering_pipeline update because it had a local delta on rendering_pipeline!
    const devAfterSync = listEffectiveMemories(db, devBranch.id);
    assert.ok(devAfterSync.some((m) => m.topic_key === 'rendering_pipeline'));
    const devBranchFresh = db
      .prepare(`SELECT pending_sync_conflicts FROM branches WHERE id = ?`)
      .get(devBranch.id) as { pending_sync_conflicts: string | null };
    assert.ok(devBranchFresh.pending_sync_conflicts);
    assert.ok(devBranchFresh.pending_sync_conflicts.includes('rendering_pipeline'));

    // Also test setSyncMode
    const unpinned = setSyncMode(db, researchBranch.id, 'Manual Sync', 'ihsan@human');
    assert.equal(unpinned.sync_mode, 'Manual Sync');
  });
});
