import { pathToFileURL } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import { initializeDatabase } from './db/schema.ts';
import { createMainBrain, listMainBrains } from './engine/phase1-foundation.ts';
import {
  acquireMemoryLock,
  commitCheckpoint,
  createAIVariant,
  stageMemoryChange,
} from './engine/phase2-vcs.ts';
import { selectiveMergeToMain } from './engine/phase3-diff-merge.ts';

export function seedDemoRepository(db: DatabaseSync): string {
  const existing = listMainBrains(db);
  if (existing.length > 0) {
    return existing[0].id;
  }

  const { repository } = createMainBrain(db, {
    name: 'Project Nebula',
    description: 'Action RPG — Unified AI Knowledge & Architecture Repository',
    actorIdentity: 'ihsan@architect',
    initialMemories: [
      {
        topic_key: 'rendering_pipeline',
        content: {
          pipeline: 'Unity URP',
          target_fps: 60,
          rationale: 'Balanced performance for mid-range PC and handhelds',
        },
      },
      {
        topic_key: 'core_api_contract',
        content: {
          protocol: 'REST + WebSocket',
          auth: 'JWT Bearer',
          version: 'v1',
        },
      },
      {
        topic_key: 'world_lore_faction',
        content: {
          faction: 'Aegis Vanguard',
          alignment: 'Order / Preservation',
          capital: 'Solis Bastion',
        },
      },
      {
        topic_key: 'audio_middleware',
        content: {
          engine: 'FMOD 2.02',
          sample_rate: '48kHz / 24-bit',
          spatial: 'HRTF Binaural',
        },
      },
    ],
  });

  // Create the 3 specialist AI Variants from the specification
  const devAI = createAIVariant(db, {
    repositoryId: repository.id,
    name: 'Developer AI',
    roleDescription: 'Coding knowledge, engine systems & combat architecture',
    syncMode: 'Follow Main',
    actorIdentity: 'ihsan@architect',
  });

  const researchAI = createAIVariant(db, {
    repositoryId: repository.id,
    name: 'Research AI',
    roleDescription: 'Pinned research & lore consistency analysis',
    syncMode: 'Pinned Snapshot',
    actorIdentity: 'ihsan@architect',
  });

  const expAI = createAIVariant(db, {
    repositoryId: repository.id,
    name: 'Experiment AI',
    roleDescription: 'Radical engine migration & shader experiments',
    syncMode: 'Manual Sync',
    actorIdentity: 'ihsan@architect',
  });

  // Developer AI commits combat_architecture + rendering_pipeline (HDRP)
  stageMemoryChange(db, {
    branchId: devAI.id,
    topicKey: 'combat_architecture',
    operation: 'Add',
    proposedContent: {
      system: 'Frame-Data Hitbox Graph',
      parry_window_ms: 140,
      stamina_regen: 'Delayed 0.8s',
    },
    actorIdentity: 'developer-ai',
    rationale: 'Designed deterministic melee combat state machine',
  });
  commitCheckpoint(db, {
    branchId: devAI.id,
    actorIdentity: 'developer-ai',
    commitRationale: 'Optimized combat architecture',
  });

  // Cherry-pick combat_architecture into Main Brain -> Main Brain advances v1.0 -> v1.1
  selectiveMergeToMain(db, {
    targetBranchId: devAI.id,
    actorIdentity: 'ihsan@architect',
    commitRationale: 'Merge verified combat_architecture into Main Brain v1.1',
    selections: [{ topic_key: 'combat_architecture' }],
  });

  // Developer AI also tests Unity HDRP and keeps an uncommitted change in Working Context
  stageMemoryChange(db, {
    branchId: devAI.id,
    topicKey: 'rendering_pipeline',
    operation: 'Update',
    proposedContent: {
      pipeline: 'Unity HDRP',
      target_fps: 60,
      volumetric_fog: true,
    },
    actorIdentity: 'developer-ai',
    rationale: 'Testing HDRP volumetric lighting in staging branch',
  });
  commitCheckpoint(db, {
    branchId: devAI.id,
    actorIdentity: 'developer-ai',
    commitRationale: 'Evaluate Unity HDRP pipeline',
  });

  // Stage an uncommitted memory in Developer AI's Working Context
  stageMemoryChange(db, {
    branchId: devAI.id,
    topicKey: 'input_buffering',
    operation: 'Add',
    proposedContent: { buffer_window_ms: 120, queue_depth: 2 },
    actorIdentity: 'developer-ai',
    rationale: 'Drafting input buffer timings before committing',
  });

  // Experiment AI tests Godot migration (creates a future conflict with Developer AI's HDRP if both target rendering_pipeline)
  stageMemoryChange(db, {
    branchId: expAI.id,
    topicKey: 'rendering_pipeline',
    operation: 'Update',
    proposedContent: {
      pipeline: 'Godot 4.3 Forward+',
      target_fps: 120,
      reason: 'Zero licensing overhead prototype',
    },
    actorIdentity: 'experiment-ai',
    rationale: 'Prototype Godot Forward+ renderer',
  });
  commitCheckpoint(db, {
    branchId: expAI.id,
    actorIdentity: 'experiment-ai',
    commitRationale: 'Godot Forward+ migration test',
  });

  // Research AI adds lore notes on its pinned v1.0 snapshot
  stageMemoryChange(db, {
    branchId: researchAI.id,
    topicKey: 'enemy_ai_behavior',
    operation: 'Add',
    proposedContent: {
      archetype: 'Flanking Pack Tactics',
      morale_break_threshold: 0.25,
    },
    actorIdentity: 'research-ai',
    rationale: 'Synthesized tactical AI study',
  });
  commitCheckpoint(db, {
    branchId: researchAI.id,
    actorIdentity: 'research-ai',
    commitRationale: 'Enemy pack behavior notes',
  });

  // Acquire a Memory Edit Lock on core_api_contract by Developer AI
  acquireMemoryLock(db, {
    repositoryId: repository.id,
    branchId: devAI.id,
    topicKey: 'core_api_contract',
    actorIdentity: 'developer-ai',
    reason: 'Locking API contract during combat telemetry integration',
  });

  return repository.id;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dbPath = process.env.BRAIN_DB_PATH ?? 'brain.db';
  const db = initializeDatabase(dbPath);
  const repoId = seedDemoRepository(db);
  console.log(`Seeded demo Main Brain repository: ${repoId} (${dbPath})`);
}
