import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { initializeDatabase } from '../db/schema.ts';
import {
  listBranches,
  listEffectiveMemories,
  listMainBrains,
  resolveMemory,
} from '../core/memory-engine.ts';
import {
  acquireMemoryLock,
  commitCheckpoint,
  createAIVariant,
  releaseMemoryLock,
  rollbackBranch,
  stageMemoryChange,
} from '../core/vcs-engine.ts';
import { computeBranchDiff } from '../core/diff-merge-engine.ts';
import { seedDemoRepository } from '../scripts/seed.ts';
import { frameUntrustedMemoryData } from '../core/security/sanitizer.ts';

const dbPath = process.env.BRAIN_DB_PATH ?? 'brain.db';
const db = initializeDatabase(dbPath);
seedDemoRepository(db);

const server = new McpServer({
  name: 'brain-branch-explorer',
  version: '1.0.0',
});

server.tool(
  'list_main_brains',
  'List all Main Brain repositories.',
  {},
  async () => ({
    content: [{ type: 'text', text: JSON.stringify(listMainBrains(db), null, 2) }],
  })
);

server.tool(
  'list_ai_variants',
  'List all AI Variant branches for a Main Brain repository.',
  { repositoryId: z.string() },
  async ({ repositoryId }) => ({
    content: [{ type: 'text', text: JSON.stringify(listBranches(db, repositoryId), null, 2) }],
  })
);

server.tool(
  'create_ai_variant',
  'Create a new isolated AI Variant branch using Reference-Based Inheritance.',
  {
    repositoryId: z.string(),
    name: z.string(),
    roleDescription: z.string().optional(),
    syncMode: z.enum(['Follow Main', 'Pinned Snapshot', 'Manual Sync']).optional(),
    actorIdentity: z.string(),
  },
  async (args) => {
    const branch = createAIVariant(db, args);
    return { content: [{ type: 'text', text: JSON.stringify(branch, null, 2) }] };
  }
);

server.tool(
  'read_memory',
  'Read an Atomic Memory Unit by topic_key using Base + Delta resolution.',
  {
    branchId: z.string(),
    topicKey: z.string(),
    includeUncommitted: z.boolean().optional(),
  },
  async ({ branchId, topicKey, includeUncommitted }) => {
    const memory = resolveMemory(db, branchId, topicKey, { includeUncommitted });
    return { content: [{ type: 'text', text: frameUntrustedMemoryData(memory, 'read_memory') }] };
  }
);

server.tool(
  'list_memories',
  'List all effective memories in an AI Variant (Base + Delta + Working Context).',
  {
    branchId: z.string(),
    includeUncommitted: z.boolean().optional(),
  },
  async ({ branchId, includeUncommitted }) => {
    const memories = listEffectiveMemories(db, branchId, { includeUncommitted });
    return { content: [{ type: 'text', text: frameUntrustedMemoryData(memories, 'list_memories') }] };
  }
);

server.tool(
  'stage_memory',
  'Stage an uncommitted Add, Update, or Delete (soft-delete) in AI Working Context. Protected Main Brain cannot be mutated directly.',
  {
    branchId: z.string(),
    topicKey: z.string(),
    operation: z.enum(['Add', 'Update', 'Delete']),
    proposedContent: z.union([z.record(z.unknown()), z.string()]).optional(),
    actorIdentity: z.string(),
    rationale: z.string(),
  },
  async (args) => {
    const staged = stageMemoryChange(db, args);
    return { content: [{ type: 'text', text: JSON.stringify(staged, null, 2) }] };
  }
);

server.tool(
  'commit_checkpoint',
  'Commit staged AI Working Context changes into an immutable Memory Checkpoint with audit metadata.',
  {
    branchId: z.string(),
    actorIdentity: z.string(),
    commitRationale: z.string(),
  },
  async (args) => {
    const result = commitCheckpoint(db, args);
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  }
);

server.tool(
  'acquire_memory_lock',
  'Acquire a Memory Edit Lock on a critical topic_key for an AI Variant.',
  {
    repositoryId: z.string(),
    branchId: z.string(),
    topicKey: z.string(),
    actorIdentity: z.string(),
    reason: z.string().optional(),
  },
  async (args) => {
    const lock = acquireMemoryLock(db, args);
    return { content: [{ type: 'text', text: JSON.stringify(lock, null, 2) }] };
  }
);

server.tool(
  'release_memory_lock',
  'Release a Memory Edit Lock.',
  {
    repositoryId: z.string(),
    branchId: z.string(),
    topicKey: z.string(),
    actorIdentity: z.string(),
  },
  async (args) => {
    const released = releaseMemoryLock(db, args);
    return { content: [{ type: 'text', text: JSON.stringify({ released }) }] };
  }
);

server.tool(
  'diff_branch',
  'Run 3-Way Semantic Diff comparing an AI Variant against Main Brain.',
  { targetBranchId: z.string() },
  async ({ targetBranchId }) => {
    const diff = computeBranchDiff(db, targetBranchId);
    return { content: [{ type: 'text', text: frameUntrustedMemoryData(diff, 'diff_branch') }] };
  }
);

server.tool(
  'rollback_branch',
  '1-Click Rollback of an AI Variant to an earlier Memory Checkpoint.',
  {
    branchId: z.string(),
    targetCheckpointId: z.string(),
    actorIdentity: z.string(),
    rationale: z.string().optional(),
  },
  async (args) => {
    const branch = rollbackBranch(db, args);
    return { content: [{ type: 'text', text: JSON.stringify(branch, null, 2) }] };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
